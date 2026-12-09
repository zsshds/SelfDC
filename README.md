<div align="center">
    <h1><b>SelfDC</b></h1>
    <p>An independent community fork of Docmost for self-hosted teams.</p>
</div>

## About this fork

SelfDC starts from [Docmost v0.98.1](https://github.com/docmost/docmost/releases/tag/v0.98.1), commit [`b100870`](https://github.com/docmost/docmost/commit/b1008701d2902a4189f411e274a337f600aee8fe). Docmost and its contributors built the original collaborative wiki, editor, and workspace system. SelfDC is not an official Docmost edition and is not affiliated with Docmost, Inc.

The additions in SelfDC are independently implemented on the AGPL-3.0 community core:

- **Self-registration:** workspace admins can opt in to name, email, and password signup. No SMTP or email verification is required. New accounts are ordinary members; leave signup off if everyone who can reach the instance should not be able to join.
- **Shared page templates:** use **Shared templates** in the main sidebar. Admins can publish snapshots of existing pages; members can create independent copies in spaces where they can create pages. This catalog is separate from Docmost's paid Templates feature and does not unlock it.

## Getting started

Use the [upstream development guide](https://docmost.com/docs/self-hosting/development) to build the source from this fork. The upstream Docmost image does not include SelfDC changes. For this revision, use the package manager pinned in `package.json`, and provide PostgreSQL, Redis, and a local `.env` based on `.env.example`. Do not commit the `.env` file.

The original project is at [docmost/docmost](https://github.com/docmost/docmost). See the [upstream documentation](https://docmost.com/docs) for unchanged features.

## Features

- Real-time collaboration
- Diagrams (Draw.io, Excalidraw and Mermaid)
- Spaces
- Permissions management
- Groups
- Comments
- Page history
- Search
- File attachments
- Embeds (Airtable, Loom, Miro and more)
- Translations (10+ languages)

### Screenshots

<p align="center">
<img alt="home" src="https://docmost.com/screenshots/home.png" width="70%">
<img alt="editor" src="https://docmost.com/screenshots/editor.png" width="70%">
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

