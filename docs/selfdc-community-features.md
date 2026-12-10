# SelfDC 社区版功能（替代企业通行证）

SelfDC 不包含 Docmost 私有的服务端 EE 代码（`apps/server/src/ee` 是未随仓库分发的私有子模块）。社区版在 AGPL 核心上重新实现了其中一部分付费能力，并按 `community` 授权对这些功能全部开放，不需要企业许可证。

授权入口：`apps/server/src/integrations/licensing/community-license.ts`。`LicenseCheckService` 在自托管实例上会把这些功能始终视为已授权；若放入官方 EE 模块，EE 的许可证仍可追加更多功能。

## 已经实现并默认开启

| 功能 | 客户端 | 服务端实现 | 说明 |
| --- | --- | --- | --- |
| 审计日志 | `/settings/audit` | `core/audit` + `integrations/audit/community-audit.service.ts` | 把 OSS 各服务已经发出的审计事件写入 `audit` 表；支持筛选、游标分页、保留天数设置。系统事件（清理、导入）也会写入。 |
| API 密钥 | 账户与工作区 API keys | `core/api-key` | 创建/重命名/吊销、只读/读写 scope、过期时间、`restrictApiToAdmins`、`lastUsedAt`。JWT 策略会校验密钥状态、工作区、创建者与 scope。 |
| 两步验证（TOTP） | 安全设置 → 2-step verification | `core/mfa` | 支持 Google Authenticator 等 TOTP、8 个一次性备份码、工作区强制 MFA、登录时的短期转移令牌与 `/mfa/verify`。密码/备份码确认沿用现有策略。 |
| 个人空间 | 工作区设置开关、头像菜单 | `core/personal-space` | 成员按需创建自己的 `isPersonal` 空间；可用空间设置关闭入口；个人空间不可归档。 |
| 页面级权限 | 页面分享/权限面板 | `core/page/page-permission.controller.ts` + `services/page-permission.service.ts` | 限制/解除限制、添加/移除成员或组、修改角色、最少保留一名可编辑者、继承限制信息。复用 OSS 的 page access 判定与协作实时踢出/加入通知。 |
| 访问概览 | 成员与组的「查看访问」 | `core/access-overview` | 查看某个成员可访问的空间/组及来源（直接或经组）、某个组可访问的空间与成员数。仅管理员/所有者可用。 |
| MCP 服务器 | 设置 → AI 设置 → MCP | `core/mcp` | `/mcp` 暴露 22 个与工作区交互的工具（页面增删改查、移动/复制、空间、评论、模板、附件搜索、成员）；使用 API 密钥 Bearer 认证，只读密钥自动只暴露读工具；支持 MCP 2025-06-18 Streamable HTTP。OAuth 强制开关仍属 EE（未授予 `mcp:controls`）。 |
| 安全与共享开关 | 安全设置、空间设置 | 既有 OSS 服务 + 授权开关 | `SECURITY_SETTINGS`、`SHARING_CONTROLS`、`EXPORT_CONTROLS`、`RETENTION`、`VIEWER_COMMENTS`、`PUBLIC_SPACE_APPEARANCE`。这些开关的校验逻辑本来就在 OSS 服务内。 |
| 模板 | 模板列表/套用/变量 | `core/template` | 上游付费模板的服务端实现已在 OSS 中，社区版直接启用；成员建模板受工作区开关控制。 |
| 计划类原生块（状态块/看板/日历/时间线） | `/` 命令中的「状态块」「看板块」「日历块」「时间线块」 | `@docmost/editor-ext` 的 `statusBlock`、`kanban`、`timeline`、`calendar` 节点 | 数据作为节点属性写在页面内容里，随协作同步，不依赖任何后端模块。状态块支持自定义状态与归属两组选项（增删改、改颜色），头部显示创建者，并内嵌任意块（图片、视频、表格、其它块）；`statusBoard` 把状态块竖排成看板并按归属/状态筛选（筛选是每个读者的本地状态，不写回文档）；看板卡片可在列表间拖动。授权无需 Bases。 |

覆盖到的验收：

- 单元测试：`community-license.spec.ts`、`totp.util.spec.ts`、`api-key.service.spec.ts`、`audit.service.spec.ts`、`mcp-auth.service.spec.ts`。
- 端到端冒烟：`apps/server/test/selfdc-local.smoke.mjs` 中 `community edition reimplemented enterprise features work end to end` 与 `MCP server serves workspace tools to API keys`，覆盖授权列表、审计、API 密钥只读限制、MFA 状态、个人空间、页面限制/解除、访问概览，以及 MCP 初始化/工具列表/工具调用/只读密钥限制/关闭后拒绝请求，并在结束时清理夹具与恢复工作区设置。

## 仍需企业版/私有 EE 代码的功能

这些功能依赖尚未在 OSS 中存在的服务端实现或第三方集成，社区版保持关闭，以免开放无法工作的界面：

- **Bases**（表格/看板/日历/时间线）：需要 DuckDB、实时协作、公式引擎等服务端模块，规模最大。社区版不再在 `/` 命令里显示这些死项：只有工作区真正授权 `bases` 时才出现「基础（行内）/看板/日历/时间线/表单」，自托管默认用上面的原生块替代。
- **AI**（聊天、写作助手、AI 搜索、AI 问答）：需要模型提供商集成、AI 会话存储与策略控制；客户端已有完整 UI，但服务端不在仓库内。MCP 服务器本身已实现，见上表。
- **SSO（SAML/OIDC/Google）/ LDAP / SCIM / OAuth 授权服务器**：需要与外部身份源对接及协议实现。
- **集成（GitHub/GitLab/Jira/Azure DevOps/Linear/Figma/Microsoft 365）**：服务端 provider 与凭据管理仅在 EE 子模块中。
- **导入 Confluence / DOCX / PDF** 与 **附件全文索引（Typesense）**：`mammoth`、`pdf-inspector` 依赖已在仓库，但 EE 服务实现缺失，可在后续补充。
- **DOCX / PDF 导出**：客户端已调用 `/docx-export` 与 `/pdf-export/*`，服务端控制器未在 OSS 中。
- **SIEM 流式推送**：需要目标管理、失败重试与事件格式化。
- **页面验证与审批**：涉及状态机、通知与调度，表结构已在数据库迁移中。

如果要继续补齐，建议顺序：DOCX 导出与 DOCX/PDF 导入（自包含、依赖已就绪）→ 公告（规则较多但纯 CRUD）→ 页面验证 → SIEM。Bases 与 AI 建议单独立项。

## 开发与验证

```bash
cd /c/Work/SelfDC
export PATH="/c/Work/SelfDC/data/selfdc-local/bin:$PATH"
NX_DAEMON=false pnpm build --output-style=static
```

重启后端进程后：

```bash
node --env-file=data/selfdc-local/smoke-owner.env --test apps/server/test/selfdc-local.smoke.mjs
cd apps/server && npx jest src/integrations/licensing src/core/mfa src/core/api-key src/core/audit
```

冒烟脚本会创建并清理合成空间、页面、API 密钥与个人空间，并恢复 `allowPersonalSpaces` 开关；请只在一次性本地实例上运行。
