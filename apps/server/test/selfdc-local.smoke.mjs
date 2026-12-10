import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';

// This test writes only to an explicitly provisioned, disposable local instance.
const api = 'http://127.0.0.1:13001/api';

async function post(path, body = {}, cookie) {
  const response = await fetch(`${api}${path}`, {
    method: 'POST',
    redirect: 'error',
    signal: AbortSignal.timeout(8000),
    headers: {
      'Content-Type': 'application/json',
      ...(cookie ? { Cookie: cookie } : {}),
    },
    body: JSON.stringify(body),
  });
  const text = await response.text();
  const json = text && response.headers.get('content-type')?.includes('application/json')
    ? JSON.parse(text)
    : {};
  return { status: response.status, data: json.data, cookies: response.headers.getSetCookie() };
}

function expectStatus(result, status, label) {
  assert.equal(result.status, status, label);
  return result.data;
}

async function login({ email, password }) {
  const result = await post('/auth/login', { email, password });
  expectStatus(result, 200, 'Login');
  const cookie = result.cookies.find((item) => item.startsWith('authToken='));
  assert.ok(cookie, 'Login must issue an auth cookie');
  return cookie.split(';', 1)[0];
}

async function getSmokeOwner() {
  const email = process.env.SELFDC_SMOKE_OWNER_EMAIL;
  const password = process.env.SELFDC_SMOKE_OWNER_PASSWORD;
  assert.ok(email?.endsWith('@selfdc.test') && password, 'Use a synthetic local owner');
  const cookie = await login({ email, password });
  const identity = expectStatus(await post('/users/me', {}, cookie), 200, 'Identify fixture owner');
  assert.equal(identity.user.role, 'owner');
  assert.equal(identity.workspace.name, 'SelfDC Smoke', 'Never run against a real workspace');
  return { cookie, registrationEnabled: identity.workspace.settings?.selfRegistrationEnabled === true };
}

function memberInput() {
  return {
    name: 'Local smoke member',
    email: `run-${randomUUID()}@selfdc.test`,
    password: `${randomUUID()}!`,
  };
}

async function setRegistration(cookie, selfRegistrationEnabled) {
  expectStatus(await post('/workspace/update', { selfRegistrationEnabled }, cookie), 200, 'Set registration');
}

async function register(input) {
  expectStatus(await post('/auth/self-register', input), 201, 'Register existing-workspace member');
  return login(input);
}

test('registration respects the opt-in switch and creates only an ordinary member', async () => {
  const { cookie: owner, registrationEnabled } = await getSmokeOwner();
  const input = memberInput();
  const invited = memberInput();
  try {
    await setRegistration(owner, false);
    const publicInfo = expectStatus(await post('/workspace/public'), 200, 'Public workspace info');
    assert.equal(publicInfo.selfRegistrationEnabled, false, 'Disabled registration is not advertised');
    expectStatus(await post('/auth/self-register', input), 403, 'Server refuses registration while off');
    expectStatus(await post('/workspace/invites/create', {
      emails: [invited.email], role: 'member', groupIds: [],
    }, owner), 200, 'Reserve a synthetic invitation');
    await setRegistration(owner, true);
    expectStatus(await post('/auth/self-register', invited), 409, 'An existing invitation cannot be taken over by registering');
    expectStatus(await post('/auth/self-register', { ...input, name: '' }), 400, 'Registration requires a nonempty name');
    const member = await register(input);
    const { user } = expectStatus(await post('/users/me', {}, member), 200, 'Identify registered member');
    assert.equal(user.role, 'member');
    assert.equal(user.email, input.email);
    const retry = await post('/auth/self-register', { ...input, email: input.email.toUpperCase() });
    assert.ok([400, 409].includes(retry.status), `Existing email must be rejected; got HTTP ${retry.status}`);
    expectStatus(await post('/workspace/update', { selfRegistrationEnabled: false }, member), 403, 'Member cannot change registration');
  } finally {
    await setRegistration(owner, registrationEnabled);
  }
});

