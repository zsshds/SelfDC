<div align="center">
    <h1><b>SelfDC</b></h1>
    <p>An independent community fork of Docmost for self-hosted teams.</p>
</div>

## About this fork

SelfDC starts from [Docmost v0.98.1](https://github.com/docmost/docmost/releases/tag/v0.98.1), commit [`b100870`](https://github.com/docmost/docmost/commit/b1008701d2902a4189f411e274a337f600aee8fe). Docmost and its contributors built the original collaborative wiki, editor, and workspace system. SelfDC is not an official Docmost edition and is not affiliated with Docmost, Inc.

The additions in SelfDC are independently implemented on the AGPL-3.0 community core:

- **Self-registration:** workspace admins can opt in to name, email, and password signup. No SMTP or email verification is required. New accounts are ordinary members; leave signup off if everyone who can reach the instance should not be able to join. On a public instance, set `SELF_REGISTRATION_KEY_SECRET` to require an expiring signed registration key (`SDC-XXXX-…`) on every signup; mint keys with `pnpm --filter ./apps/server run registration-key:generate`.
- **Templates:** the upstream templates module is implemented in the OSS server (`apps/server/src/core/template`) and enabled by default, so admins can create workspace/space templates and members can create pages from them. Member template authoring follows the workspace's "allow member templates" switch.
- **Community edition features:** the private Docmost EE server bundle is not included in this fork, so several paid features were re-implemented on the AGPL core and enabled for every self-hosted workspace: audit logs, API keys, TOTP MFA, personal spaces, page-level permissions, access overview, templates, an MCP server, and the security/sharing/export/retention/public-space-appearance switches. See [docs/selfdc-community-features.md](docs/selfdc-community-features.md) for the exact list, remaining enterprise features, and verification steps.

<p align="center">
<img alt="editor" src="https://docmost.com/screenshots/editor.png" width="70%">
</p>

## Getting started

Use the [upstream development guide](https://docmost.com/docs/self-hosting/development) to build the source from this fork. The upstream Docmost image does not include SelfDC changes. For this revision, use the package manager pinned in `package.json`, and provide PostgreSQL, Redis, and a local `.env` based on `.env.example`. Do not commit the `.env` file.

The original project is at [docmost/docmost](https://github.com/docmost/docmost). See the [upstream documentation](https://docmost.com/docs) for unchanged features.

## Features

- Real-time collaboration
- Bases with table, kanban, calendar and timeline views (paid)
- Integrations with GitHub, GitLab, Jira, Azure DevOps, Linear, Figma and Microsoft 365 (paid)
- Spaces
- Permissions management
- Groups
- Nested pages with drag-and-drop
- Tables (resizable columns, merged cells, header rows and cell colors)
- Diagrams (Draw.io, Excalidraw and Mermaid)
- Math equations (KaTeX)
- Callouts and toggle blocks
- Synced blocks
- Page labels
- Comments with resolvable threads
- Page history
- Public sharing
- Search
- File attachments
- Embeds (Airtable, Loom, Miro and more)
- Import and export (Markdown, HTML, ZIP and Notion import)
- Print to PDF
- @mentions for people and pages
- Markdown and keyboard shortcuts
- Dark mode
- Default viewing or editing mode for pages
- Translations (12+ languages)

### Paid editions

- Bases (table, kanban, calendar and timeline views)
- Integrations (GitHub, GitLab, Jira, Azure DevOps, Linear, Figma and Microsoft 365)
- SSO (SAML 2.0 and OIDC)
- LDAP
- SCIM provisioning
- MFA (TOTP)
- AI (chat, writing assistant, AI answers and MCP), with cloud or local models
- REST API
- Full-text search in PDF and DOCX attachments
- Confluence, DOCX and PDF import
- Templates
- Page-level permissions
- Page verification and approval
- Public sharing and export controls per workspace or space

### Screenshots

<p align="center">
<img alt="home" src="https://docmost.com/screenshots/home.png" width="70%">
    
#### Bases
<img alt="base" src="https://docmost.com/screenshots/base_table.png" width="70%">
    
#### Timeline
<img alt="timeline" src="https://docmost.com/screenshots/features/timeline.png" width="70%">
    
#### Kanban
<img alt="kanban" src="https://docmost.com/screenshots/base_kanban.png" width="70%">
    
#### Calendar
<img alt="calendar" src="https://github.com/user-attachments/assets/a08d23e0-fea6-418d-ba21-69648f3ee95b" width="70%">
</p>

### License
Docmost core and the SelfDC community additions are available under the [GNU AGPL v3](LICENSE). Upstream copyright and license notices remain in place. The upstream enterprise modules are not covered by the AGPL and retain their separate Docmost Enterprise licenses, including `apps/server/src/ee`, `apps/client/src/ee`, `packages/ee`, and `packages/base-formula`. SelfDC does not change those terms or treat enterprise code as open source.

### Contributing

Community contributions are welcome. Keep community features independent of licensed enterprise modules. When reporting an issue, include the SelfDC revision, the upstream version it is based on, and steps to reproduce. See the [upstream development guide](https://docmost.com/docs/self-hosting/development) for the toolchain and project layout.

## Thanks
Special thanks to;

<img width="100" alt="Crowdin" src="https://github.com/user-attachments/assets/a6c3d352-e41b-448d-b6cd-3fbca3109f07" />

[Crowdin](https://crowdin.com/) for providing access to their localization platform.


<img width="48" alt="Algolia-mark-square-white" src="https://github.com/user-attachments/assets/6ccad04a-9589-4965-b6a1-d5cb1f4f9e94" />

[Algolia](https://www.algolia.com/) for providing full-text search to the docs.

