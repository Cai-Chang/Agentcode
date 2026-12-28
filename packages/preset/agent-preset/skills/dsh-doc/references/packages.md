# Loadable Harness plugin packages

This file is GENERATED from workspace manifests (`scripts/gen-plugin-packages.ts`) and verified fresh by `pnpm run verify-plugin-packages` (part of `doc-sync`); do not edit it by hand.

Every package below exports a Cordis plugin that a bundle patch can name in a Loader row. `Config` marks packages whose row accepts a `config` mapping; read the mounted schema from `Config.listConfigs` through `cordis_inspect` (filter by `name`, then query the `entry` id) when available, otherwise from the package README. Packages under `experimental` are pre-stable.

## account

| Package | Config | Description |
|---|---|---|
| `@bld/bld-deepseek-account` | yes | Sign in to DeepSeek and manage account credentials and notifications |
| `@bld/bld-deepseek-auth` | no | DeepSeek request authentication (ctx.deepseekAuth): choose between the API key and the account sign-in for one DeepSeek API request and release its headers |
| `@bld/bld-deepseek-chat-import` | yes | Import DeepSeek chat exports as stored Sessions in a chosen Workspace |

## acp

| Package | Config | Description |
|---|---|---|
| `@bld/bld-acp` | yes | Automation-only Agent Client Protocol server for driving DeepSeek Harness agents over JSON-RPC stdio |

## api

| Package | Config | Description |
|---|---|---|
| `@bld/bld-api-gateway` | yes | Typert Remote Host dispatcher and Client API endpoint |
| `@bld/bld-api-job-controller` | yes | Job Remote observation stream and the reference-counted client job-output service |
| `@bld/bld-api-remote-access` | no | Method-level Remote access control for non-owner Peers and the per-Peer access snapshot |
| `@bld/bld-api-remotes` | no | Remote BFF assembly for application-selected Host capabilities |
| `@bld/bld-api-session-controller` | yes | Session Remote commands, cold reads, and live control transport |
| `@bld/bld-api-settings-controller` | yes | Remote owner for the configuration surfaces over the settings-domain seams |
| `@bld/bld-api-terminal-controller` | yes | Session-owned interactive terminals with shell discovery, screen recovery and typed Remote control |
| `@bld/bld-api-workspace-controller` | yes | Workspace Remote commands and reconnect-safe state transport |
| `@bld/bld-api-workspace-files` | yes | Workspace file service and Client resource provider: bounded reads, directory listing, and live metadata over the workspaceFiles Remote namespace, plus verified native desktop opening over desktopFiles |

## attachment

| Package | Config | Description |
|---|---|---|
| `@bld/bld-attachment-local` | yes | Private content-addressed DSH_HOME attachment storage |

## boot

| Package | Config | Description |
|---|---|---|
| `@bld/bld-config-editor` | no | Persist plugin configuration through profile patches and Loader reconciliation |
| `@bld/bld-hmr` | yes | Coordinated module and profile configuration hot reload |
| `@bld/bld-plugin-manager` | yes | Current-profile plugin and bundle management shared by dsh CLI, Web and agent tools |
| `@bld/bld-plugin-market` | yes | Configured plugin market indexes for the Web Discover page and the plugin_market agent tool |
| `@bld/bld-remote-config` | yes | Periodic remote configuration retrieval with persistent validated snapshots |

## browser-use

| Package | Config | Description |
|---|---|---|
| `@bld/bld-browser-use` | no | Exclusive named browser-use provider registration |

## bundle

| Package | Config | Description |
|---|---|---|
| `@bld/bld-acp-app` | no | The dsh ACP profile bundle: automation-only JSON-RPC stdio and process lifecycle over dsh-base |
| `@bld/bld-headless` | yes | The dsh one-shot bundle: a direct core Agent/Session runner over dsh-base with no Host, HTTP, or browser layer |
| `@bld/bld-sdk-app` | yes | The dsh SDK profile bundle: stdio JSON-RPC serving and process lifecycle over dsh-base |
| `@bld/bld-web-app` | yes | The dsh browser-surface bundle: the web patch layer over dsh-base plus the runtime glue plugin (frontend dist serving, bash runtime variables, URL line) |

## client