test('community edition reimplemented enterprise features work end to end', async () => {
  const { cookie: owner } = await getSmokeOwner();
  const entitlements = expectStatus(
    await post('/workspace/entitlements', {}, owner),
    200,
    'Read community entitlements',
  );
  assert.equal(entitlements.tier, 'community');
  for (const feature of [
    'audit:logs',
    'api:keys',
    'mfa',
    'spaces:personal',
    'page:permissions',
    'access:overview',
    'security:settings',
    'export:controls',
    'public-space:appearance',
    'templates',
  ]) {
    assert.ok(entitlements.features.includes(feature), `${feature} must be granted`);
  }

  // Audit trail -------------------------------------------------------------
  const retention = expectStatus(
    await post('/audit/retention', {}, owner),
    200,
    'Read audit retention',
  );
  assert.ok(Number.isInteger(retention.retentionDays));
  const auditList = expectStatus(
    await post('/audit', { limit: 5 }, owner),
    200,
    'List audit events',
  );
  assert.ok(Array.isArray(auditList.items));
  assert.ok(auditList.items.some((entry) => entry.event === 'user.login'));
  expectStatus(await post('/audit', { limit: 5 }), 401, 'Audit requires a session');

  // API keys ---------------------------------------------------------------
  const createdKey = expectStatus(
    await post(
      '/api-keys/create',
      {
        name: 'smoke read-only',
        expiresAt: new Date(Date.now() + 3_600_000).toISOString(),
        scopes: ['read'],
      },
      owner,
    ),
    200,
    'Create a read-only API key',
  );
  assert.ok(createdKey.token, 'The token is returned once');
  expectStatus(
    await post('/workspace/info', {}, `authToken=${createdKey.token}`),
    200,
    'Read-only key can read',
  );
  const blockedWrite = await post(
    '/spaces/create',
    { name: 'blocked', slug: `blocked-${randomUUID()}` },
    `authToken=${createdKey.token}`,
  );
  assert.equal(blockedWrite.status, 403, 'Read-only key cannot write');
  expectStatus(
    await post('/api-keys/revoke', { apiKeyId: createdKey.id }, owner),
    200,
    'Revoke the API key',
  );
  const remainingKeys = expectStatus(
    await post('/api-keys', { limit: 50 }, owner),
    200,
    'List API keys after revoke',
  );
  assert.ok(!remainingKeys.items.some((key) => key.id === createdKey.id));

  // MFA status -------------------------------------------------------------
  const mfaStatus = expectStatus(await post('/mfa/status', {}, owner), 200, 'MFA status');
  assert.equal(mfaStatus.isEnabled, false, 'Smoke owner keeps interactive login');

  // Personal spaces --------------------------------------------------------
  const identity = expectStatus(await post('/users/me', {}, owner), 200, 'Identify owner');
  const allowPersonal = identity.workspace.settings?.spaces?.allowPersonal === true;
  try {
    expectStatus(
      await post('/workspace/update', { allowPersonalSpaces: true }, owner),
      200,
      'Enable personal spaces',
    );
    const personal = expectStatus(
      await post('/personal-space/create', { name: `Smoke personal ${randomUUID()}` }, owner),
      200,
      'Create a personal space',
    );
    assert.equal(personal.isPersonal, true);
    const personalInfo = expectStatus(
      await post('/personal-space/info', {}, owner),
      200,
      'Read the personal space',
    );
    assert.equal(personalInfo.id, personal.id);
    expectStatus(
      await post('/spaces/delete', { spaceId: personal.id, permanentlyDelete: true }, owner),
      200,
      'Remove the personal space fixture',
    );
  } finally {
    expectStatus(
      await post('/workspace/update', { allowPersonalSpaces: allowPersonal }, owner),
      200,
      'Restore the personal spaces setting',
    );
  }

  // Page permissions and access overview -----------------------------------
  const space = expectStatus(
    await post('/spaces/create', { name: 'Permission smoke', slug: `perm-${randomUUID()}` }, owner),
    200,
    'Create a permission fixture space',
  );
  const page = expectStatus(
    await post(
      '/pages/create',
      { spaceId: space.id, title: 'Restricted fixture', content: 'fixture', format: 'markdown' },
      owner,
    ),
    200,
    'Create a permission fixture page',
  );
  try {
    expectStatus(await post('/pages/restrict', { pageId: page.id }, owner), 200, 'Restrict the page');
    const info = expectStatus(
      await post('/pages/permission-info', { pageId: page.id }, owner),
      200,
      'Read restriction info',
    );
    assert.equal(info.hasDirectRestriction, true);
    assert.ok(info.restrictionId);
    assert.equal(info.userAccess.canManage, true);
    const permissions = expectStatus(
      await post('/pages/permissions', { pageId: page.id, limit: 20 }, owner),
      200,
      'List page permissions',
    );
    assert.ok(
      permissions.items.some((member) => member.type === 'user' && member.role === 'writer'),
    );
    expectStatus(
      await post('/pages/remove-restriction', { pageId: page.id }, owner),
      200,
      'Remove the restriction',
    );
    const unrestricted = expectStatus(
      await post('/pages/permission-info', { pageId: page.id }, owner),
      200,
      'Read restriction info after removing it',
    );
    assert.equal(unrestricted.hasDirectRestriction, false);

    const summary = expectStatus(
      await post('/users/access/summary', { userId: identity.user.id }, owner),
      200,
      'Read member access summary',
    );
    assert.ok(summary.spaceCount >= 1);
    assert.ok(summary.groupCount >= 1);
    const memberSpaces = expectStatus(
      await post('/users/access/spaces', { userId: identity.user.id, limit: 50 }, owner),
      200,
      'List member access spaces',
    );
    const fixture = memberSpaces.items.find((item) => item.id === space.id);
    assert.ok(fixture, 'The fixture space is part of the member access list');
    assert.equal(fixture.role, 'admin');
    assert.equal(fixture.isDirect, true);
    expectStatus(
      await post('/users/access/summary', { userId: identity.user.id }),
      401,
      'Access overview requires a session',
    );
  } finally {
    expectStatus(
      await post('/pages/delete', { pageId: page.id, permanentlyDelete: true }, owner),
      200,
      'Remove the page fixture',
    );
    expectStatus(
      await post('/spaces/delete', { spaceId: space.id, permanentlyDelete: true }, owner),
      200,
      'Remove the space fixture',
    );
  }
});

