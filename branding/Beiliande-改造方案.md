# Beiliande v1.0 桌面智能体改造实施方案

**可执行实施版 · 基于 DeepSeek Harness 底座，面向独立产品二次开发**

## 一、产品定位与核心原则

本次改造的目标是将 DeepSeek Harness 作为底层引擎（Agent Loop、工具系统、沙箱、权限审批、MCP、Subagent、Session 持久化与回放、Electron 桌面宿主），在其之上打造独立桌面智能体 **Beiliande v1.0**：

1. **底座能力 100% 保留**：不改包名、通信协议、模型 ID、插件注册名、权限判定和历史会话格式；原有文件、终端、搜索、Web、MCP、Subagent、Plan/Goal、定时任务、右侧预览 Dock 等能力全部无损可用。
2. **新壳嵌旧件**：保留所有前端 `SlotMap` 插槽契约与高价值业务组件（`ui-workspace`、`ui-approval`、`ui-tool`、`ui-sidebar-right`、`ui-plugin-manager`、`ui-schedule`、`ui-settings`、`ui-input-trigger`），在此基础上按 **Codex 风格** 重塑视觉体系、侧边栏结构、顶部栏、消息流和输入舱。
3. **身份清晰、合规透明**：所有内置模式统一声明为由 Beiliande 研发的 AI 智能体，同时区分产品研发方与底层模型提供方，保留开源许可与真实服务连接提示，不做模型输出全文替换。
4. **安全回滚**：改造前基线已备份至 Git 分支 `backup/pre-v1.0` 与标签 `v0-pre-redesign`，并配套一键回滚脚本 `branding/rollback-to-pre-v1.0.cmd`，回滚仅还原程序与构建产物，不删除 `%USERPROFILE%\.beiliande` 中的用户会话数据。

---

## 二、阶段 1：智能体身份统一与上游专属行清理

| 模块 | 文件位置 | 实施内容 |
| --- | --- | --- |
| 核心身份 | `packages/core/system-prompt/src/index.ts` | 将 `harness:identity` 明确为 Beiliande 研发的 AI 智能体，区分应用层与底层模型提供方，要求按用户语言回复 |
| Web 默认配置 | `packages/bundle/web-app/cordis.patch.yml` | 1. 将 `system-prompt.personaPrefix` 统一为 Beiliande 角色定义；<br>2. 禁用上游专属行：`desktop-product-telemetry`、`product-analytics`、`deepseek-chat-import`、`action-cards` / `client-ui-action-cards`、`creation-recommendations` / `client-ui-creation-recommendations`、`plugin-recommendations` / `client-ui-plugin-recommendations` |
| 五套内置预设 | `packages/bundle/web-app/presets/{chat,standard,ptc,minimal,cordis}.patch.yml` | 1. `chat.patch.yml`：移除旧研发方硬编码，保留 `complete: true` 与 `includeRuntimeContext: false`，改为 Beiliande 纯对话身份；<br>2. `standard.patch.yml`、`ptc.patch.yml`、`cordis.patch.yml`：将角色定义与底层模型名分离，避免将模型提供方推断为产品研发方；<br>3. `minimal.patch.yml`：在 `complete: true` 下补充 Beiliande 身份声明 |
| SDK 预设同步 | `packages/bundle/sdk-preset/presets/*.patch.yml` | 运行 `pnpm run gen-sdk-preset-patches` 自动同步生成，不手工双改 |

**内置身份规则（精简英文内核，保证多模型遵循与缓存稳定）**：
- 核心身份：`You are Beiliande, an AI agent developed by Beiliande. Reply in the user's language. State your product identity and available session capabilities when asked who you are. Do not attribute your product development to the underlying model provider, and do not claim Beiliande trained third-party models. Only mention the active model or provider when asked or needed, based on confirmed runtime facts.`
- 纯聊天模式（`complete: true`）：保留纯对话能力边界，不夹带代码/工作区上下文。

---

## 三、阶段 2：欢迎界面 `v1.0` 与去水印

