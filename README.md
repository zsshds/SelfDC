<div align="center">
    <h1><b>SelfDC</b></h1>
    <p>面向自托管团队的 Docmost 独立社区分支</p>
</div>

## 这是什么

SelfDC 从 Docmost 社区版（AGPL-3.0）分叉而来，为自托管团队补齐上游要付费、或需要私有服务端模块才能用的能力：自助注册（可加注册密钥）、模板、审计日志、API 密钥、TOTP 两步验证、个人空间、页面级权限、访问概览、MCP 服务器，以及一组原生计划类块。所有增量都实现于 AGPL 社区核心之上，不包含也不声称开源 Docmost 的企业版代码，与 Docmost, Inc. 没有隶属关系。

## 继承自哪里

| 项 | 值 |
| --- | --- |
| 上游仓库 | [docmost/docmost](https://github.com/docmost/docmost) |
| 基线版本 | [v0.98.1](https://github.com/docmost/docmost/releases/tag/v0.98.1) |
| 基线提交 | [`b1008701`](https://github.com/docmost/docmost/commit/b1008701d2902a4189f411e274a337f600aee8fe)（本仓库首个提交的父提交） |
| 额外合入的上游改动 | 仅 3 个 README/截图提交（`f1db886cd`、`6e1f9ed3a`、`9974682ab`），不含代码 |
| 许可证 | AGPL-3.0，见 [LICENSE](LICENSE)；上游企业模块保留其 Docmost 企业许可 |
| 企业版子模块 | `apps/server/src/ee` 未随本仓库分发（`.gitmodules` 指向上游私有仓库），目录为空 |

规模：上游 v0.98.1 → 当前 HEAD 共 13 个 fork 提交，86 个新文件、47 个修改、1 个重命名。编辑器、实时协作、页面树、权限判定等上游行为未改动。

核对差异：

```bash
git remote add upstream https://github.com/docmost/docmost   # 若尚未添加
git fetch upstream
git log --oneline b1008701d..HEAD               # fork 提交列表
git diff --stat b1008701d..HEAD                 # 全部改动
git diff b1008701d..HEAD -- apps/server/src     # 只看服务端
```

## 改了什么

| 能力 | 主要位置 | 行为 |
| --- | --- | --- |
| 自助注册 | `apps/server/src/core/auth/*`、`apps/client/src/pages/auth/self-register.tsx` | 工作区管理员在「设置 → 常规」开关；注册只需姓名、邮箱、密码，不发邮件、不做邮箱验证，新账号为普通成员。默认关闭，关掉即恢复「只有受邀者能加入」。 |
| 注册密钥（公网防滥用） | `apps/server/src/core/auth/registration-key.ts`、`apps/server/src/core/workspace/controllers/workspace.controller.ts`、`apps/client/src/ee/security/components/registration-keys.tsx` | 设置 `SELF_REGISTRATION_KEY_SECRET` 后，`/auth/self-register` 必须带 `SDC-…` 密钥：HMAC-SHA256 签名，有效期写在密钥里，无需建表、多实例天然一致；逗号分隔多个 secret 可无停机轮换；密钥在查邮箱之前校验，错误密钥不会泄漏邮箱是否已注册。签发在「设置 → Security & SSO → 自助注册密钥」里完成，只有所有者/管理员可见（`POST /workspace/registration-keys`，成员返回 403），每次签发写审计日志 `registration_key.created`；CLI 脚本保留给自动化与运维。 |
| 模板 | `apps/server/src/core/template` | 上游模板模块在 OSS 服务端实现并默认开启：所有者/管理员建工作区模板，空间管理员建空间模板，成员建模板受「允许成员使用模板」开关控制。 |
| 社区版替代企业功能 | `core/audit`、`core/api-key`、`core/mfa`、`core/personal-space`、`core/page`、`core/access-overview`、`core/mcp`、`integrations/licensing/community-license.ts` | 审计日志、API 密钥（只读/读写、过期、吊销）、TOTP 两步验证与备份码、个人空间、页面级权限、访问概览、MCP 服务器，以及安全/共享/导出/回收站保留/公共空间外观等开关。自托管实例一律视为已授权，`tier` 显示 `community`。 |
| 原生计划类块 | `packages/editor-ext`（`statusBlock`/`statusBoard`/`kanban`/`calendar`/`timeline`） | `/` 命令插入状态块、状态块看板、看板块、日历块、时间线块；数据存在页面内容里随协作同步，不依赖 Bases。 |
| 自托管 drawio | `docker-compose.yml` | 增加 drawio 服务，避开 diagrams.net 对非 80/443 端口 iframe Referer 返回 403 的问题。 |
| 本地开发与验收 | `docs/selfdc-local.md`、`apps/server/test/selfdc-local.smoke.mjs` | 本地实例启动方式、冒烟脚本、社区功能验收路径。 |

仍属上游企业版、本分支未实现：Bases、AI（聊天/写作/搜索）、SSO（SAML/OIDC/Google）、LDAP、SCIM、第三方集成、Confluence/DOCX/PDF 导入、DOCX/PDF 导出、SIEM 推送、页面验证与审批。完整清单与建议补齐顺序见 [docs/selfdc-community-features.md](docs/selfdc-community-features.md)。

<p align="center">
<img alt="editor" src="https://docmost.com/screenshots/editor.png" width="70%">
</p>

## 部署

### 依赖

- PostgreSQL（compose 使用 18）
- Redis（compose 使用 8，需持久化；限流与缓存依赖它）
- Node.js 与 pnpm：pnpm 版本由 `package.json` 的 `packageManager` 固定（12.21.0），镜像基于 `node:26-slim`
- 附件持久化目录（容器内 `/app/data/storage`）

### 方式一：Docker Compose（推荐）

`docker-compose.yml` 默认引用上游镜像 `docmost/docmost:latest`，**不包含本分支任何改动**，必须先自建镜像：

```bash
docker build -t selfdc:0.98.1 .          # 加固镜像改用 -f Dockerfile.hardened（需登录 dhi.io）
sed -i 's#image: docmost/docmost:latest#image: selfdc:0.98.1#' docker-compose.yml
docker compose up -d
```

上线前至少改这些（`docker-compose.yml` 的 `environment`）：

| 变量 | 说明 |
| --- | --- |
| `APP_URL` | 对外地址，如 `https://wiki.example.com`；影响 Cookie、分享链接与 WebSocket 地址 |
| `APP_SECRET` | ≥32 字符随机串：`openssl rand -hex 32` |
| `DATABASE_URL` | 指向 `db` 服务；同时把 compose 里的 `POSTGRES_PASSWORD` 改成强口令 |
| `REDIS_URL` | 指向 `redis` 服务；只在内网暴露 |
| `SELF_REGISTRATION_KEY_SECRET` | 需要自助注册时必填，见「首次启动」 |
| `DRAWIO_URL` | 必须是**浏览器可访问**的 drawio 地址（对应 compose 的 drawio 服务，默认 `http://localhost:8081`） |

附件存 `docmost` 卷，数据库与 Redis 各有独立卷；升级或迁移前先备份数据库和附件卷。

### 方式二：源码运行

```bash
pnpm install --frozen-lockfile
cp .env.example .env        # 填 APP_URL、APP_SECRET、DATABASE_URL、REDIS_URL
NX_DAEMON=false pnpm build  # 前端与服务端一起构建
pnpm --filter ./apps/server run start:prod   # 即 node dist/main
```

要点：

- `.env` 从**仓库根目录**读取（服务进程 cwd 是 `apps/server`，向上两级）
- 前端产物 `apps/client/dist` 由同一个进程托管，不需要单独的静态服务器
- 只在 `NODE_ENV=production` 时自动执行数据库迁移；其他环境请手动 `pnpm --filter ./apps/server run migration:up`
- 默认单进程即可承载协作；只有要把 `/collab` WebSocket 拆成独立进程时，才设置 `COLLAB_URL`/`COLLAB_PORT` 并额外运行 `pnpm collab`（即 `node dist/collaboration/main`）
- 探针：`GET /api/health`（检查 Postgres 与 Redis）、`GET /api/health/live`

### 首次启动

打开 `APP_URL/setup/register` 创建所有者与工作区。之后是否开放自助注册在「设置 → 常规」里决定。公网实例请**先配密钥再打开开关**：

```bash
# .env：生成并写入随机 secret
node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"
#   SELF_REGISTRATION_KEY_SECRET=<上面输出的值>

# 重启服务后签发密钥（--days 为有效期天数，--count 为数量）
pnpm --filter ./apps/server run registration-key:generate -- --days 7 --count 5
```

签发结果是 `SDC-XXXX-XXXX-…` 形式的字符串，发给需要注册的人，注册页会自动出现「注册密钥」输入框。未设置该变量时，只要打开自助注册就是任何人可注册（与原行为一致）。轮换：把新 secret 写在前面、旧值留在后面（`新,旧`），重发密钥，最后删掉旧值。

也可以不开终端：所有者或管理员在「设置 → Security & SSO」的「自助注册密钥」里填数量与有效天数直接生成，页面上逐个复制或全部复制；该面板对成员不可见，接口也会拒绝成员。密钥不落库，所以刷新页面后列表不再显示，有效期写在密钥本身。

### 反向代理（Nginx 示例）

```nginx
location / {
    proxy_pass http://127.0.0.1:3000;
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto $scheme;
    proxy_http_version 1.1;
    proxy_set_header Upgrade $http_upgrade;
    proxy_set_header Connection "upgrade";  # /collab WebSocket
}
```

`APP_URL` 使用 `https://` 时登录 Cookie 会自动带 `secure`，协作连接走 `wss`。

### 公网加固清单

- 自助注册默认关闭；需要开放时必须配置 `SELF_REGISTRATION_KEY_SECRET`
- `/auth/*` 已有 10 次/分钟/IP 的限流（Redis 计数），Redis 不要暴露公网
- 数据库与 Redis 只在内网；`APP_SECRET` 足够随机，`.env` 不进 Git
- 备份：Postgres 数据库 + 附件卷（`/app/data/storage`）
- 升级：备份 → `git pull` → `pnpm install --frozen-lockfile` → `pnpm build` → 重启（迁移自动执行）；镜像部署则重建镜像后 `docker compose up -d`

## 功能

上游社区版能力（未改动）：

- 实时协作
- 空间、组、权限管理
- 嵌套页面与拖拽排序
- 表格（列宽、合并单元格、表头、单元格底色）
- 图表（Draw.io、Excalidraw、Mermaid）
- 数学公式（KaTeX）
- 提示块与折叠块
- 同步块
- 页面标签
- 评论与可解决的讨论串
- 页面历史
- 公开分享
- 搜索
- 文件附件
- 内嵌（Airtable、Loom、Miro 等）
- 导入导出（Markdown、HTML、ZIP、Notion 导入）
- 打印为 PDF
- 页面与成员的 @提及
- Markdown 与快捷键
- 深色模式
- 页面默认查看/编辑模式
- 多语言（12+）

本分支补上的能力：

- 自助注册与注册密钥
- 模板（工作区模板、空间模板）
- 审计日志
- API 密钥
- TOTP 两步验证
- 个人空间
- 页面级权限
- 访问概览
- MCP 服务器
- 原生状态块 / 状态块看板 / 看板块 / 日历块 / 时间线块
- 安全、共享、导出、回收站保留、公共空间外观开关

仍属上游企业版（本分支未实现）：Bases、AI、SSO/LDAP/SCIM、第三方集成、Confluence/DOCX/PDF 导入、DOCX/PDF 导出、SIEM、页面验证与审批。

### 截图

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

## 本地开发

```bash
pnpm install --frozen-lockfile
cp .env.example .env
NX_DAEMON=false pnpm dev     # client:dev + server:dev
```

已有的本地测试实例、冒烟脚本与社区功能验收步骤见 [docs/selfdc-local.md](docs/selfdc-local.md)。注意本地冒烟会直接调用 `/auth/self-register`，因此本地 `.env` 不要设置 `SELF_REGISTRATION_KEY_SECRET`。

### 许可证

Docmost 核心与 SelfDC 的社区增量以 [GNU AGPL v3](LICENSE) 发布，上游版权与许可声明保留。上游企业模块不受 AGPL 覆盖，继续适用其 Docmost 企业许可，包括 `apps/server/src/ee`、`apps/client/src/ee`、`packages/ee`、`packages/base-formula`。SelfDC 不改变这些条款，也不把企业代码当作开源。

### 贡献

欢迎提交社区改动。请让社区功能与企业许可模块保持独立。报告问题时附上 SelfDC 修订号、所基于的上游版本和复现步骤。工具链与项目结构沿用[上游开发指南](https://docmost.com/docs/self-hosting/development)。

## 致谢

Special thanks to;

<img width="100" alt="Crowdin" src="https://github.com/user-attachments/assets/a6c3d352-e41b-448d-b6cd-3fbca3109f07" />

[Crowdin](https://crowdin.com/) for providing access to their localization platform.


<img width="48" alt="Algolia-mark-square-white" src="https://github.com/user-attachments/assets/6ccad04a-9589-4965-b6a1-d5cb1f4f9e94" />

[Algolia](https://www.algolia.com/) for providing full-text search to the docs.
