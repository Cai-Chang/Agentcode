# Beiliande 本地开发

源码取自 [上游提交 e018ed8](https://github.com/deepseek-ai/deepseek-harness/commit/e018ed8b99eca2bef24dcd5299146e4e9ab002c4)。本地初始提交的文件树为 `d99b502107c5b37d00a5a13d5e9b4f49490a444e`，与上游一致。Git 历史从本地导入开始，原版可通过 `git show HEAD:路径` 查看（提交本地改动前）。保留上游包名、模型名、API 地址和许可证。

## 启动与停止

双击桌面的 Beiliande 或项目根目录的 `Beiliande.cmd`，直接启动 Electron 桌面窗口。应用数据位于 `%USERPROFILE%\.beiliande`，桌面端用户配置位于 `%APPDATA%\Beiliande`。使用应用菜单或托盘菜单中的退出命令停止应用。

## 继续开发

在仓库根目录使用 Node.js 和 pnpm。安装依赖用 `pnpm install --frozen-lockfile`，更新源码后执行 `pnpm run build:artifacts` 并重启。重新安装依赖或更改工作区包后，退出桌面应用，再运行 `node --import tsx apps/desktop/scripts/dev.ts --skip-build --prepare-project-only`。如需重新准备内置运行时，执行 `node --import tsx apps/desktop/scripts/prepare-primary-runtime.ts`。

原始上传图片为 `branding/original.png`，矢量图为 `branding/beiliande.svg`。生成 ICO 和安装器图片时先运行 `npm install --prefix branding/tools`，再执行 `node branding/icons.cjs`。Web 安装图标和托盘分别由 `node apps/web/scripts/render-app-icons.ts` 和 `node apps/desktop/scripts/render-tray-icon.ts` 生成，使用 apps/desktop/resources 下的 SVG。前端图形组件位于 packages/client/ui-primitives/src/client/FishLogo.tsx。

Windows 电脑操作插件及其视觉提示需要 .NET SDK。快捷方式使用当前源码目录中的 Electron 和编译产物。移动目录后需要更新快捷方式。
