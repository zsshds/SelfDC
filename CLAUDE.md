# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## 项目

SelfDC 是 Docmost v0.98.1（提交 `b1008701`）的自托管分支，在 AGPL-3.0 核心上重新实现 Docmost 的付费能力。fork 差异见 `README.md` 与 `docs/selfdc-community-features.md`；本地测试实例与冒烟脚本见 `docs/selfdc-local.md`。

- 上游企业版服务端模块（`apps/server/src/ee`）是空的 git 子模块（私有，不随仓库分发）。EE 功能默认关闭，除非在 `apps/server/src/core/*` 下以 OSS 模块重新实现，并注册到 `apps/server/src/integrations/licensing/community-license.ts` 的 `COMMUNITY_FEATURES`。自托管工作区授权为 `tier: community`。
- 社区功能与企业版开关的客户端 UI 都在 `apps/client/src/ee/*` 下；不要因为路径带 `ee/` 就当作禁区。
- 没有服务端实现时，禁止把功能加入 `COMMUNITY_FEATURES`（该文件注释已说明）。
- fork 新增能力（注册密钥、模板、审计、API 密钥、TOTP MFA、个人空间、页面级权限、访问概览、MCP 服务器、原生状态块/看板/日历/时间线块）是主要工作区。上游行为（编辑器、实时协作、页面树、权限判定）基本未改。

## 命令

包管理器：pnpm 12.21.0（`package.json` 中固定），Node 26。构建用 Nx；本环境设 `NX_DAEMON=false`（README 本地文档如此）。

```bash
pnpm install --frozen-lockfile
cp .env.example .env                       # 根目录 .env 被服务端（apps/server 向上两级）与 Vite 读取
NX_DAEMON=false pnpm build                 # 构建全部包
pnpm client:build | pnpm server:build | pnpm editor-ext:build
pnpm dev                                   # 并行运行 client:dev + server:dev
pnpm client:dev                            # Vite，代理 /api、/socket.io、/collab 到 APP_URL
pnpm server:dev                            # nest start --watch
pnpm --filter ./apps/server run start:prod # node dist/main，托管 apps/client/dist
pnpm --filter ./apps/server run collab:prod  # 设置 COLLAB_URL 时可单独起协作进程
```

构建顺序重要：`editor-ext`（及其他包）必须先于 server/client 构建；Nx 的 `dependsOn: ^build` 在 `pnpm build` 中自动处理。

数据库迁移（仅 `NODE_ENV=production` 自动执行；其他环境手动执行）：

```bash
pnpm --filter ./apps/server run migration:up
pnpm --filter ./apps/server run migration:create -- --name=foo   # Kysely 迁移在 apps/server/src/database/migrations
pnpm --filter ./apps/server run migration:codegen                # 从数据库重新生成 src/database/types/db.d.ts
```

注册密钥 CLI：

```bash
pnpm --filter ./apps/server run registration-key:generate -- --days 7 --count 5
```

测试：

```bash
# 服务端（Jest，配置内联在 apps/server/package.json；rootDir 为 src）
cd apps/server && npx jest src/integrations/licensing src/core/mfa src/core/api-key src/core/audit
cd apps/server && npx jest src/core/auth/registration-key.spec.ts -t "some test name"

# 客户端（Vitest，jsdom，@docmost/editor-ext 别名指向 packages/editor-ext/src）
pnpm --filter ./client test
pnpm --filter ./client exec vitest run src/features/editor/components/slash-menu/menu-items.test.ts
pnpm --filter ./client test:watch

# 端到端冒烟（需运行中的本地实例；见 docs/selfdc-local.md）
node --env-file=data/selfdc-local/smoke-owner.env --test apps/server/test/selfdc-local.smoke.mjs

# 检查
pnpm --filter ./client lint
pnpm --filter ./apps/server lint        # 注意：带 --fix
```

本地开发实例：`docs/selfdc-local.md` 说明 `http://127.0.0.1:13001`、Docker 容器 `selfdc-dev-db`/`selfdc-dev-redis`，以及未入库的 `data/selfdc-local/smoke-owner.env`。本地 `.env` 不要设置 `SELF_REGISTRATION_KEY_SECRET`：冒烟脚本直接调用 `/auth/self-register`，启用密钥后会返回 403。

## 架构

