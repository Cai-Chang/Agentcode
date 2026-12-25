# Agentcode

English | [中文](README.zh.md)

**Agentcode** is a local-first, plugin-based **Enterprise AI Agent Desktop Workspace** with built-in multi-user authentication, department-scoped bilingual RAG knowledge bases, and full local execution capabilities (code & file editing, terminal sandbox, Office document workflows, MCP connectors, subagent collaboration, and scheduled automation).

## Key Features

- **Enterprise Multi-User Authentication & Access Gate**
  - Full-screen startup enterprise login portal (mounted at the root overlay layer) with a discreet server endpoint selector for any internal deployment.
  - Unified bottom-left enterprise account & settings menu with self-service password change, account switching, and automatic real-time session sync to chat RAG tools.
- **Department-Scoped Bilingual RAG Knowledge Base**
  - Native **Knowledge Base & Enterprise Admin Console** inside the desktop sidebar.
  - **Organization & Permission Matrix**: Department CRUD, employee management with search/filter/pagination and password reset, department-inherited permissions, and searchable per-user allow/deny rules designed for hundreds to thousands of users.
  - **Approval & Governance**: Cross-department time-limited access requests, admin approval/revocation, document upload conflict detection, per-document version upgrades, SHA-256 deduplicated version snapshots, one-click rollback, and full audit logs.
  - **Zero-Dependency Enterprise Hub (`services/enterprise-hub`)**: Single-process Node.js + SQLite hub with multi-format document parsing (`.docx`, `.pptx`, `.xlsx`, `.pdf`, `.md`, `.txt`, `.csv`) and optional **BAAI/bge-m3** (1024-dim) bilingual ZH/EN hybrid vector + lexical search.
- **Full Desktop Agent Harness**
  - Multiple agent presets (Standard, Chat, PTC, Minimal, Cordis) with an adaptive reasoning-effort slider that dynamically matches each model's supported effort levels.
  - Running-tasks grouping, session archiving & permanent deletion, right-side live telemetry (`tok/s`, cache hit rate, context usage), MCP server support, and private/local LLM support (OpenAI / Anthropic / Gemini compatible endpoints).

## Architecture

```mermaid
flowchart TB
  subgraph Client["Desktop Client (Windows x64)"]
    UI["Electron + React UI<br/>Startup Login Gate · Knowledge Base · Admin Console · Chat"]
    Host["Local Agent Runtime<br/>Files · Sandbox Shell · Office · MCP · Subagents"]
    MCP["Local MCP Bridge<br/>Auto-synced session token -> RAG Search"]
    UI <--> Host
    UI -- "Session sync" --> MCP
    Host <--> MCP
  end

  subgraph Hub["Internal Server (services/enterprise-hub)"]
    API["Enterprise Hub (:8787)<br/>Auth · RBAC · Approvals · Snapshots · Rollback"]
    Embed["Bilingual Embedding (:8001)<br/>BAAI/bge-m3 (1024-dim ZH/EN)"]
    DB[("SQLite / pgvector<br/>Departments · Users · KBs · Chunks · Audit Logs")]
    API <--> DB
    API <--> Embed
  end

  UI -- "Bearer JWT" --> API
  MCP -- "Authorized RAG" --> API
```

## Quick Start

### 1. Install Desktop App (Windows x64)

1. Download the latest `Agentcode-v*-win-x64-Setup.exe` from [Releases](https://github.com/Cai-Chang/Agentcode/releases).
2. Run the installer (if Windows SmartScreen prompts for an unsigned build, click **More info → Run anyway**).
3. Sign in with your enterprise account (click the top-right gear icon on the login screen if you need to point to a custom internal Hub URL).
4. Configure your local or cloud model API key under **Settings → Models**.

### 2. Deploy Enterprise Hub & Bilingual Embedding Server

```sh
# 1. Start the bilingual Embedding server (port 8001, BAAI/bge-m3)
python3 services/enterprise-hub/embedding-server.py

# 2. Start Enterprise Hub (port 8787, requires Node.js >= 22.5)
HUB_PORT=8787 \
HUB_JWT_SECRET="replace-with-strong-random-secret" \
EMBEDDING_BASE_URL="http://127.0.0.1:8001/v1" \
EMBEDDING_MODEL="BAAI/bge-m3" \
node services/enterprise-hub/server.mjs
```

Run the built-in security & workflow integration tests:

```sh
node services/enterprise-hub/test.mjs
```

### 3. Build & Run from Source

```sh
git clone https://github.com/Cai-Chang/Agentcode.git
cd Agentcode
pnpm install
pnpm run build
pnpm run dev:desktop
```

## License

[MIT](LICENSE)

Third-party dependencies and their licenses are disclosed in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
