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

test('shared template creates an independent page only in a writable space', async () => {
  const { cookie: owner, registrationEnabled } = await getSmokeOwner();
  const title = `Meeting notes ${randomUUID()}`;
  const spaceId = async (label) => expectStatus(await post('/spaces/create', {
    name: label, slug: `smoke-${randomUUID()}`,
  }, owner), 200, 'Create isolated fixture space').id;
  const sourceSpace = await spaceId('Template source');
  const writableSpace = await spaceId('Writable destination');
  const readOnlySpace = await spaceId('Read-only destination');
  const source = expectStatus(await post('/pages/create', {
    spaceId: sourceSpace,
    title,
    content: 'The original agenda is stored in this page.',
    format: 'markdown',
  }, owner), 200, 'Create sample page');
  const suggestions = expectStatus(await post('/search/suggest', {
    query: title, includePages: true, limit: 25,
  }, owner), 200, 'Search from the shared-template publish dialog');
  assert.ok(suggestions.pages.some((page) => page.id === source.id));
  const fileName = 'agenda.txt';
  const fileBody = 'Template fixture attachment contents.';
  const form = new FormData();
  form.append('pageId', source.id);
  form.append('file', new Blob([fileBody], { type: 'text/plain' }), fileName);
  const upload = await fetch(`${api}/files/upload`, {
    method: 'POST', body: form, headers: { Cookie: owner }, redirect: 'error',
  });
  assert.equal(upload.status, 200, 'Upload an attachment to the source page');
  const file = await upload.json();
  expectStatus(await post('/pages/update', {
    pageId: source.id,
    format: 'json',
    operation: 'replace',
    content: { type: 'doc', content: [
      { type: 'paragraph', content: [{ type: 'text', text: 'The original agenda is stored in this page.' }] },
      { type: 'attachment', attrs: { attachmentId: file.id, name: fileName, mime: 'text/plain', url: file.url } },
    ] },
  }, owner), 200, 'Save rich text and attachment');
  const tpl = expectStatus(await post('/selfdc-templates/publish', { pageId: source.id }, owner), 201, 'Publish a snapshot');
  assert.equal(tpl.title, title);
  expectStatus(await post('/pages/update', {
    pageId: source.id, title: 'Source changed after publishing',
  }, owner), 200, 'Edit source without updating the template');

  await setRegistration(owner, true);
  let member;
  try {
    member = await register(memberInput());
  } finally {
    await setRegistration(owner, registrationEnabled);
  }
  const { user } = expectStatus(await post('/users/me', {}, member), 200, 'Identify template user');
  for (const [id, role] of [[writableSpace, 'writer'], [readOnlySpace, 'reader']]) {
    expectStatus(await post('/spaces/members/add', {
      spaceId: id, userIds: [user.id], groupIds: [], role,
    }, owner), 200, 'Set fixture space role');
  }
  const destinations = expectStatus(await post('/spaces', {
    query: 'destination', status: 'active', limit: 30,
  }, member), 200, 'List spaces from the destination dialog');
  assert.equal(destinations.items.find(({ id }) => id === writableSpace)?.membership?.role, 'writer');
  assert.equal(destinations.items.find(({ id }) => id === readOnlySpace)?.membership?.role, 'reader');
  expectStatus(await post('/selfdc-templates/list'), 401, 'Template catalog requires login');
  const records = expectStatus(await post('/selfdc-templates/list', {}, member), 200, 'List workspace templates');
  assert.ok(records.some((entry) => entry.id === tpl.id));
  expectStatus(await post('/selfdc-templates/publish', { pageId: source.id }, member), 403, 'Member cannot publish shared templates');
  expectStatus(await post('/selfdc-templates/create-page', {
    templateId: tpl.id, spaceId: readOnlySpace,
  }, member), 403, 'Read-only space refuses template-created pages');
  const copy = expectStatus(await post('/selfdc-templates/create-page', {
    templateId: tpl.id, spaceId: writableSpace,
  }, member), 201, 'Create page in writable space');
  assert.notEqual(copy.id, source.id);
  assert.equal(copy.spaceId, writableSpace);
  assert.equal(copy.title, title);
  const stored = expectStatus(await post('/pages/info', { pageId: copy.id }, member), 200, 'Load persisted template copy');
  assert.ok(JSON.stringify(stored.content).includes('The original agenda is stored in this page.'));
  const copiedFileId = stored.content.content.find((node) => node.type === 'attachment')?.attrs?.attachmentId;
  assert.ok(copiedFileId && copiedFileId !== file.id, 'A copied attachment has a new identity');
  expectStatus(await post('/selfdc-templates/remove', { templateId: tpl.id }, owner), 200, 'Remove catalog snapshot');
  expectStatus(await post('/selfdc-templates/create-page', {
    templateId: tpl.id, spaceId: writableSpace,
  }, member), 404, 'Removed template cannot create more pages');
  const download = await fetch(`${api}/files/${copiedFileId}/${fileName}`, {
    headers: { Cookie: member }, redirect: 'error',
  });
  assert.equal(download.status, 200, 'Existing copied attachment remains available');
  assert.equal(await download.text(), fileBody);
  const originalDownload = await fetch(`${api}/files/${file.id}/${fileName}`, {
    headers: { Cookie: member }, redirect: 'error',
  });
  assert.ok([403, 404].includes(originalDownload.status), 'Copy does not grant access to the source attachment');
});
