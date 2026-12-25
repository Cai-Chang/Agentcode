# Beiliande Enterprise Hub (Phase 1 MVP)

零外部依赖的倍联德企业多用户权限管理与部门级 RAG 知识库中心服务（基于 Node.js 内置 `node:http`、`node:sqlite`、`node:crypto`）。

## 1. 快速启动（本地或内网服务器）

```sh
node services/enterprise-hub/server.mjs
```

启动后访问内置 Web 门户与管理台：`http://127.0.0.1:8787/`（或服务器 IP `http://192.168.210.11:8787/`）。

### 预置演示账号（默认密码：`123456`）

| 用户名 | 姓名与部门 | 角色 | 默认可查知识库 |
| :--- | :--- | :--- | :--- |
| `xiaolin` | 小林（销售部） | `member` | 公司公共库、销售部知识库 |
| `wangcai` | 王财（财务部） | `kb_admin` | 公司公共库、财务部知识库（兼财务库审批人） |
| `zhangyan` | 张研（研发部） | `member` | 公司公共库 |
| `admin` | 系统管理员 | `super_admin` | 组织管理、全局审批与审计 |

> 隐藏高敏库（`kb-salary`）对非白名单员工完全隐藏，既不在目录中显示，直接查询也返回与不存在库一致的提示。

## 2. 环境变量配置

| 变量 | 默认值 | 说明 |
| :--- | :--- | :--- |
| `HUB_HOST` | `0.0.0.0` | 监听地址 |
| `HUB_PORT` | `8787` | 监听端口 |
| `HUB_DB_PATH` | `services/enterprise-hub/data/enterprise-hub.sqlite` | SQLite 数据文件路径 |
| `HUB_JWT_SECRET` | 开发默认值 | 生产环境请务必替换为随机强密钥 |
| `EMBEDDING_BASE_URL` | 空（自动降级为内置中文分词 BM25） | 内网 OpenAI 兼容 Embedding 服务地址（如 `http://192.168.210.11:8001/v1`） |
| `EMBEDDING_MODEL` | 空 | Embedding 模型名（如 `BAAI/bge-m3`） |
| `EMBEDDING_API_KEY` | 空 | 可选 Embedding API Key |

## 3. 接入 Beiliande 桌面端（MCP 桥接）

通过 `services/enterprise-hub/mcp-server.mjs` 将以下 5 个企业 RAG 工具暴露给 Beiliande 智能体：
- `kb_login`：登录或切换企业账号
- `kb_whoami`：查看当前登录员工、所属部门与角色
- `list_knowledge_bases`：列出已授权库与可申请的其他部门库
- `search_knowledge`：强制按服务端权限过滤检索，返回带版本与章节的原文依据
- `request_kb_access`：一键向对应知识库管理员申请限时访问权限

## 4. 运行安全与工作流集成测试

```sh
node services/enterprise-hub/test.mjs
```