async function mcpPost(token, body) {
  const response = await fetch('http://127.0.0.1:13001/mcp', {
    method: 'POST',
    redirect: 'error',
    signal: AbortSignal.timeout(15000),
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json, text/event-stream',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify(body),
  });
  const text = await response.text();
  const dataLine = text.split('\n').find((line) => line.startsWith('data: '));
  return {
    status: response.status,
    json: dataLine ? JSON.parse(dataLine.slice('data: '.length)) : null,
  };
}

test('MCP server serves workspace tools to API keys', async () => {
  const { cookie: owner } = await getSmokeOwner();
  const createdKeyIds = [];
  let mcpWasEnabled = false;
  try {
    const identity = expectStatus(
      await post('/users/me', {}, owner),
      200,
      'Identify owner for MCP',
    );
    mcpWasEnabled = identity.workspace.settings?.ai?.mcp === true;

    expectStatus(
      await post('/workspace/update', { mcpEnabled: true }, owner),
      200,
      'Enable the MCP server',
    );

    const expiresAt = new Date(Date.now() + 3_600_000).toISOString();
    const writeKey = expectStatus(
      await post(
        '/api-keys/create',
        { name: 'mcp smoke', expiresAt, scopes: ['read', 'write'] },
        owner,
      ),
      200,
      'Create a read-write API key for MCP',
    );
    createdKeyIds.push(writeKey.id);

    const initialize = await mcpPost(writeKey.token, {
      jsonrpc: '2.0',
      id: 1,
      method: 'initialize',
      params: {
        protocolVersion: '2025-06-18',
        capabilities: {},
        clientInfo: { name: 'selfdc-smoke', version: '1.0' },
      },
    });
    assert.equal(initialize.status, 200, 'MCP initialize succeeds');
    assert.equal(initialize.json.result.serverInfo.name, 'SelfDC');

    const tools = await mcpPost(writeKey.token, {
      jsonrpc: '2.0',
      id: 2,
      method: 'tools/list',
      params: {},
    });
    const toolNames = tools.json.result.tools.map((tool) => tool.name);
    for (const name of [
      'get_current_user',
      'search_pages',
      'create_page',
      'update_page',
      'list_spaces',
      'list_templates',
    ]) {
      assert.ok(toolNames.includes(name), `${name} is exposed over MCP`);
    }

    const currentUser = await mcpPost(writeKey.token, {
      jsonrpc: '2.0',
      id: 3,
      method: 'tools/call',
      params: { name: 'get_current_user', arguments: {} },
    });
    const currentUserData = JSON.parse(
      currentUser.json.result.content[0].text,
    );
    assert.equal(currentUserData.user.email, identity.user.email);
    assert.equal(currentUserData.workspace.id, identity.workspace.id);

    const readKey = expectStatus(
      await post(
        '/api-keys/create',
        { name: 'mcp smoke read-only', expiresAt, scopes: ['read'] },
        owner,
      ),
      200,
      'Create a read-only API key for MCP',
    );
    createdKeyIds.push(readKey.id);
    const readTools = await mcpPost(readKey.token, {
      jsonrpc: '2.0',
      id: 4,
      method: 'tools/list',
      params: {},
    });
    assert.ok(
      !readTools.json.result.tools.some((tool) => tool.name === 'create_page'),
      'Read-only keys do not get write tools',
    );

    const unauthenticated = await mcpPost(undefined, {
      jsonrpc: '2.0',
      id: 5,
      method: 'tools/list',
    });
    assert.equal(unauthenticated.status, 401, 'MCP requires a bearer token');

    expectStatus(
      await post('/workspace/update', { mcpEnabled: false }, owner),
      200,
      'Disable the MCP server',
    );
    const disabled = await mcpPost(writeKey.token, {
      jsonrpc: '2.0',
      id: 6,
      method: 'tools/list',
      params: {},
    });
    assert.equal(disabled.status, 404, 'Disabled MCP rejects requests');
  } finally {
    for (const apiKeyId of createdKeyIds) {
      await post('/api-keys/revoke', { apiKeyId }, owner);
    }
    await post('/workspace/update', { mcpEnabled: mcpWasEnabled }, owner);
  }
});