### Monorepo 结构
- `apps/server`：NestJS 11 + Fastify、Kysely + `postgres` 驱动、Redis（ioredis）、BullMQ、Hocuspocus/Yjs 协作。全局路由前缀 `api`（`main.ts` 中的例外：`/mcp`、`/share/*`、`/docs/*`、`/robots.txt`、`.well-known`）。健康检查：`GET /api/health`、`/api/health/live`。
- `apps/client`：React 19、Vite、Mantine、TipTap、React Query、Jotai、i18next。`features/` 放业务 UI，`pages/` 放路由，`ee/` 放企业/社区功能 UI。
- `packages/editor-ext`：共享 TipTap 扩展/节点（构建到 `dist`，通过 workspace 引用）。新编辑器节点放这里；节点视图放 `apps/client/src/features/editor/components/<name>/`，并在 `apps/client/src/features/editor/extensions/extensions.ts` 与 `components/slash-menu/menu-items.ts` 注册。
- `packages/base-formula`、`packages/ee`：支撑包。
- `Dockerfile` / `Dockerfile.hardened` 构建 server+client 镜像；`docker-compose.yml` 默认引用上游 `docmost/docmost:latest`，必须改为自建镜像。`DRAWIO_URL` 必须浏览器可访问（compose 自带 drawio 服务，避开 diagrams.net 对非 80/443 端口 iframe Referer 返回 403 的问题）。
- `/scripts`、`.deploy`、`data` 是未入库的本地部署工具；不要提交。

### 服务端结构
- `src/core/*`：领域 Nest 模块（auth、workspace、page、space、template、audit、api-key、mfa、personal-space、access-overview、mcp 等），在 `src/core/core.module.ts` 中装配。全局中间件：`DomainMiddleware`、`AuditContextMiddleware`；`app.module.ts` 中的 `AuditActorInterceptor`。
- `src/integrations/*`：environment、storage、mail、queue、redis、static、export/import、licensing、社区审计（`integrations/audit/community-audit.service.ts` 监听 OSS 审计事件并写入 `audit` 表）、throttle、outbound、encryption。
- `src/database`：Kysely 配置、`migrations/`（时间戳命名）、生成的类型。`src/collaboration` 与 `src/ws`：Hocuspocus 网关（`/collab`）、Yjs 页面内容持久化、Socket.IO + Redis 适配器的实时事件。
- 功能开关使用 `Feature` 枚举（`src/common/features.ts`）和 `LicenseCheckService`；社区能力通过 `community-license.ts` 合并。
- 自助注册：仅工作区允许时 `/auth/self-register` 开放；设置 `SELF_REGISTRATION_KEY_SECRET` 后必须提供 HMAC-SHA256 签名密钥（`SDC-...`，有效期内嵌，无数据库表），并在查邮箱之前校验。逗号分隔多个 secret 可无停机轮换。签发接口 `POST /workspace/registration-keys`（仅所有者/管理员，写审计事件 `registration_key.created`）与 CLI `src/scripts/generate-registration-key.ts`。

### 编辑器扩展模式（原生计划类块）
`statusBlock`、`statusBoard`、`kanban`、`timeline`、`calendar` 是 `packages/editor-ext/src/lib/*` 中定义的 TipTap 节点，数据全部存在页面内容里的节点属性中（随 Yjs 协作同步，不依赖后端或 Bases）。客户端节点视图在 `apps/client/src/features/editor/components/{status-block,status-board,kanban,timeline,calendar}/`；看板筛选状态是每个读者的浏览器本地状态（`filter-store.ts`），不写入文档。客户端 Vitest 将 `@docmost/editor-ext` 解析到源码，但 server/client 构建消费 `packages/editor-ext/dist`，修改该包后需重建。

### 配置
- 服务端从仓库根目录读取 `.env`；Vite `loadEnv` 读取根目录 `.env`，并通过 `define.process.env` 注入选定变量（见 `apps/client/vite.config.ts`）。关键变量：`APP_URL`、`APP_SECRET`、`DATABASE_URL`、`REDIS_URL`、`DRAWIO_URL`、`SELF_REGISTRATION_KEY_SECRET`、`STORAGE_DRIVER`、`MAIL_DRIVER`。
- `.env` 与 `.env.bak-*` 是本地文件；绝不提交密钥。

## 约定
- 回答使用中文（代码、标识符、命令、错误原文保留英文）。
- 提交信息遵循 Conventional Commits 并带 scope，如 `feat(editor): ...`、`fix(auth): ...`、`docs: ...`、`chore(build): ...`。
- 社区功能与企业许可模块保持独立；保留上游许可声明。核心与社区增量采用 AGPL-3.0；EE 模块沿用其自身许可。
- 用户文档用中文（`README.md`、`docs/*.md`）；代码标识符与注释用英文。