| Package | Config | Description |
|---|---|---|
| `@bld/bld-client-config` | no | Types of browser-synced plugin configuration |
| `@bld/bld-client-connection` | yes | Authenticated RPC transport and generation lifecycle |
| `@bld/bld-client-file-upload` | no | Agent-scoped browser file upload, streaming intake, and staged receipt service |
| `@bld/bld-client-hmr` | yes | Web client graph and rebuilt-bundle delivery over an authenticated Remote stream |
| `@bld/bld-client-locale` | no | Locale plugin: Host-backed preference, extensible language catalog, browser fallback, and typed built-in dictionaries |
| `@bld/bld-client-modules` | no | Client module system, dual-face: node half composes the __DSH_BOOT__ entry graph (incremental dsh.client scan, bundle route, index tap, webPlugins service); browser half is the lazy-CJS module table the vendored cordis Loader consumes as its internal seam |
| `@bld/bld-client-product-analytics` | yes | Desktop product event collection and authenticated Host reporting |
| `@bld/bld-client-remote-connection` | yes | QR login, private login links, and owner-approved browser pairing |
| `@bld/bld-client-resources` | no | Unified client resource model: protocol-registered providers turn URL addresses into live values, consumed through the useResource global standard hook |
| `@bld/bld-client-script-realm` | no | Direct-reference script environments and Cordis-owned provider registration |
| `@bld/bld-client-script-realm-iframe` | no | Optional iframe ScriptRealm provider |
| `@bld/bld-client-shortcuts` | yes | Application keyboard command registry and physical-key routing |
| `@bld/bld-client-ui-account-notifications` | yes | Display account notifications and refresh localized content |
| `@bld/bld-client-ui-action-cards` | no | Action cards below completed answers: the shared card frame, kind bodies and the layer that hides the answer blocks offering them |
| `@bld/bld-client-ui-agent-preset` | no | Agent-preset surfaces: the default for later sessions, this session's seat, and the composition editor |
| `@bld/bld-client-ui-agent-team` | no | Web shared task board for a subagent tree |
| `@bld/bld-client-ui-approval` | no | Approval composer takeover over the scoped Remote Event waterfall |
| `@bld/bld-client-ui-attachment` | no | Dynamic attachment presentation plugin for conversation input, message-image, and trajectory image slots |
| `@bld/bld-client-ui-brand-official` | no | Official DeepSeek Harness brand artwork and click-triggered home background |
| `@bld/bld-client-ui-chat` | no | Chat Conversation target, node definitions, renderers, and details surface |
| `@bld/bld-client-ui-code-viewer` | no | Read-only CodeMirror code viewer: provider of the `code.viewer` Component Factory with syntax highlighting, search, and copy |
| `@bld/bld-client-ui-commands` | no | Client command surface: global directory cache, '/' source, three command UI kinds, popupSelect registry |
| `@bld/bld-client-ui-connector-account` | no | Connector account surfaces: the Host registry CLI app plugins and MCP connectors register their accounts with, and the Plugins page section, title tag, activation prompt, and notices it serves over one Remote |
| `@bld/bld-client-ui-context-menu` | yes | Typed, plugin-extensible context menus with captured targets and shared Web presentation |
| `@bld/bld-client-ui-conversation` | no | Target-neutral Conversation assembly, shell, composer, queue, and view navigation |
| `@bld/bld-client-ui-creation-recommendations` | no | Body of the personalized page card: location choice, creation progress, Undo and Restore |
| `@bld/bld-client-ui-deliverables` | no | Changed-files card with per-file comparison tabs, delivery cards, and clickable final-response file references for Web |
| `@bld/bld-client-ui-device-info` | no | On-demand browser device information from User-Agent and browser APIs |
| `@bld/bld-client-ui-directory-picker-browse` | no | In-app directory browsing surface: provider of the `directory.browser.web` Component Factory, rendering the host's listing and creation primitives |
| `@bld/bld-client-ui-directory-picker-native` | no | Native directory-picker surface: provider of the `directory.browser.native` Component Factory, a renderless driver of the local Desktop or Host OS chooser |
| `@bld/bld-client-ui-dockkit` | no | Docking layout kit: split-tree engine with invertible operations, and the React components that render and drive it (zero cordis) |
| `@bld/bld-client-ui-entry-customization` | no | Customize plugin entries in the left sidebar, conversation views, and right sidebar, and quickly create new plugins. |
| `@bld/bld-client-ui-file-actions` | no | Original-file saving and image clipboard actions for Web and Desktop |
| `@bld/bld-client-ui-file-drag` | no | Application-owned file drag transfers and localized failure feedback |
| `@bld/bld-client-ui-goal` | no | Session goal surface: GoalBar docked above the composer, read from the goal session projection |
| `@bld/bld-client-ui-input-trigger` | no | Input trigger pipeline: '/' and '@' detection, candidate menu, pick routing to registered sources |
| `@bld/bld-client-ui-jobs` | no | Session panel background-job list with on-demand streaming record panels |
| `@bld/bld-client-ui-layout` | no | Shell plugin: three-column AppFrame with drag handles, ctx.layout viewing-state service (navigation + panels) |
| `@bld/bld-client-ui-message-feedback` | no | The Web feedback surface: per-message Like/Dislike in the assistant-message action strip and the feedback dialog behind both ratings and /feedback, backed by the messageFeedback and sessionFeedback Host Remotes |
| `@bld/bld-client-ui-model-selection` | no | Model selection over the shared model catalog, Session projection, and session.selectModel |
| `@bld/bld-client-ui-open-in-app` | no | Session application submenus and native opening controls for directories and previewed files |
| `@bld/bld-client-ui-permission-presets` | no | Permission surfaces: a new-session default in General settings and a current-session /permission popup over the permissions projection |
| `@bld/bld-client-ui-plan` | no | Plan mode controls, persistent transcript plan cards, and sidebar Markdown previews |
| `@bld/bld-client-ui-plugin-manager` | yes | Plugin management for the dsh web client: the sidebar Plugins panel installs, enables, disables, retries, and composes installed plugin packages |
| `@bld/bld-client-ui-plugin-market` | no | Discover tab of the dsh web Plugins page: browse configured plugin market indexes and install their bundles |
| `@bld/bld-client-ui-plugin-recommendations` | no | Official plugin card body with catalog text and enabling |
| `@bld/bld-client-ui-primitives` | no | Pure React atoms for the dsh web UI: controls, icons, markdown, and JSON inspectors (zero cordis) |
| `@bld/bld-client-ui-react` | no | React, React DOM, and TanStack Virtual, provided to the browser module table by one replaceable row |
| `@bld/bld-client-ui-reference` | no | Unified Web @file and @session reference source |
| `@bld/bld-client-ui-renderer` | no | Browser UI renderer: React slot bindings, ctx.uiRenderer, and the assembled application root |
| `@bld/bld-client-ui-responsive` | no | Window media-query answers and mobile-device detection for every Web Client Slot component |
| `@bld/bld-client-ui-schedule` | no | Host task management page and Session reminder catalog |
| `@bld/bld-client-ui-secret-mask` | no | Web display masking for recognized credentials in sent user text |
| `@bld/bld-client-ui-session` | no | Session Controller adapter for React and session-scoped slots |
| `@bld/bld-client-ui-session-panel` | no | Floating Session panel opened from the Session header, composed of sections that plugins register |
| `@bld/bld-client-ui-session-status` | no | Client Session status table over Host reading records: running state, the effective pending interaction, and read or unread reminders shared by clients of one Host |
| `@bld/bld-client-ui-settings` | no | Settings domain base plugin: shared configuration forms and the canonical settings slot-type contract |
| `@bld/bld-client-ui-settings-account` | yes | Manage DeepSeek login and open Platform billing pages |
| `@bld/bld-client-ui-settings-agent-loop` | no | Settings page of the agent loop on the dsh web client's Plugins page: the parallel tool-call cap of the agent-loop namespace |
| `@bld/bld-client-ui-settings-general` | no | Settings ownerless-copy and product onboarding plugin: the General section, shell trigger/header chrome content, settings dictionaries, and the versioned welcome notice |
| `@bld/bld-client-ui-settings-models` | yes | Models settings and shared product-onboarding dialogs over existing settings and credential joins |
| `@bld/bld-client-ui-settings-session-log` | no | General settings control for Session-log upload with DeepSeek API requests |
| `@bld/bld-client-ui-settings-shell` | no | Settings page of the shell executor on the dsh web client's Plugins page: the command timeout and the per-stream output cap of the shell namespace |
| `@bld/bld-client-ui-settings-subagent` | no | Settings page of Subagent delegation on the dsh web client's Plugins page: recursion depth, parallel capacity, the default Subagent model, and the models agents may choose for subagents |
| `@bld/bld-client-ui-settings-web-search` | no | Settings page for web search and fetch on the dsh web client's Plugins page: the Search and Fetch provider menus, the DeepSeek Search API result count, DeepSeek Search and Fetch API billing, and legacy Messages search settings |
| `@bld/bld-client-ui-shortcuts` | no | Keyboard shortcut reference, recording, and local preference editing |
| `@bld/bld-client-ui-sidebar` | no | Sidebar plugin: session multi-level tree, search, grouping, state dots |
| `@bld/bld-client-ui-sidebar-browser` | no | Sandboxed Web browser tabs for the right Sidebar |
| `@bld/bld-client-ui-sidebar-documentpreview` | yes | Extensible Sidebar previews for Office documents, spreadsheets, Markdown, code, images, PDF, HTML, and plain text |
| `@bld/bld-client-ui-sidebar-files` | no | The workspace files page and one workspace directory tree per pane beside docked and floating file previews, listed lazily over the workspaceFiles Remote namespace |
| `@bld/bld-client-ui-sidebar-right` | no | Right Sidebar: the docking surface's session-bound state, its panel and header expand control, and the navigation service over it |
| `@bld/bld-client-ui-sidebar-terminal` | no | Interactive shell tabs for the right Sidebar |
| `@bld/bld-client-ui-skill` | no | Web skill references and the dedicated skill tool row |
| `@bld/bld-client-ui-slots` | no | Slot registry pure core: typed ordinary Slots and reusable Component Factories, derived props, Store seats, and renderer installation |
| `@bld/bld-client-ui-subagent` | no | Subagent conversation catalog, continuation routing UI, and '@' reference source |
| `@bld/bld-client-ui-theme` | yes | Theme plugin: Host bootstrap for the pre-plugin palette; ThemeRuntime for light/dark/system state and icon replacements; --dsw-* token styles and Appearance settings row |
| `@bld/bld-client-ui-tool` | no | Client Tool call-tree renderer and keyed per-tool presentation slot |
| `@bld/bld-client-ui-trajectory` | yes | Trajectory event ledger and timing overview with live tool-result inspection |
| `@bld/bld-client-ui-user-questions` | no | Web ask_user_question composer takeover and plan-review presentation UI |
| `@bld/bld-client-ui-workspace` | no | Workspace picker plugin: one WorkspacePicker registered into the sidebar and empty-state workspace slots |

