# SelfDC 本地开发

源码位于 `C:\Work\SelfDC`，在 Docmost `v0.98.1` 社区核心上增加自助注册和共享页面模板。本地服务监听 `http://127.0.0.1:13001`。这里的数据库、Redis 和附件目录都是测试用，不连接线上工作区。

## 启动已有测试环境

在 Git Bash 运行：

```bash
docker --context desktop-linux start selfdc-dev-db selfdc-dev-redis
cd /c/Work/SelfDC/apps/server
NODE_ENV=production HOST=127.0.0.1 node dist/main
```

本地工作区 `SelfDC Smoke` 已初始化，所有者为 `owner@selfdc.test`。本机测试密码保存在 `data/selfdc-local/smoke-owner.env`，该文件不进入 Git。`.env` 同样不进入 Git。

## 使用

- 注册：所有者或管理员打开「设置 → 常规」，开启「允许自助注册」。在未登录窗口打开 `/register`，填显示名、邮箱、密码。注册后用邮箱登录，账号为普通成员。无邮件验证或邮件密码找回。开关默认关闭，验收脚本会恢复测试前的开关状态。
- 注册密钥（公网必需）：设置 `SELF_REGISTRATION_KEY_SECRET`（≥32 字符的随机串，`node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"`）后，`/register` 必须填写一次性签发、带有效期的注册密钥；`pnpm --filter ./apps/server run registration-key:generate -- --days 7 --count 5` 生成。密钥用 HMAC-SHA256 签名、Crockford base32 编码（`SDC-XXXX-…` 32 位，易手抄），有效期写在密钥里，无需落库；也可以在「设置 → Security & SSO → 自助注册密钥」里由所有者/管理员生成（成员看不到该面板，`POST /workspace/registration-keys` 对成员返回 403），签发动作会写入审计日志 `registration_key.created`。未设置该变量时行为不变（开启自助注册即任何人可注册）。轮换：把新密钥追加到逗号分隔列表里，签发新密钥，最后删掉旧值。本地开发验证用的 `.env` 不要设置这个变量：`apps/server/test/selfdc-local.smoke.mjs` 会直接调用 `/auth/self-register` 注册测试账号，启用密钥后会返回 403。
- 计划类块：编辑器 `/` 命令新增「状态块」「看板块」「日历块」「时间线块」。状态块可自定义状态与「归属」两组选项（增删改名称与颜色），头部会显示块创建者（`创建者：姓名`），块内可插入图片、视频、表格等任意块；看板模式「状态块看板」把多个状态块竖着排在一起，可按归属、状态组合筛选，也能按块标题关键词搜索（筛选与搜索都属于每个读者自己，存在浏览器本地、不写进文档，两个人可以各自筛选；隐藏的块不丢数据）；看板的工具栏（搜索、归属、状态、添加块、更多）随视口浮动，长列表不用滚回顶部就能筛选（浮动位置按页面顶栏、页面标题栏、格式化工具栏的实际高度测量，不会压在这些固定条下面）；在工具栏点「+」新增状态块后页面会自动滚到看板底部的新块处，若当时的筛选会把这个新块藏起来则自动清空筛选；状态/归属/条形/事件的配色来自一套莫兰迪色板，颜色随节点保存为色值；状态块整块的底色、描边与标题都按当前状态着色（不是只留一条左侧色条），浅色深色模式下都能分辨；看板卡片可拖动换列；日历按月份记录带日期的事件；时间线按起止日期画条形。数据都在页面内容里，随协作同步，不需要 Bases。
- 模板：使用官方「模板」入口（`/templates`）。所有者/管理员可创建工作区模板，空间管理员可创建空间模板；成员能否创建模板由「允许成员使用模板」开关决定。空间菜单与空页面中的「从模板创建」可直接生成页面。此前自建的「共享模板」目录已删除。
- 企业版替代功能：社区版在 OSS 核心上重新实现了审计日志、API 密钥、TOTP 两步验证、个人空间、页面级权限、访问概览，并开放安全/共享/导出/回收站保留/公共空间外观等开关。授权列表见 `apps/server/src/integrations/licensing/community-license.ts`，功能与剩余项见 `docs/selfdc-community-features.md`。这些功能不需要许可证，工作区授权的 `tier` 显示为 `community`。
- 审计日志：设置 → 审计日志与 SIEM（所有者可见）。可筛选事件、查看变更/元数据、调整保留天数；登录、空间、页面、API 密钥、MFA、页面权限等 OSS 事件都会写入。
- API 密钥：设置 → 账户 API keys（成员）或 API 管理（管理员）。可选择只读/读写、过期时间；只读密钥访问写接口返回 403。管理员可开启「仅管理员创建」。
- 两步验证：设置 → 安全 → 2-step verification。启用后登录先经过 `/mfa/verify`；工作区可强制 MFA。设置页需要输入密码确认关闭或重置备份码。
- 个人空间：设置 → 工作区开启「允许个人空间」后，成员头像菜单可创建并进入自己的空间；个人空间不可归档。
- 页面级权限：页面右上「分享」中可限制页面并添加成员/组。至少保留一名可编辑者；父页限制会被子页继承。
- 访问概览：成员/组操作菜单中的「查看访问」。展示成员经直接授权或组获得的空间、以及组的成员与空间数。
- MCP：设置 → AI 设置 → MCP，打开开关后复制 `<APP_URL>/mcp`。先在「设置 → 账户 → API keys」创建 API 密钥（建议读写；只读密钥只会看到读工具），再在 MCP 客户端填写 `Authorization: Bearer <API 密钥>`。暴露的工具包括页面增删改查、移动/复制、空间、评论、模板、附件搜索和成员列表。关闭开关或吊销密钥后连接立即失效；「强制 OAuth」仍属企业版，未启用。

## 构建和验收

```bash
cd /c/Work/SelfDC
export PATH="/c/Work/SelfDC/data/selfdc-local/bin:$PATH"
NX_DAEMON=false pnpm build --output-style=static
```

构建结束后，重启应用进程再测试，避免旧进程仍引用旧的带哈希前端资源。

```bash
node --env-file=data/selfdc-local/smoke-owner.env --test apps/server/test/selfdc-local.smoke.mjs
```

验收会在 `SelfDC Smoke` 创建合成测试账号、空间、页面和附件；请勿用于实际团队数据。不要开放该开发实例的网络端口。
