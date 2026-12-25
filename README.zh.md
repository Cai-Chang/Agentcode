# Agentcode

[English](README.md) | 中文

**Agentcode** 是一款本地优先、全插件化架构的 **企业级 AI 智能体桌面工作台**，内置多用户统一认证、部门级中英双语 RAG 知识库与完整本地执行能力（代码与文件读写、终端沙箱、Office 文档制作、MCP 连接器、子智能体协作与定时自动化任务）。

## 核心特性

- **企业账号统一认证与启动门禁**
  - 打开客户端即进入无框全屏企业登录门户（挂接根级覆盖层，无法通过缩放或折叠侧边栏绕过），右上角提供低调的服务器地址配置图标，便于对接任意公司内网服务。
  - 左下角合并为唯一企业账号与设置入口，支持员工自助修改密码、切换账号与退出登录；登录态实时自动同步给对话内的 RAG 检索工具，全局只需登录一次。
- **原生部门级中英双语 RAG 知识库与管理台**
  - 左侧栏内置原生 **「知识库」** 面板，普通员工可检索已授权知识库并发起跨部门限时访问申请，管理员自动解锁完整可视化管理后台。
  - **组织与权限矩阵（适配千人规模）**：支持部门增删改与启停、员工新建/角色与多部门分配/搜索分页/重置密码/删除；知识库权限按部门勾选授权并自动统计继承人数，跨部门额外允许与显式禁止均支持账号实时检索添加。
  - **全生命周期治理**：支持 `.docx` / `.pptx` / `.xlsx` / `.pdf` / `.md` / `.txt` / `.csv` 多格式上传解析、上传自动冲突检测、单文档版本升级、SHA-256 防重复版本快照、历史快照搜索与一键回滚，以及全量审计日志。
  - **零依赖企业中心服务（`services/enterprise-hub`）**：单进程 Node.js + SQLite 即可启动，搭配 `BAAI/bge-m3`（1024 维）开启「词法 + 向量」双路混合检索，支持中英文及跨语种精准召回。
- **完整桌面智能体工作台**
  - 支持标准模式、聊天模式、PTC 模式、极简模式与创造模式，内置自适应思考强度滑块（按模型实际档位动态适配 2～5 档）。
  - 工作区顶部内置「正在运行」实时分组，支持会话归档与永久删除、右侧无边框实时性能指标（`tok/s` / 缓存命中 / 上下文占比），以及内网私有模型或任意 OpenAI / Anthropic / Gemini 兼容 API 接入。

## 系统架构

```mermaid
flowchart TB
  subgraph Client["员工电脑：Agentcode 桌面端（Windows x64）"]
    UI["Electron + React 前端<br/>全屏登录门禁 · 知识库与管理台 · 对话工作台"]
    Host["本地智能体引擎<br/>文件读写 · 终端沙箱 · Office · MCP · 子智能体"]
    MCP["本地 MCP 桥接<br/>自动同步登录态 -> 权限隔离 RAG 检索"]
    UI <--> Host
    UI -- "登录态同步" --> MCP
    Host <--> MCP
  end

  subgraph Hub["公司内网服务器（services/enterprise-hub）"]
    API["Enterprise Hub (:8787)<br/>鉴权 · 部门权限 · 审批 · 快照与一键回滚"]
    Embed["双语向量服务 (:8001)<br/>BAAI/bge-m3（1024 维中英双语）"]
    DB[("SQLite / pgvector<br/>部门 · 员工 · 知识库 · 切片与向量 · 审计日志")]
    API <--> DB
    API <--> Embed
  end

  UI -- "Bearer JWT" --> API
  MCP -- "受控 RAG 检索" --> API
```

## 快速开始

### 1. 下载安装 Windows 桌面端

1. 前往 [Releases](https://github.com/Cai-Chang/Agentcode/releases) 下载最新 `Agentcode-v*-win-x64-Setup.exe`。
2. 双击安装（无商业签名版本若遇 Windows SmartScreen 提示，点击 **「更多信息」→「仍要运行」** 即可；覆盖升级不会丢失原有历史会话与本地配置）。
3. 使用公司分配的企业账号登录（如需连接自定义内网服务地址，点登录页右上角 `⚙` 图标修改保存）。
4. 在左下角 **「设置 → 模型」** 中配置内网大模型地址或云端 API Key 即可开始使用。

### 2. 部署内网 Enterprise Hub 与双语向量服务

```sh
# 1. 启动中英双语 Embedding 服务（端口 8001，BAAI/bge-m3）
python3 services/enterprise-hub/embedding-server.py

# 2. 启动 Enterprise Hub 中心服务（端口 8787，需 Node.js >= 22.5）
HUB_PORT=8787 \
HUB_JWT_SECRET="请替换为强随机密钥" \
EMBEDDING_BASE_URL="http://127.0.0.1:8001/v1" \
EMBEDDING_MODEL="BAAI/bge-m3" \
node services/enterprise-hub/server.mjs
```

运行内置安全与审批工作流集成测试：

```sh
node services/enterprise-hub/test.mjs
```

### 3. 从源码构建运行

```sh
git clone https://github.com/Cai-Chang/Agentcode.git
cd Agentcode
pnpm install
pnpm run build
pnpm run dev:desktop
```

## 开源协议

[MIT](LICENSE)

第三方依赖及其许可协议详见 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)。