## compaction

| Package | Config | Description |
|---|---|---|
| `@bld/bld-command-compact` | no | Human-facing slash command for explicit session compaction |
| `@bld/bld-compaction-basic` | yes | Token-meter-driven compaction policy and LLM summarization backend for the DeepSeek Harness |
| `@bld/bld-compaction-image-offload` | no | Durable image offload for image-capable routes: replace over-budget request images with placeholders and retry |
| `@bld/bld-compaction-tool-result-pruner` | yes | Replay-safe model-free head/middle/tail pruning for tool-result surface nodes |

## computer-use

| Package | Config | Description |
|---|---|---|
| `@bld/bld-app-cast` | yes | Agent application casting through Desktop shared textures |
| `@bld/bld-computer-use` | no | Exclusive named computer-use provider registration |
| `@bld/bld-cua` | yes | Shared Computer Use application objects, authorization, and logged tool execution |
| `@bld/bld-cua-animations` | yes | Border and pointer animations on the windows that Computer Use operates |
| `@bld/bld-cua-macos` | yes | macOS native provider for shared Computer Use application and window objects |
| `@bld/bld-cua-mcp` | yes | Computer Use as an MCP stdio server: a dsh profile bundle that exposes cua_run_code to external agent harnesses |
| `@bld/bld-cua-windows` | yes | Windows C# computer use through shared application and window objects |

## connector

| Package | Config | Description |
|---|---|---|
| `@bld/bld-cli-account` | yes | Host Service of CLI app plugins: each plugin registers its third-party CLI and account, and the Service gives the model the CLI's absolute path, runs one account operation at a time, and shows the account on the Plugins page |
| `@bld/bld-dingtalk` | yes | DingTalk plugin: the official dws CLI with its skills, and sign-in from the Plugins page |
| `@bld/bld-feishu` | yes | Feishu plugin: the official lark-cli with its embedded skills, and account connection from the Plugins page |
| `@bld/bld-linear` | yes | Linear plugin: Linear's hosted MCP server, authorized through the shared MCP manager |
| `@bld/bld-notion` | yes | Notion plugin: Notion's hosted MCP server, authorized through the shared MCP manager |
| `@bld/bld-tencent-docs` | yes | Tencent Docs plugin: Tencent Docs' hosted MCP server, authorized through the shared MCP manager |
| `@bld/bld-tencent-meeting` | yes | Tencent Meeting plugin: the official tmeet with its skill, and account connection from the Plugins page |
| `@bld/bld-upstream-skills` | yes | Host Service of CLI app plugins: each plugin registers its entry skill and a pinned directory of the vendor's GitHub repository, and the Service downloads that directory into the DSH cache and lists the entry skill over it |
| `@bld/bld-wecom` | yes | WeCom plugin: the official wecom-cli with its skills, and authorization from the Plugins page |

## context

| Package | Config | Description |
|---|---|---|
| `@bld/bld-agent-instructions` | yes | Workspace context loader for AGENTS.md/CLAUDE.md instruction files |
| `@bld/bld-file-reference-local` | yes | ctx.fileReferences provider with bounded fuzzy indexes over the local filesystem or the selected execution host |
| `@bld/bld-harness-dev-context` | no | Model context naming the DeepSeek Harness checkout and Web GUI URL without letting either change the system prompt |
| `@bld/bld-latest-reminder` | yes | Durable per-turn user metadata in the DeepSeek chat application's reminder format |
| `@bld/bld-progress-updates` | no | Prompt the agent to report progress at natural checkpoints. |
| `@bld/bld-session-reference` | yes | Cross-session snapshot references and durable untrusted model context (ctx.sessionReferenceResolver) |
| `@bld/bld-time-context` | yes | Durable per-step context with the current time and elapsed time |
| `@bld/bld-tmux-context` | yes | Opt-in durable per-step context with this agent's tmux pane and window location |
| `@bld/bld-working-directory-context` | yes | Session working directory validation and runtime context |