| 模块 | 文件位置 | 实施内容 |
| --- | --- | --- |
| 欢迎页版本徽标 | `packages/client/ui-conversation/src/client/locales.ts` | 将全部内置语言中的 `hero.preview` 从 `预览版` / `Preview` 改为 `v1.0` |
| 首页大水印移除 | `packages/client/ui-brand-official/src/client/index.ts` | 移除 `conversation.hero.frame` 的右下角大图形/像素鲸鱼注册，保持欢迎页干净清爽；保留 `sidebar.brand.mark` 与 `sidebar.brand.name` |
| 侧栏品牌呈现 | `packages/client/ui-brand-official/src/client/Brand.tsx` | 展示 Beiliande 标志与名称，配合顶部清爽排版 |

---

## 四、阶段 3：Codex 风格桌面布局与视觉重塑（保留全套 Harness 插槽）

参考 Codex 桌面端布局的五个核心特征，通过定制主题 token、壳层样式与组件排布实现，**不破坏任何 `SlotMap` 插槽契约**：

1. **双表面极简对比（`ui-theme`）**
   - 左侧边栏使用极浅暖灰底色（浅色 `#f7f7f8` / 深色 `#16171a`），主内容区使用纯白（浅色 `#ffffff` / 深色 `#111214`），左右以清晰的 `1px` 细线分割。
   - 统一深蓝（`#1e40af` / `#2563eb`）作为主交互色与发送按钮色，红色作为标识细节与危险操作色，提升清晰度与桌面工作台质感。
2. **Codex 风格左侧边栏（`ui-sidebar`）**
   - 顶部紧凑品牌头（Beiliande + `v1.0` 标签 + 折叠/操作按钮）。
   - 主导航区紧凑无边框列表：“新任务/新聊天”置顶，紧跟 `sidebar.panellist` 注册的全局功能（自动化、插件、更多）。
   - 下方承接 `sidebar.workspaces`（保留项目分组、置顶、最近会话与搜索），优化字体、行距和 hover 圆角反馈。
   - 底部固定栏承接 `sidebar.settings` 与 `sidebar.footer.action`。
3. **主区顶部单行栏与居中阅读流（`ui-layout` / `ui-conversation` / `ui-chat`）**
   - 顶部单行标题栏：清爽细底线、左侧任务标题、右侧精简操作与右栏 Dock 切换按钮（无缝承接文件、终端、浏览器、文档预览）。
   - 消息流优化：用户消息采用 Codex 风格柔和浅蓝圆角卡片靠右对齐，AI 回复采用清爽左对齐文档流，思考/工具过程保持可折叠紧凑结构。
4. **底部悬浮圆角输入舱（`ui-conversation` `InputBar`）**
   - 大圆角白底输入舱、极轻描边与柔和阴影，左下保留 `+`、权限与模式选择，右下保留模型选择与醒目的深蓝圆形发送按钮。
   - 完整保留 `/` 指令、`@` 文件/会话引用、附件拖拽、Plan 开关和队列状态。
5. **空会话欢迎页（`EmptyHero`）**
   - 居中展示 Beiliande 图标 + 欢迎标题 + `v1.0` 徽标，下方紧接工作区/模式选择与 Codex 风格输入舱，无右下角大水印。

---

## 五、阶段 4：构建、验证与替换本机旧版本

1. 运行 `pnpm run gen-sdk-preset-patches` 同步 SDK 预设。
2. 运行 `pnpm run build:artifacts` 与 `pnpm run build:check` 验证全量编译与类型检查通过。
3. 运行定向客户端/预设单元测试，确认核心功能无回归。
4. 若需要刷新桌面运行时，执行桌面准备脚本并关闭旧进程后验证 `Beiliande.cmd` 启动新版本。
5. 替换即生效（桌面快捷方式与 `Beiliande.cmd` 直接加载当前目录构建产物），并保留一键回滚脚本。

---

## 六、回滚机制

- **备份基线**：Git 分支 `backup/pre-v1.0`、标签 `v0-pre-redesign`。
- **一键回滚**：双击或运行 `branding\rollback-to-pre-v1.0.cmd`：
  1. 自动结束正在运行的 Beiliande Electron 进程；
  2. 将仓库代码切回 `v0-pre-redesign`；
  3. 自动重新执行 `pnpm run build:artifacts` 恢复旧版构建产物；
  4. **全程不触碰 `%USERPROFILE%\.beiliande` 中的用户会话与凭据数据**。
