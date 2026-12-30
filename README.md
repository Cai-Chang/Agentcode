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
  subgraph Client["1. Employee Desktop Client (Windows x64 · Isolated Home)"]
    UI["React UI (Cordis Slot Plugins)<br/>• Startup Enterprise Login Portal & Same-PC Multi-Account Isolation<br/>• Knowledge Base Panel (Search · Requests · Approvals · Matrix)<br/>• Role-Aware Enterprise Admin / Account Info Panel + 30d Hourly Token Chart"]
    Shell["Electron Shell (apps/desktop)<br/>• Dual-Channel Auto-Updater (Native Progress Window & Taskbar Bar)<br/>• Read-Only Legacy Session Importer"]
    Host["Desktop Host (apps/desktop-host · @bld/bld-* Plugins)<br/>• Agent Loop · Files · Sandbox Shell · Office · MCP · Subagents<br/>• Built-in Local Gateway Bridge (127.0.0.1:18787 · 30s Auto Model Sync)"]
    LocalDB[("Local Storage<br/>Personal Chat History · Workspace Files · Session Cache")]
    UI <--> Host
    Shell --> Host
    Host --> LocalDB
  end

  subgraph Hub["2. Enterprise Hub Server (services/enterprise-hub · :8787)"]
    API["Enterprise Hub (Zero-Dependency Node.js)<br/>• JWT Auth · Org/RBAC · KB Permissions · Snapshots & Rollback<br/>• Unified LLM Gateway /v1/* (50MB Payload · Server-Only API Keys)<br/>• Dept/User Token & Cost Accounting · Quotas · 30d Hourly Timeseries<br/>• Intranet App Update Hosting /api/app/latest (SHA-256)"]
    Embed["Bilingual Embedding (:8001)<br/>BAAI/bge-m3 (1024-dim ZH/EN)"]
    DB[("SQLite Production DB<br/>Users · Depts · KBs · Chunks · Models · Usage · Quotas · Audits")]
    API <--> DB
    API <--> Embed
  end

  subgraph Compute["3. Inference & Release Layer"]
    LocalLLM["Private Intranet LLM Cluster<br/>vLLM / OpenAI-Compatible Endpoints (512K Context · Thinking Toggle)"]
    CloudLLM["Cloud Model APIs (Optional)<br/>DeepSeek / Kimi / OpenAI / Anthropic (Keys Stored Server-Side Only)"]
    GH["GitHub Actions + Releases<br/>Automated Windows .exe Packaging (Fallback Update Channel)"]
  end

  Host -- "HTTP/HTTPS + Enterprise JWT" --> API
  Shell -. "Intranet Primary" .-> API
  Shell -. "GitHub Fallback" .-> GH
  API --> LocalLLM
  API -. "Proxied with Usage Metering" .-> CloudLLM
```

### Data Storage Boundary

| Location | Stored Data |
|---|---|
| **Company Server (`enterprise-hub.sqlite`)** | Enterprise accounts & password hashes, departments, KB documents & vector chunks, permission matrix & approvals, LLM gateway configs & real API keys, per-dept/user Token & cost logs, audit logs, hosted `.exe` update packages |
| **Employee PC (Local Home Dir)** | Personal chat history, local workspace files, cached enterprise JWT (isolated per account; chat transcripts stay local while only Token usage metadata is recorded via the gateway) |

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