## core

| Package | Config | Description |
|---|---|---|
| `@bld/bld-agent` | no | Agent interface, registry, initiator scope, and event vocabulary for the DeepSeek Harness |
| `@bld/bld-agent-default-model` | yes | Default model selection shared by Agent entry points |
| `@bld/bld-agent-loop` | yes | The concrete agent loop plugin for the DeepSeek Harness |
| `@bld/bld-session-store` | no | Event-sourced session store for the DeepSeek Harness: the plugin that provides ctx.sessions |
| `@bld/bld-system-prompt` | yes | System prompt assembly registry for the DeepSeek Harness |
| `@bld/bld-tool-registry-native` | yes | Native tool registry plugin |
| `@bld/bld-tool-registry-ptc` | yes | PTC program execution, tool bindings, and generated SDK prompts |
| `@bld/bld-tools` | no | Tool registry and execution pipeline for the DeepSeek Harness |

## credentials

| Package | Config | Description |
|---|---|---|
| `@bld/bld-authorization` | no | Authorization seam (ctx.authorization): plugin-owned flows that obtain a credential through a conversation with the human |
| `@bld/bld-credentials-local` | yes | File-backed credentials provider ($DSH_HOME/.env under the live process environment) for the DeepSeek Harness |

## deliverables

| Package | Config | Description |
|---|---|---|
| `@bld/bld-deliverable-file-references` | no | Shared model guidance for file links and deliverables across DeepSeek Harness hosts |
| `@bld/bld-tool-present` | yes | Explicit workspace file delivery declarations for the DeepSeek Harness |
| `@bld/bld-workspace-changes` | yes | Per-turn workspace file changes recorded from git working-tree snapshots and whole-file captures, with per-file comparisons, for the DeepSeek Harness |

## document

| Package | Config | Description |
|---|---|---|
| `@bld/bld-office-kit` | yes | Shared Office rendering, conversion, and recalculation with bounded queues and caching |
| `@bld/bld-tool-document` | yes | Model-facing Office tools for rendering, converting, and recalculating documents |

## experimental

| Package | Config | Description |
|---|---|---|
| `@bld/bld-client-ui-connectors` | no | Plugins page tab that lists, installs, and opens the official connectors and manages custom MCP servers |
| `@bld/bld-client-ui-exec-host` | yes | Workspaces of folders on registered execution hosts, whose Sessions run their tool calls there |
| `@bld/bld-client-ui-im-connector` | no | IM bots page in the sidebar: add Feishu/Lark or QQ bots by QR code or credentials in a dialog, edit access and dispatch, check readiness |
| `@bld/bld-client-ui-office-frame-forwarding` | yes | Experimental Desktop Office native read-only preview |
| `@bld/bld-client-ui-read-aloud` | no | Read assistant replies aloud from the message action row |
| `@bld/bld-client-ui-sidechat` | no | Branch the conversation at its current point into a side conversation that opens in the right Sidebar |
| `@bld/bld-client-ui-slot-inspector` | no | Experimental Slot and Factory tree inspector tab in the Developer tools bottom panel |
| `@bld/bld-client-ui-worktree` | no | New Session option that starts a Session in a Git worktree, with its creation card and the worktree row settings |
| `@bld/bld-exec-host` | yes | Runs tool-owned functions in provider-managed execution processes, with calls back to host handlers |
| `@bld/bld-exec-host-local` | yes | Local execution host provider using a managed Node process |
| `@bld/bld-exec-host-policy` | yes | Limits the tool calls of a Session to the execution hosts added for it and lets the model switch among them |
| `@bld/bld-exec-host-ssh` | yes | OpenSSH transport for the execution host, with strict host-key checking |
| `@bld/bld-exec-host-ssh-config` | yes | Execution hosts contributed from OpenSSH configuration aliases |
| `@bld/bld-experimental-api-speech-to-text` | yes | Authenticated experimental speech transcription for browser clients |
| `@bld/bld-experimental-auto-review` | no | Per-tool LLM authorization review for the DeepSeek Harness Auto permission preset |
| `@bld/bld-experimental-browser-use-chrome-devtools-mcp` | yes | Experimental per-Session Chromium browser tools through chrome-devtools-mcp |
| `@bld/bld-experimental-browser-use-playwright-mcp` | yes | Experimental per-Session Chromium browser tools through @playwright/mcp |
| `@bld/bld-experimental-browser-use-stagehand-native` | yes | Experimental Stagehand browser tools with separately configured native models |
| `@bld/bld-experimental-claude-code-mods` | yes | Experimental bridge: load Claude Code mods (hooks modules) and run their hook chains on DeepSeek Harness extension points |
| `@bld/bld-experimental-client-ui-claude-code-mods` | no | Web band above the prompt for Claude Code mods: draws each session's mod tree and sends button presses back to the bridge |
| `@bld/bld-experimental-client-ui-cot-translation` | yes | Optional machine translation of expanded reasoning, preserving original Session text |
| `@bld/bld-experimental-client-ui-forge` | yes | Session panel entries for a Session's change requests and local changes, the review page, and their Host Remote |
| `@bld/bld-experimental-client-ui-stats` | no | Per-turn and per-step context, timing, cache, and tool-cost table contributed as an experimental conversation View |
| `@bld/bld-experimental-client-ui-voice-input` | no | Record speech and insert editable text into the conversation draft |
| `@bld/bld-experimental-computer-use-cua-driver-mcp` | yes | Experimental computer use through an installed Cua Driver MCP executable |
| `@bld/bld-experimental-computer-use-cua-driver-native` | no | Experimental computer-use provider embedding the Cua Driver native npm SDK |
| `@bld/bld-experimental-forge` | yes | Provider-neutral change request registry with shared status polling |
| `@bld/bld-experimental-forge-github` | yes | GitHub provider for the experimental forge registry, read through the GitHub CLI on the host |
| `@bld/bld-experimental-forge-session` | yes | Binds change requests to the Session that created, pushed, or tracked them |
| `@bld/bld-experimental-inspector` | yes | Experimental cross-realm CDP hub for Host debugging and Client Runtime inspection |
| `@bld/bld-experimental-session-inspector` | no | Experimental virtualized Session log and live Chat group/node inspectors |
| `@bld/bld-experimental-speech-to-text` | yes | Experimental speech recognition with independently selectable providers |
| `@bld/bld-experimental-speech-to-text-sensevoice` | yes | Local SenseVoice ONNX transcription with a managed sherpa-onnx process |
| `@bld/bld-experimental-subagent-oar` | yes | Experimental one-shot subagents through OAR runtimes |
| `@bld/bld-experimental-tool-subagent-oar` | yes | Delegate standalone tasks to configured external subagent providers |
| `@bld/bld-experimental-tool-worktree` | no | Model tool that creates and enters a new Git worktree |
| `@bld/bld-experimental-translator` | yes | Machine translation with reusable Session results |
| `@bld/bld-experimental-worktree` | yes | Creates Git worktrees for Sessions, starts a new Session in a requested worktree, and restores a removed one |
| `@bld/bld-forge-gitlab` | yes | GitLab provider for the experimental forge registry, read and written through the GitLab CLI on the host |
| `@bld/bld-hooks-claude-code` | yes | Bridge plugin: run a Claude Code hooks.json / settings hook config on the DeepSeek Harness interception seams |
| `@bld/bld-hooks-codex` | yes | Bridge plugin: run a Codex hooks.json hook config on the DeepSeek Harness interception seams |
| `@bld/bld-im` | yes | Platform-neutral IM host: intake, message store, im/message waterfall, hosted sessions, send funnel and output renderers |
| `@bld/bld-im-connector` | no | IM bots created at run time: platform registration, bot records and secrets, adapter lifecycle and admission rules |
| `@bld/bld-im-connector-lark` | no | Feishu / Lark bots for the IM connector: the lark platform, QR-code app registration and readiness checks |
| `@bld/bld-im-connector-qq` | no | QQ official bots for the IM connector: the qq platform, QR-code bot binding and credential checks |
| `@bld/bld-im-session-commands` | yes | Slash-command handling at the head of the dsh-im message waterfall |
| `@bld/bld-im-telegram-store` | no | Durable session storage of the Telegram IM adapter: authorization keys as credential records, update cursors and caches in a storage domain |
| `@bld/bld-llm-mock` | yes | Keyless mock model route that answers every call with fixed text |
| `@bld/bld-read-aloud` | yes | Experimental paced read-aloud of assistant replies for browser clients |
| `@bld/bld-sandbox-policy-git` | no | Grants a Session that works in a linked Git worktree write access to its repository's Git directory |
| `@bld/bld-session-auto-resume` | yes | Resume the Sessions a Host restart interrupted, asking first when the previous Host process stopped soon after starting |
| `@bld/bld-session-title-all-prompts-llm` | yes | All-user-messages LLM provider plugin for DeepSeek Harness session titles |
| `@bld/bld-skill-badge` | no | Bundled dsh badge skill provider for DeepSeek Harness |
| `@bld/bld-speech-to-text-deepseek` | yes | DeepSeek speech recognition through the /v1/tools/asr API, authenticated by the DeepSeek account or API key |
| `@bld/bld-terminal-panel` | yes | Persistent Agent terminals shown in the Web sidebar, plus read-only access to the user's terminals |
| `@bld/bld-text-to-speech` | yes | Experimental speech synthesis with independently registered providers |
| `@bld/bld-text-to-speech-deepseek` | yes | DeepSeek speech synthesis through the /v1/tools/tts API, authenticated by the DeepSeek account or API key |
| `@bld/bld-timeline` | yes | Replace Todo in long-running sessions with task trees, a live progress bar, and timed reports |
| `@bld/bld-tool-session-query` | yes | Workspace-authorized model-facing session history search, trace, and event read tools |
| `@bld/bld-tool-terminal` | yes | Six model-facing persistent PTY tools with owner isolation and generic background-job integration |
| `@bld/bld-webhook` | no | Fire-and-forget webhook rule runtime that creates Workspace-backed DeepSeek Harness Sessions |
| `@bld/bld-webhook-github` | yes | Signed GitHub HTTP webhook adapter for the DeepSeek Harness webhook runtime |

## extensions

| Package | Config | Description |
|---|---|---|
| `@bld/bld-client-ui-cordis` | no | Cordis dynamic-plugin definition card: the keyed cordis_define tool row with its run/stop switch |
| `@bld/bld-cordis-client-runner` | no | Browser half of dynamic dual-half plugin packages: event subscription, closure evaluation, guard facade, and loader entries |
| `@bld/bld-cordis-host-runner` | yes | Dynamic package definition registry, host-half sandbox lifecycle, and invoke handler table for model-mounted dual-half packages |
| `@bld/bld-creation-recommendations` | no | Create persistent removable interface plugins from explicit conversation needs |
| `@bld/bld-plugin-recommendations` | no | Official plugin suggestions with explicit user activation and persistent conversation decisions |
| `@bld/bld-tool-cordis` | no | Read-only runtime API inspection for Harness plugin development |

## feedback

| Package | Config | Description |
|---|---|---|
| `@bld/bld-command-feedback` | no | Log-only session feedback: the record event, the sessionFeedback Host Remote, and the human-facing slash command |
| `@bld/bld-message-feedback` | yes | Canonical Session-log ratings and notes for finalized assistant messages |

## fs

| Package | Config | Description |
|---|---|---|
| `@bld/bld-fs-local` | yes | Local-filesystem implementation of the DeepSeek Harness filesystem seam (ctx.fs) |
| `@bld/bld-fs-observation-policy` | no | File-context policy plugin for the DeepSeek Harness — observed-state, read-before-edit, and version-guarded write/edit added over the ctx.fs provider seam through the fs/* event gate (no service API) |
| `@bld/bld-fs-sandbox` | yes | Sandbox-enforcing implementation of the DeepSeek Harness filesystem seam: fences write/edit by the per-call sandbox mode (read-only denies mutation, workspace-write contains it to the workspace + temp roots) while reads pass through |
| `@bld/bld-tool-fs` | yes | Model-facing filesystem tools (read, write, edit) over the DeepSeek Harness filesystem seam (ctx.fs) |
| `@bld/bld-tool-fs-search` | yes | Model-facing filesystem discovery tools (glob, grep) backed by the packaged ripgrep binary (@vscode/ripgrep) |
| `@bld/bld-tool-str-replace-editor` | yes | Model-facing view, create, literal replace, and line insert tool over the Harness filesystem service |

## goal

| Package | Config | Description |
|---|---|---|
| `@bld/bld-command-goal` | no | Human-facing slash command for persisted same-session goals |
| `@bld/bld-goal` | yes | Event-sourced same-session goal state and lifecycle service for the DeepSeek Harness |
| `@bld/bld-goal-round-driver` | no | Race-fenced same-session goal-round driver |
| `@bld/bld-tool-goal` | yes | Model-facing same-session goal tools with execution-time authority checks |

## guard

| Package | Config | Description |
|---|---|---|
| `@bld/bld-repeat-tool-reminder` | yes | Repeat-tool-call guard plugin: advisory reminders when an agent loops on identical tool calls |
| `@bld/bld-tool-call-timeout-policy` | no | Tool-call timeout policy: a tools/execute wrapper that arms a per-tool deadline on exec.signal and returns TOOL_TIMEOUT when it wins |

## host

| Package | Config | Description |
|---|---|---|
| `@bld/bld-device-hub` | yes | Host device identities, authenticated presence, and the device directory |
| `@bld/bld-host-authentication-desktop` | yes | Desktop private-channel authentication provider |
| `@bld/bld-host-authentication-token` | yes | Default token authentication provider and HTTP cookie exchange |
| `@bld/bld-host-directory-picker-auto` | no | Adaptive directory picker: resolves the host situation at boot, mounts the native or browse backend, and advertises that choice to its browser half, which fills ui-workspace's directory flows with the matching surface Factory |
| `@bld/bld-host-directory-picker-browse` | yes | In-app browsing backend of the directory-picker seam (listing/creation primitives over the host filesystem) |
| `@bld/bld-host-directory-picker-native` | no | Native-OS-chooser backend of the directory-picker seam for the DeepSeek Harness web GUI host |
| `@bld/bld-host-frontend-static` | yes | SPA dist server for the Web shell: owns the webserver fallback seat, serving explicit index entries and static assets with traversal rejection and 404 misses |
| `@bld/bld-host-open-in-app` | yes | Host half of open-in-app: resolved application catalog, icons, and the launch endpoint as three webServer routes |
| `@bld/bld-host-plugin-inventory` | no | Read-only Remote projection of current Cordis Loader plugin state |
| `@bld/bld-host-product-telemetry-otel` | yes | Explicit product usage events exported through OpenTelemetry HTTP logs |
| `@bld/bld-host-webserver` | yes | Web route-registration plugin: HTTP and upgrade routes, per-Peer index transform taps, and static dist fallback |

## interaction

| Package | Config | Description |
|---|---|---|
| `@bld/bld-action-cards` | yes | Optional action cards below answers: card state, user actions and status notices |
| `@bld/bld-commands` | no | Plugin-owned human command registry for DeepSeek Harness UIs |
| `@bld/bld-permission-presets` | yes | User-facing permission presets (ctx.permissionPresets) for the DeepSeek Harness: one product-level Permissions select bundling the sandbox-mode and approval-policy knobs, written through to their own session events |
| `@bld/bld-tool-ask-user` | yes | Model-facing ask_user_question tool over the ctx.userQuestions seam |
| `@bld/bld-user-approval` | yes | User-approval seam (ctx.approval) for the DeepSeek Harness: one-shot permission decisions dispatched to composed answerers over the approval/request waterfall, fail-closed by default |
| `@bld/bld-user-questions` | no | Abstract user-questions seam (ctx.userQuestions) for asking the human during agent runs |

## jobs

| Package | Config | Description |
|---|---|---|
| `@bld/bld-jobs-local` | yes | Process-local implementation of the DeepSeek Harness background job registry seam |
| `@bld/bld-tool-jobs` | yes | Model-facing background job control tools (job_output, job_list, job_kill) over the ctx.jobs registry |

## llm

| Package | Config | Description |
|---|---|---|
| `@bld/bld-auxiliary-model` | yes | Select a model and reasoning effort for each auxiliary task |
| `@bld/bld-deepseek-llm-api-extensions` | no | Additive request-field registry for the official DeepSeek LLM API adapter |
| `@bld/bld-llm` | no | Provider-neutral LLM service interface for the DeepSeek Harness |
| `@bld/bld-llm-deepseek-account` | yes | DeepSeek account provider authentication and discovery |
| `@bld/bld-llm-deepseek-api-key` | yes | DeepSeek api-key provider authentication and discovery |
| `@bld/bld-llm-pi-ai` | yes | pi-ai-backed DeepSeek adapter for the DeepSeek Harness LLM seam (design-verification twin of dsh-llm-deepseek) |
| `@bld/bld-llm-retry` | yes | Provider-routed LLM request retry policy for the DeepSeek Harness |
| `@bld/bld-plugin-package-inventory-deepseek` | yes | Active Loader-backed plugin package inventory for official DeepSeek LLM API requests |
| `@bld/bld-token-meter` | yes | Replay-aware token measurement service (ctx.tokenMeter) for the DeepSeek Harness |

## lsp

| Package | Config | Description |
|---|---|---|
| `@bld/bld-lsp` | no | Abstract LSP capability seam (ctx.lsp) for the DeepSeek Harness — language-server provider registry keyed by branded id and extension mapping, order-independent per-query selection, normalized definition/references/implementation/hover requests and results, and the LspError taxonomy |
| `@bld/bld-lsp-stdio` | yes | Generic stdio language-server provider for the DeepSeek Harness LSP capability seam (ctx.lsp) — spawns configured servers, translates JSON-RPC, and serves transient-open goToDefinition/findReferences/goToImplementation/hover queries in the host filesystem namespace |
| `@bld/bld-tool-lsp` | yes | Model-facing lsp tool over the DeepSeek Harness LSP capability seam (ctx.lsp) — one read-only tool with goToDefinition/findReferences/goToImplementation/hover operations, one-based UTF-16 cursor coordinates, bounded location rendering, and hover normalization |

## mcp

| Package | Config | Description |
|---|---|---|
| `@bld/bld-mcp-account` | no | MCP connector accounts on the Plugins page: each connector's OAuth server in the connector account registry, authorized through the MCP manager |
| `@bld/bld-mcp-client` | yes | MCP client bridge: connects to MCP servers and registers their tools on ctx.tools |
| `@bld/bld-mcp-manager` | yes | MCP server manager: a settings-driven fleet of mcp-client instances with runtime status, restart, and probe |
| `@bld/bld-mcp-resources` | no | Scoped MCP resource discovery and reading through shared model tools |

## plan

| Package | Config | Description |
|---|---|---|
| `@bld/bld-plan-mode` | yes | Logged per-agent plan mode with deployment guidance, a direct slash command, and a user-reviewed exit |

## preset

| Package | Config | Description |
|---|---|---|
| `@bld/bld-agent-preset` | yes | Declare an Agent capability composition in Cordis YAML |
| `@bld/bld-agent-preset-registry` | yes | Declarative Agent preset registry and profile-backed editing |
| `@bld/bld-persona` | yes | Composition-authored deployment persona section for the DeepSeek Harness |

## ptc-runtime

| Package | Config | Description |
|---|---|---|
| `@bld/bld-ptc-runtime-node` | yes | Node PTC execution with async function, REPL, scoped REPL and VM Script evaluators and optional retained state |

## sandbox

| Package | Config | Description |
|---|---|---|
| `@bld/bld-sandbox-local` | yes | Local process-sandbox backends for the DeepSeek Harness sandbox seam: bwrap, the npm-distributed landlock-run launcher, macOS Seatbelt, or the Windows ACL restricted-token runner — functionally probed, fail-closed |
| `@bld/bld-sandbox-policy` | yes | Per-call sandbox policy resolver and current model context: deployment fallbacks plus each session's mode and workspace root, shared by every enforcing capability family |

## schedule

| Package | Config | Description |
|---|---|---|
| `@bld/bld-schedule` | yes | Host-wide durable reminders with shared management and delivery to existing or new Sessions |
| `@bld/bld-tool-schedule` | no | Model-facing scheduled task tools (schedule_create, schedule_list, schedule_view, schedule_edit) over the Host ctx.schedule service |

## sdk

| Package | Config | Description |
|---|---|---|
| `@bld/bld-sdk-jsonrpc-server` | yes | Stdio JSON-RPC server plugin for out-of-process DeepSeek Harness SDK clients |

## session

| Package | Config | Description |
|---|---|---|
| `@bld/bld-message-quotes` | no | Selected-text quotation and Markdown blockquote presentation |
| `@bld/bld-session-checkpoint-policy` | no | Semantic session durability checkpoints before model requests and tool side effects |
| `@bld/bld-session-data-persisted` | no | Persisted SessionData service (ctx.sessionData): in-memory Session logs stored through the mounted session persistence backend |
| `@bld/bld-session-environment` | no | Records the saved environment a Session follows, keeps the Session's other directories in step with it, grants workspace-write under them, and lists them in the model context |
| `@bld/bld-session-log-deepseek` | yes | Incremental lossless session-log request extension for the official DeepSeek LLM API |
| `@bld/bld-session-persistence-jsonl` | yes | JSONL durable session persistence backend for the DeepSeek Harness |
| `@bld/bld-session-persistence-sqlite` | yes | SQLite Session event storage backend for the DeepSeek Harness |
| `@bld/bld-session-projection` | no | Session-projection seam: the merge-extensible projection type table, the provider contract, and the ctx.sessionProjections registry serving whole current values of log-derived per-session state |
| `@bld/bld-session-projection-cache` | yes | Persisted projection cache (ctx.sessionProjectionCache): durable per-session checkpoint records on the session_projcache storage domain (per-record layout), throttled write-behind, and the cached listing read |
| `@bld/bld-session-stats` | no | Whole-log conversation counts and wall times projection (sessionStats) for the DeepSeek Harness |
| `@bld/bld-session-telemetry-otel` | yes | Feedback-authorized Session logs over byte-bounded OpenTelemetry HTTP requests |
| `@bld/bld-session-title` | yes | Log-backed session title service and provider registry for the DeepSeek Harness |
| `@bld/bld-session-title-first-prompt-llm` | yes | First-message LLM provider plugin for DeepSeek Harness session titles |
| `@bld/bld-session-turn-outline` | no | Whole-log turn outline projection (turnOutline) for the DeepSeek Harness |
| `@bld/bld-tool-session-control` | no | Send model-authored messages to ordinary Web Sessions with acceptance receipts |
| `@bld/bld-working-directory` | yes | Session working directories with durable changes and change notices |

## session-query

| Package | Config | Description |
|---|---|---|
| `@bld/bld-session-log-export` | yes | Web Session-log ZIP export and Session Markdown copy |
| `@bld/bld-session-query-sqlite` | yes | Concrete ctx.sessionQuery backend with SQLite FTS5 search |
| `@bld/bld-tool-session-list` | no | Read-only paginated Workspace and Session metadata tools |

## settings

| Package | Config | Description |
|---|---|---|
| `@bld/bld-settings` | no | Abstract user-settings seam (ctx.settings) for the DeepSeek Harness |

## shared-texture

| Package | Config | Description |
|---|---|---|
| `@bld/bld-frame-forwarding` | yes | Native frame forwarding: transferable channels whose producer processes present frames through Desktop shared textures |
| `@bld/bld-shared-texture` | no | Host and Client shared-texture Cordis services (ctx.sharedTexture) and renderer bridge types |

## shell

| Package | Config | Description |
|---|---|---|
| `@bld/bld-bash-local` | yes | Local-subprocess implementation of the DeepSeek Harness bash executor seam |
| `@bld/bld-bash-sandbox` | yes | Sandbox-consuming implementation of the DeepSeek Harness bash executor seam (confines every command via ctx.sandbox, reports denial/enforcement result facts) |
| `@bld/bld-pwsh-local` | yes | Local PowerShell implementation of the DeepSeek Harness bash executor seam |
| `@bld/bld-pwsh-sandbox` | yes | Sandbox-consuming implementation of the DeepSeek Harness PowerShell executor seam (confines every command via ctx.sandbox, reports denial/enforcement result facts) |
| `@bld/bld-shell-env` | yes | Tool-independent managed DSH_* shell environment registry |
| `@bld/bld-tool-bash` | yes | Model-facing bash tool with optional generic background-job and sandbox-escalation support |
| `@bld/bld-tool-bash-persistent` | yes | Model-facing owner-scoped persistent Bash tool backed by the Harness PTY service |
| `@bld/bld-tool-pwsh` | yes | Model-facing pwsh tool over the bash executor seam |
| `@bld/bld-tool-pwsh-persistent` | yes | Model-facing owner-scoped persistent PowerShell tool backed by the Harness PTY service |

## skill

| Package | Config | Description |
|---|---|---|
| `@bld/bld-skill` | yes | Agent skill provider registry for the DeepSeek Harness |
| `@bld/bld-skill-filesystem` | yes | Local filesystem skill provider for the DeepSeek Harness |
| `@bld/bld-skill-office` | yes | Bundled Word, PowerPoint, and Excel workflows and Office operation guidance |
| `@bld/bld-tool-skill` | yes | Model-facing skill loading tool for the DeepSeek Harness |
| `@bld/bld-tool-workspace-dependencies` | yes | The load_workspace_dependencies tool: absolute paths into a bundled Python, Node.js, and pnpm payload |

## spill

| Package | Config | Description |
|---|---|---|
| `@bld/bld-spill-local` | yes | Local-filesystem implementation of the DeepSeek Harness spill storage seam (private session-scoped files) |
| `@bld/bld-spill-policy` | yes | Token-budgeted tool-result retention with recoverable text and image paths |

## ssh

| Package | Config | Description |
|---|---|---|
| `@bld/bld-fs-ssh` | no | Filesystem provider over the shared POSIX SSH helper |
| `@bld/bld-sandbox-ssh` | no | Remote POSIX sandbox argv provider over the shared SSH helper |
| `@bld/bld-ssh` | yes | Shared OpenSSH connection and versioned POSIX remote helper |
| `@bld/bld-subprocess-ssh` | no | Subprocess and terminal provider over the shared POSIX SSH helper |

## storage

| Package | Config | Description |
|---|---|---|
| `@bld/bld-storage` | no | Storage hub (ctx.storage): named backend registry plus mounted data-form facilities for the DeepSeek Harness |
| `@bld/bld-storage-domain` | yes | Domain data form (ctx.storage.domain): schema-validated, event-emitting KV domains over storage backends for the DeepSeek Harness |
| `@bld/bld-storage-json` | yes | JSON file KV storage backend for the DeepSeek Harness storage hub |
| `@bld/bld-storage-sqlite` | yes | SQLite storage backend (kv facet) for the DeepSeek Harness storage hub |

## subagent

| Package | Config | Description |
|---|---|---|
| `@bld/bld-subagent` | yes | Abstract subagent seam (ctx.subagents): named-provider registry for delegating to child agents |
| `@bld/bld-subagent-acp` | yes | Out-of-process ACP subagent backend: drives a child agent in a spawned subprocess over the Agent Client Protocol |
| `@bld/bld-subagent-claude-code` | yes | One-shot Claude Code subagent provider over the official Agent SDK |
| `@bld/bld-subagent-codex` | yes | One-shot Codex subagent provider over the official app-server protocol |
| `@bld/bld-subagent-dsh-sdk` | yes | Out-of-process SDK subagent backend: drives a child DeepSeek Harness runtime subprocess over stdio JSON-RPC through the TypeScript SDK client |
| `@bld/bld-subagent-fork-in-process` | yes | In-process fork subagent backend: runs a child agent seeded with a prefix of the parent's log |
| `@bld/bld-subagent-spawn-in-process` | yes | In-process spawn subagent backend: runs a fresh child agent on ctx.agents |
| `@bld/bld-tool-subagent` | yes | Model-facing subagent delegation tool over the ctx.subagents seam |
| `@bld/bld-tool-subagent-control` | yes | Shared messaging, interruption, and child discovery tools for subagents |

## subprocess

| Package | Config | Description |
|---|---|---|
| `@bld/bld-subprocess-local` | no | Local-subprocess implementation of the DeepSeek Harness subprocess seam |

## team

| Package | Config | Description |
|---|---|---|
| `@bld/bld-agent-team` | yes | Shared task DAG and change waits for subagent trees |
| `@bld/bld-tool-agent-team` | yes | Scoped model-facing Agent Teams tools over ctx.agentTeams |

## telemetry

| Package | Config | Description |
|---|---|---|
| `@bld/bld-otel` | yes | Cordis service for independent ordinary-event and byte-bounded Session-log OTLP channels |

## terminal

| Package | Config | Description |
|---|---|---|
| `@bld/bld-terminal` | no | Persistent PTY session seam for the DeepSeek Harness — owner-scoped ids, backend registry, interactive sends, reads, signals, and awaited cleanup |
| `@bld/bld-terminal-bash` | yes | Persistent shell PTY backend over the DeepSeek Harness subprocess terminal primitive |

## test-support

| Package | Config | Description |
|---|---|---|
| `@bld/bld-llm-replay` | yes | Replay LLM plugin: short-circuits llm/stream with model chunks reconstructed from a recorded session JSONL (keyless snapshot tests) |

## todo

| Package | Config | Description |
|---|---|---|
| `@bld/bld-tool-todo` | yes | Model-facing todo_write tool over the DeepSeek Harness event-sourced session log |

## typert

| Package | Config | Description |
|---|---|---|
| `@bld/bld-typert-loader` | yes | Loader integration for generated Typert package contributions |

## web

| Package | Config | Description |
|---|---|---|
| `@bld/bld-tool-web` | yes | Model-facing web tools (web_search, web_fetch) over the DeepSeek Harness web capability seam (ctx.web) |
| `@bld/bld-web` | yes | Abstract web access capability seam (ctx.web) for the DeepSeek Harness — search/fetch provider registry, registration-order-independent selection, request/result vocabulary, and the WebError taxonomy |
| `@bld/bld-web-deepseek-api` | yes | DeepSeek Search and Fetch API providers for the DeepSeek Harness web capability seam (ctx.web) |
| `@bld/bld-web-fetch-http` | yes | Anonymous HTTP(S) fetch provider for the DeepSeek Harness web capability seam (ctx.web) |
| `@bld/bld-web-search-deepseek` | yes | DeepSeek-backed search provider (native web_search via the Anthropic-compatible API) for the DeepSeek Harness web capability seam (ctx.web) |

## workspace

| Package | Config | Description |
|---|---|---|
| `@bld/bld-workspace` | yes | Workspace entity registry (ctx.workspaceRegistry): durable workspace records, their saved environments, and session membership by id over the domain data form for the DeepSeek Harness |
