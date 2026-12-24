# AiderDesk Lite Fork

This fork turns AiderDesk into a **lean, headless web server** that runs directly on
[Bun](https://bun.sh) — no Electron, no Node entry point, no Python/Aider bootstrap, and a
much smaller memory/CPU footprint with near-instant startup.

It is based on upstream **0.97.0** and targeted at the Bun runtime only.

It is designed to keep **upstream sync cheap**: almost everything new lives in
`src/main/fork/`, and the changes to shared upstream files are small and isolated.

---

## Quick start

```bash
# Prerequisite: Bun >= 1.3 available as `bun` (see Requirements)
npm run install:lite                           # bun install: skips the ~200MB Electron binary + optional deps
npm run build:lite                             # builds renderer + server bundles
npm run start:lite                             # -> http://localhost:23456
```

`install:lite` is `ELECTRON_SKIP_BINARY_DOWNLOAD=1 bun install --omit=optional`. The only
optional dependency is `cloudflared` (the Electron tunnel; never used here, and its
postinstall downloads a ~40 MB binary). A plain `bun install` still works — it just installs
`cloudflared` too. Keep in mind that `--omit=optional` also skips optional dependencies added
upstream later; install those explicitly if one ever becomes mandatory.

Open <http://localhost:23456> in a browser.

Bun is the only supported runtime: the fork has no Node entry point.

---

## Requirements

| Requirement | Why |
| --- | --- |
| **Bun ≥ 1.3** | Bun 1.2.0 (e.g. some Homebrew builds) **segfaults** on this bundle. Check with `bun --version`; the official installer (`~/.bun/bin/bun`) is fine. Homebrew installs into `/opt/homebrew/bin`, which can precede `~/.bun/bin` on `PATH`, so `which -a bun` may still show 1.2.0 — put `$HOME/.bun/bin` first. |
| `--conditions=module-sync` | Bun cannot `require()` ESM-only packages that only export a `module-sync` condition (e.g. `file-type`). Already baked into `start:lite`. |

---

## What changed

### New files (no upstream conflict)

| File | Purpose |
| --- | --- |
| `src/main/fork/runner-lite.ts` | The lean server entry point. Identical to upstream `src/main/server/runner.ts` except it **never bootstraps Python/Aider** and disables the memory/embeddings subsystem. |
| `src/main/fork/node-sqlite.cjs` | Runtime shim exposing the `node:sqlite` `DatabaseSync` API over `bun:sqlite` (Bun has no `node:sqlite` builtin). Aliased in the server vite config. |
| `scripts/zlib-zstd-shim.cjs` | Stubs `zlib.createZstdDecompress` for runtimes that lack it — `undici` 8.12+ calls `.bind()` on it at import, which otherwise kills every process that loads it. Loaded as a vitest setup file and as a Bun preload before the lite entry. |
| `src/renderer/src/components/common/DiffViewer/LazyPierreDiffViewer.tsx` | Defers `@pierre/diffs` + shiki + the diff worker behind a `React.lazy` boundary, so the diff viewer only loads when a diff is rendered. |
| `vite.config.renderer.ts` | Standalone renderer build (replaces `electron-vite`) so the SPA can be served without any Electron tooling. Mirrors the 0.93.0 `renderer` config: startup-loader plugin, `progress.html` entry, esbuild minify and the `/api` + `/socket.io` dev proxy, plus the `__LITE_FORK__` define. |
| `dist-lite/` | Reproducible distribution: `build.sh` compiles `out/server/runner-lite.js` into a standalone executable with Bun embedded, `package.sh` stages assets + tarball + sha256, `install.sh` installs it. See `dist-lite/README.md`. |
| `src/main/fork/bun-fetch.ts` | Bun-native `fetch` wrapper: per-request proxy/TLS, 120 s stream watchdog, leak-free cancellation. Inert outside Bun. |
| `src/main/fork/context-usage.ts` | Turns the live context-window usage into a short `<ContextUsage used=… max=… percent=… level=…>` note. `getContextTokens` is the single source of the prompt-size number: the last `usageReport` (`sent + received + cacheRead`) plus `estimateContextMessageTokens` over the messages appended after it — the same estimator auto-compaction uses, so the note and the compaction threshold cannot disagree. `getContextUsage` adds the percentage and the 50 % / 70 % / 85 % level; `appendContextUsageNote` merges the note into a trailing `user` message. The `tight` / `critical` directives point the model at the `compact` tool (with a `focus` prompt). Guarded by unit tests plus an integration test that runs the note path through `prepareMessagesForModel`. |
| `src/main/fork/compact-tool.ts` | Agent-callable `compact` tool (bare name, no group prefix). The model calls it when context is tight: `mode` defaults to `summary` (LLM summary through `task.compactConversation`), `focus` is an append prompt rendered into `{{customInstructions}}` of `compact-conversation.hbs` so the summary keeps what matters next, and `mode: "smart"` prunes old tool output in place (`smartCompactConversation`) with `keepRecent` as the protected window. The tool only records a request in a `WeakMap<Task, …>`; the agent loop applies it right after the step (`applyCompactionRequest`) against the in-memory history and reloads `contextMessages`/`messages`/`resultMessages`, so the current step is never lost and compaction never runs inside a tool call (no deadlock with `waitForAgentCompletion`, no nested agent run). No approval gate — compaction is checkpointed and undoable. |
| `src/renderer/src/utils/extension-icons-inline.ts` | The inline `react-icons` pack loader (22 namespace dynamic imports). Used by the dev server and the Electron build; swapped for a stub in the lite renderer build. |
| `src/renderer/src/utils/icon-pack-keys.ts` | The list of 22 `react-icons` pack keys, shared by the loader and the build plugin. |
| `scripts/icon-packs-plugin.ts`, `scripts/icon-packs-react-shim.ts` | Vite plugin that bundles the 22 `react-icons` packs into one hashed, lazily loaded asset (`assets/icon-packs-<hash>.js`) with esbuild and replaces the inline loader with a stub in the lite build. The shim forwards the packs' `react` import to the renderer's React instance (`globalThis.__AIDER_DESK_REACT__`). |
| `src/renderer/src/utils/__tests__/extension-icons.test.ts` | Unit tests for the on-demand icon pack loader and its `enabled` gate. |
| `scripts/soak-memory.mjs` | Runtime-memory soak harness. Starts a stub OpenAI-compatible streaming server plus the lite server on a throwaway `AIDER_DESK_DATA_DIR`/`AIDER_DESK_PORT` with `AIDER_DESK_DIAGNOSTICS=true`, registers the stub provider via `POST /api/providers`, opens a temp project, runs N prompts (4 KB prompt / 4 KB reply by default) through one or more tasks, samples RSS via `ps` and `GET /api/system/memory`, and forces GC with `SIGUSR2` at start/end to report retained growth. Kills the app, stub and temp dir on exit (`SOAK_KEEP=1` keeps them). |
| `docs/lite-fork.md` | This document. |

### Modified files (small, isolated — review on upstream merge)

| File | Change |
| --- | --- |
| `package.json` | Added `install:lite`, `build:renderer`, `build:lite`, `start:lite`, `download:probe` (upstream's `engines.node >= 24` is kept for the Electron build; the lite profile runs on Bun); `prebuild:server` now runs the standalone renderer build instead of `electron-vite build`; `postinstall` drops the Electron-only steps **and the `probe` download** (the lite profile has no `probe` dependency — run `npm run download:probe` to opt back in); `build:extensions` uses `cd packages/extensions && npm run build` because Bun rewrites `npm` → `bun` in scripts and ignores npm's `--workspace` flag; `cloudflared` moved from `dependencies` to `optionalDependencies` so `install:lite` can skip its ~40 MB postinstall while the lazy import keeps the build working without it; `build:renderer` sets `AIDER_DESK_LITE=true`, the renderer's single source of truth; `build:lite` inlines the renderer + server steps instead of delegating to `build:server`, so the Electron-only `postbuild:server` (`npm rebuild`) stays out of the lite build. |
| `vitest.config.node.ts`, `vitest.config.web.ts` | Preload `scripts/zlib-zstd-shim.cjs` so `undici` imports do not crash the test runner on runtimes without zstd. |
| `vite.config.server.ts` | Aliases `node:sqlite` to the shim, marks `/^bun:/` external, emits **two** entries (`runner` and `runner-lite`), and injects a per-entry `banner` that defaults the lite server's port to `23456` (it must be baked in before the shared chunk computes `SERVER_PORT`). |
| `src/main/telemetry/telemetry-manager.ts` | In the lite profile only, skips loading the heavy OpenTelemetry module when no PostHog key and no tracing exporter (`LANGFUSE_*` / `POSTHOG_API_KEY` env) is configured. Tracing still initializes and flushes on shutdown, as upstream expects. |
| `src/main/terminal/terminal-manager.ts` | `@homebridge/node-pty-prebuilt-multiarch` is now lazily imported on first terminal use, so the native module is never loaded when unused. The import honours `AIDER_DESK_NODE_PTY_PATH`: a compiled executable cannot resolve native modules, so the dist launcher points at an absolute copy next to the binary. |
| `src/main/extensions/extension-loader.ts` | jiti's `zod` / `@aiderdesk/extensions` aliases resolve from `AIDER_DESK_RUNTIME_MODULES_DIR` when set — `require.resolve()` is baked to build-machine paths inside a compiled executable. The resolver is a thunk so the specifier stays literal for bundling. |
| `src/main/utils/probe.ts` | Throws a clear error when the `probe` binary is absent instead of an opaque shell `ENOENT`. |
| `src/main/server/cloudflare-tunnel-manager.ts` | Imports `cloudflared` lazily at `start()` (with a local type) and throws a clear error when the package is missing, so the dependency can be optional. |
| `src/main/store/store.ts` | Aider-backed modes (`code`/`ask`/`architect`/`context`) are mapped to `agent` **when read** while `AIDER_DESK_LITE=true`. Nothing is written, so the same data dir opened with the full build still shows the user's own choice. |
| `src/main/task/task.ts` | `shouldStartAider()` refuses to spawn the connector in the lite profile and explains why once per project (warning level) instead of failing later; `getCurrentMode()` reads a task persisted in an aider mode as `agent` (read-time only, nothing written); `restartAiderConnector()` stays inert with a log message; the aider spawn in `updateTask()`'s mode-change path is skipped. `RESPONSE_CHUNK_FLUSH_INTERVAL_MS` is 30 ms instead of 10 ms: every flush is a socket.io event plus an awaited `onResponseChunk` extension dispatch, and the renderer coalesces message updates at 32 ms anyway, so 10 ms only tripled transport work without changing what the user sees. Marked `// fork:`. |
| `src/main/agent/agent.ts` | `// fork:` only, four spots: `getBaseModelCallParams` appends the `<ContextUsage>` note to the messages of every model call, **after** `prepareMessagesForModel` has placed the cache-control breakpoint — the note is ephemeral (never persisted, never part of the next step's history) and keeps the cached prompt prefix intact; `shouldCompact` reads its prompt size from `getContextTokens` instead of repeating the `usageReport` + trailing-message arithmetic; `getAvailableTools` adds the fork's `compact` tool; and the loop calls `applyCompactionRequest` before `compactMessagesIfNeeded` to run a compaction the agent requested through that tool. Other `prepareMessagesForModel` callers (task name, commit message, context generation) are unaffected. |
| `src/main/agent/mcp-manager.ts` | `${projectDir}` / `${taskDir}` are also substituted in `command`, `url` and `headers`, not just `env` / `args`, so a scoped server no longer receives the literal placeholder. 0.93.0 moved interpolation into a private `interpolateServerConfig` method; the fork only extends that method (upstream still resolves `env` / `args` alone), so the merge stays shallow. Building the toolset also waits at most `AIDER_DESK_MCP_INIT_TIMEOUT_MS` (20 s) per connector and evicts a connector that failed or timed out instead of caching its rejected promise for the rest of the session, and reports the missing servers to the task log. Both are generic upstream-worthy fixes inside `createToolset` / `initMcpConnectors`. |
| `src/main/models/providers/openai-compatible.ts`, `packages/common/src/agent.ts`, `src/renderer/src/components/ModelLibrary/providers/OpenAiCompatibleParameters.tsx` | `// fork:` — the OpenAI Compatible profile can opt into the Responses API (`useResponsesApi`): `createOpenAI({ baseURL }).responses(modelId)` posts to `<baseUrl>/responses` instead of `createOpenAICompatible` posting to `<baseUrl>/chat/completions`, and provider options (`reasoningEffort`, `extraBody`) move under the `openai` key the Responses provider reads. Toggle is a Checkbox next to Base URL in the profile form (all 7 locales updated). Model discovery / TLS / Aider mapping untouched. |
| `vite.config.renderer.ts`, `src/renderer/src/utils/lite-fork.ts` | `__LITE_FORK__` is defined from `process.env.AIDER_DESK_LITE === 'true'`; the UI then hides aider modes, drops the Aider option from the onboarding path choice (`OnboardingPathChoice`) and leaves the revamped wizard's agent default in place. The build config is async and builds the icon pack asset (`buildIconPacks()`), injects `__ICON_PACKS_FILE__` and adds `iconPacksPlugin()` (emits the asset, stubs the inline loader). |
| `src/renderer/src/utils/extension-icons.ts` | `loadReactIcons()` now `import()`s the prebuilt `assets/icon-packs-<hash>.js` asset (`__ICON_PACKS_FILE__`, resolved against `document.baseURI`) and falls back to the inline loader when the constant is empty (dev server, Electron build). A failed load falls back to `iconPackStubs`. `useReactIcons(enabled = true)` only kicks off the load when enabled and shares the resolved packs with every mounted hook. |
| `src/renderer/src/hooks/useModes.ts`, `src/renderer/src/contexts/ExtensionsContext.tsx`, `src/renderer/src/components/extensions/useExtensionComponentsWrapper.tsx` | Icon packs load on demand: `useModes` only enables them for a custom mode whose `icon` is not in `MODE_ICONS`; `useExtensions` reads the cached packs without loading; `useExtensionComponentsWrapper` only enables the load once its placement actually has a component to render. |
| `src/renderer/src/env.d.ts` | Declares the injected `__ICON_PACKS_FILE__` global. |
| `.gitignore` | Also ignores top-level `resources/probe-*` archives (upstream only ignored `resources/*/probe*`). |
| `.husky/pre-commit` | Runs `bun x lint-staged && bun run typecheck && bun run test` — Bun is the profile's runtime, so the hooks go through Bun. |
| `packages/extensions/extensions/code-mode-lua/` | UI extension rendering `mcp-hub` `code_mode` tool messages with Lua highlighting (fork feature). |
| `src/main/network-manager.ts` | Installs the Bun-native fetch wrapper ahead of everything else in the lite profile; the undici dispatcher path stays for Node/Electron. |
| `src/main/managers.ts` | HTTP server `keepAliveTimeout`/`headersTimeout` raised and `TCP_NODELAY` enabled. Also wires the diagnostics memory monitor and a `tasks` counter (`projects`, `tasks`, `busyTasks`, `contextMessages`) after the project manager is created, and stops the monitor during cleanup. |
| `src/main/diagnostics/index.ts` | Adds the opt-in memory sampler (`AIDER_DESK_DIAGNOSTICS=true`): `startMemoryMonitor()` logs `[Diagnostics] Memory` (rss/heap/external/arrayBuffers MB + registered counters) every 30 s and snapshots before/after `Bun.gc(true)` on `SIGUSR2`; `registerMemoryCounters()` and `collectMemorySnapshot()` expose the same data to the REST endpoint. Everything is a no-op without the env var. |
| `src/main/server/rest-api/system-api.ts` | `GET /api/system/memory` returns `collectMemorySnapshot()` (diagnostics data, no-op-safe). |
| `src/main/task/task.ts`, `src/main/task/context-manager.ts` | `getContextMessageCount()` / `getMessageCount()` expose the in-memory context length to the diagnostics counters. Idle tasks are evicted from memory: `Task.touchActivity()` / `getLastActivityAt()` track last use, `Task.unloadIfIdle()` closes a non-busy, non-in-progress task (skips internal/connected/question tasks) and `ContextManager.unload()` flushes any pending autosave then drops `messages` / `files` / `undoSnapshot` and resets `loaded`; the next `load()` / prompt re-initializes and reloads from `context.json`. |
| `src/main/project/project.ts` | Runs an unref'd idle-task timer (check interval `min(60 s, timeout / 2)`) that calls `unloadIdleTasks()`; the timer is cleared in `close()`. |
| `src/main/logger/log-buffer.ts` | The in-memory `system_logs` table now keeps at most `MAX_LOG_ENTRIES` (1000) rows: each insert prunes rows with `id <= lastId - cap`, so the `:memory:` log DB no longer grows for the server's lifetime. |
| `src/main/constants.ts` | `TASK_IDLE_TIMEOUT_MS` from `AIDER_DESK_TASK_IDLE_TIMEOUT_MS` (default 30 min, `0` disables). |
| `src/main/connector/connector-manager.ts` | Shorter Socket.IO `pingInterval` (25 s) / `pingTimeout` (60 s) so a dead browser client is detected in about a minute instead of ten. `perMessageDeflate` (1 KiB threshold, `serverNoContextTakeover`) is upstream 0.97.0's. |
| `src/main/server/rest-api/prompt-api.ts` | 15 s `: ping` keep-alive on the `run-prompt` SSE stream. |
| `src/main/models/model-manager.ts` | Conditional GET (`If-None-Match` / `If-Modified-Since`) for `models.dev`; compact cache writes. |
| `src/renderer/src/api/browser-api.ts`, `readonly-browser-api.ts` | Socket.IO connects over WebSocket first, with polling as fallback. |
| `src/main/models/providers/*.ts` (30 files) | The provider SDK creator (`@ai-sdk/*`, `@openrouter/ai-sdk-provider`, `@requesty/ai-sdk`, `ollama-ai-provider-v2`, `@google/genai` `Modality`) is imported with `await import()` inside the function that uses it (`create*Llm`, `get*ProviderTools`) instead of at module load, so the server no longer `require()`s any provider SDK at startup — a strategy loads its SDK the first time a model is created for that provider. Those functions are now `async` (the strategy interface already allows `LanguageModel | Promise<LanguageModel>` / `ToolSet | Promise<ToolSet>`); `opencode-go.test.ts` and `openllm.test.ts` await the calls. `gemini.ts` also moved `Modality` into the existing dynamic `@google/genai` import. |
| `src/main/models/providers/vertex-ai.ts` | `@google-cloud/aiplatform` and `google-auth-library` (together ~430 ms / ~150 MB when required) are imported dynamically inside `loadVertexAIModels` instead of at module load. The module is only needed for Vertex model discovery. |
| `src/main/models/providers/bedrock.ts` | `@aws-sdk/client-bedrock` and `@aws-sdk/credential-providers` are imported dynamically inside `loadBedrockModels` / `createBedrockLlm`; `createBedrockLlm` is now async (the `createLlm` contract already allows a promise). ~100 ms / ~35 MB less at startup. |
| `src/renderer/src/components/common/DiffViewer/PierreDiffViewer.tsx`, `DiffViewer/index.tsx`, `src/renderer/src/App.tsx` | The worker-pool provider moved from the app root into `PierreDiffViewer`, and the barrel exports the lazy wrapper. `@pierre/diffs`/shiki leaves the entry chunk. `PierreDiffViewer` also forces the unified style on phones (upstream's modal already does this; kept as a safety net for other callers). |
| `src/renderer/src/components/project/TaskView.tsx` | `TerminalView`/`ghostty-web` are `React.lazy`-loaded, so the terminal module loads with the task view instead of the entry chunk. |
| `src/renderer/src/components/PromptField/PromptField.tsx` | `tooltips({ parent: document.body })` portals the completion popup out of the editor. CodeMirror lays tooltips out inside `.cm-editor`, which sits in the scrollable prompt box; WebKit's `browser.safari` tooltip path switches them to `position: absolute` after the first measure, so the box clipped the popup and the message pane painted over it (visible in the nanoui `WKWebView`). The 40vh cap and scrollbar styling moved from the wrapper class onto `.cm-editor`/`.cm-scroller` so the editor still scrolls. Marked `// fork:`; guarded by `PromptField/__tests__/tooltipPortal.test.ts`. |
| `src/renderer/src/components/message/MarkdownBlock.tsx` | `MermaidDiagram` is `React.lazy`-loaded, so the diagram renderer loads only when a mermaid block is shown. (0.95.0 moved the markdown components out of `message/utils.tsx` into this file; the fork follows it.) |
| `src/renderer/src/stores/taskStore.ts` | Message updates are coalesced with a 32 ms `setTimeout` instead of `requestAnimationFrame`: a streaming message now renders at ~30 fps instead of 60 fps, which cuts the per-frame React commit + layout work roughly in half without any visible difference. Marked `// fork:`. |
| `src/renderer/src/components/common/DiffViewer/UDiffViewer.tsx` | Refractor tokenization (`createTokens`, measured at ~10–35 ms per pass) no longer runs inside the render body: tokens are memoized per file and computed only once the diff has been stable for 300 ms, so a streaming diff renders as plain text until it settles (the same trade-off `CodeBlock` already makes for live code blocks). Marked `// fork:`. |

### Superseded by upstream

The 0.90.0 branch added a collapsible file list to the updated-files diff dialog (collapsing sidebar on desktop, drawer on mobile). Upstream 0.93.0 shipped the same feature — a collapsing desktop sidebar, slide-in file and change-request drawers on portrait mobile, and unified diffs at phone width — so on the 0.93.0 port `DiffFilesSidebar.tsx` and `UpdatedFilesDiffModal.tsx` were reset to upstream and the fork's `UpdatedFilesDiffModal.fileList.test.tsx` (and its locale keys) were dropped.

The fork's streaming message renderer (`src/renderer/src/fork/stream-render/`) is gone as well. It split a growing answer at safe markdown boundaries and memoized the slices; 0.94.0 does the same upstream — `parseMessageContent` reuses a settled prefix cache and only scans the unsettled suffix, renders top-level blocks as memoized `MarkdownBlock`s and skips math plugins on non-math blocks — so `useParsedContent.ts` is back to the upstream hook and its boundary tests were dropped with the module.

Upstream 0.97.0 added REST response compression (`api-compression.ts` with `createApiCompressionMiddleware`, excluding SSE, binary downloads and the SSE `Accept` case) and Socket.IO `perMessageDeflate` (with `serverNoContextTakeover`). The fork's own compression middleware and its test were dropped, `server-controller.ts` is back to upstream, and the duplicate deflate option was removed; only the shorter Socket.IO ping timeout remains fork-specific.

**No upstream files are deleted.**

---

## Architecture

```
src/main/server/runner.ts   (upstream)  ─┐
                                          ├─ vite.config.server.ts ─▶ out/server/runner.js
src/main/fork/runner-lite.ts (this fork) ─┘                          out/server/runner-lite.js
```

- Both entries call the same `initManagers(store)` and share the whole app.
- `runner-lite` skips `performStartUp()` (the uv/venv/`pip install aider-chat` bootstrap)
  and forces `settings.memory.enabled = false`.
- The HTTP layer is unchanged: `ServerController` serves the built SPA, REST API
  (`/api/*`) and the socket.io event bridge that the browser UI relies on
  (`ConnectorManager`). That bridge is kept even though the Python *Aider connector*
  is gone — it is the web UI's real-time channel.

### Enabled vs disabled in the lite profile

| Enabled (kept) | Disabled / avoided |
| --- | --- |
| Agent mode (the default task mode) | Python / `aider-chat` + connector bootstrap |
| MCP servers | Memory embeddings (LanceDB + ONNX) |
| Extensions | OpenTelemetry / PostHog telemetry |
| Git integration, worktrees | Electron auto-updater / version polling |
| socket.io event bridge | Cloudflare tunnel (`cloudflared` is not installed; the tunnel API is browser-unsupported) |
| Terminal (native module lazily loaded) | `node-pty` at startup |
| Agent mode — search tools degrade with a clear error | `probe` binary (semantic code / task search) |
| Custom LLM via the OpenAI-compatible provider (`OPENAI_API_BASE`) | Built-in OpenAI provider — never contacts `api.openai.com` |

### Agent-initiated compaction

The agent gets a `compact` tool (`src/main/fork/compact-tool.ts`) so it can free
context window space itself — proactively, with a focus prompt, instead of only
reacting to automatic compaction when the threshold is hit.

| Argument | Meaning |
| --- | --- |
| `mode` | `summary` (default) replaces the history with an LLM summary through `task.compactConversation`; `smart` prunes old tool output in place (`task.smartCompactConversation`, no LLM call). |
| `focus` | Append prompt for summary compaction: rendered into `{{customInstructions}}` of `compact-conversation.hbs` (`[ADDITIONAL INSTRUCTIONS]`) so the summary keeps what matters next, e.g. "keep the API decisions and file paths for the auth refactor". |
| `keepRecent` | Smart mode only: number of most recent messages left untouched (`protectedMessageCount`, default 10). |

The tool call itself does not compact. `execute` only records a request in a
`WeakMap<Task, CompactRequest>`; the agent loop consumes it in
`applyCompactionRequest` right before `compactMessagesIfNeeded` — on the
authoritative in-memory `contextMessages`/`resultMessages`/`messages` arrays —
then reloads them and updates the durability checkpoint
(`durabilityManager.replaceConversation`). That keeps the current step, the
durable-mode persistence and the nested summary run (`waitForAgentCompletion:
false`) safe: nothing compacts while a tool call is executing. For summary mode
the conversation restarts from the summary plus a trailing user message
("Continue the work based on the compacted summary ..."). There is no approval
gate — compaction is checkpointed and undoable.

---

## Network behavior


The lite profile runs on Bun, whose native `fetch` ignores `undici`'s global
dispatcher. `NetworkManager` therefore installs a Bun-specific wrapper
(`src/main/fork/bun-fetch.ts`) that applies:

- the configured proxy (`proxy` / `NO_PROXY`) per request; loopback is always
  bypassed, so the MCP hub and local LLM gateway on `127.0.0.1:9069` never go
  through a proxy;
- per-origin TLS rules (`sslVerify`, custom CA) registered by providers;
- a 120 s inactivity watchdog per response body, so a stalled completion fails
  instead of hanging (MCP notification streams are silent by design and are
  exempt); and
- deterministic cancellation: aborting the caller signal or cancelling the
  consumer closes the upstream body immediately.

This mirrors the connection discipline of the Exhub proxy client (dedicated
pool, inter-chunk `recv_timeout`, leak-free stream close). Bun already reuses
keep-alive connections and does not starve short calls behind long streams, so
the pool split itself is unnecessary here.

Inbound, the server keeps idle browser sockets for 65 s (instead of the 5 s
runtime default), compresses API responses above 1 KiB (except
`text/event-stream`, which is sent as-is so SSE clients such as the ACP bridge
receive each token as it is written), opens Socket.IO over
WebSocket first (polling remains a fallback), and writes a `: ping` comment
every 15 s on the `run-prompt` SSE stream so proxies do not reap a quiet
completion. Per-message deflate is enabled for runtimes whose WebSocket stack
negotiates it (Node/Electron); Bun's current `ws` bridge ignores the offer, so
the lite profile relies on HTTP gzip for large payloads.

`models.dev/api.json` (~7 MB) is revalidated with its ETag; an unchanged payload
answers `304` and is not re-downloaded or rewritten.

### Using Exhub's MCP hub

Instead of enabling every Exhub MCP endpoint (`desktop`, `brain`, `look`, …),
a profile may enable only `mcp-hub`. That is a single MCP session with
`retrieve_tools` / `call_tools`, and Exhub handles upstream health checks,
auto-reconnect and fan-out. The trade-off is that tools are discovered at run
time rather than being listed directly in the toolset.

---

## Configuration

| Env var | Default | Description |
| --- | --- | --- |
| `AIDER_DESK_PORT` | `23456` (lite; upstream is `24337`) | HTTP port. |
| `AIDER_DESK_HOST` | server `host` setting (upstream default `0.0.0.0`) | Bind address for the HTTP server (upstream 0.97.0); loopback while the server is stopped. |
| `AIDER_DESK_DATA_DIR` | `~/Library/Application Support/aider-desk-dev-nodejs` (non-Electron) | Where settings, DBs and logs live. See *Migrating from the Electron release*. |
| `AIDER_DESK_PROJECTS` | – | Comma-separated project paths to open at startup. |
| `AIDER_DESK_MEMORY_ENABLED` | `false` (lite) | Set to `true` to re-enable memory embeddings. |
| `AIDER_DESK_MCP_INIT_TIMEOUT_MS` | `20000` | Per-connector budget for the MCP handshake + `tools/list` while a prompt starts. A connector that misses it is left out of that run and retried on the next prompt instead of stalling the turn for the 10 minute tool timeout. `0` disables the bound. |
| `AIDER_DESK_DIAGNOSTICS` | `false` | Opt-in runtime diagnostics: event-loop lag warnings, DB write metrics, and the fork's memory sampler (`[Diagnostics] Memory` every 30 s) + `SIGUSR2` GC before/after snapshots. No-op when unset. |
| `AIDER_DESK_TASK_IDLE_TIMEOUT_MS` | `1800000` (30 min) | Idle time after which a non-busy task's in-memory context is unloaded (mirrors the renderer's `TASK_INACTIVITY_TIMEOUT_MS`). `0` disables the server-side eviction timer. |
| `AIDER_DESK_LITE` | `true` in the lite build | Set by the lite entry point and by `build:renderer`. Baked into the renderer bundle as `__LITE_FORK__` (hides aider modes) and read at runtime to map saved aider modes to `agent`. |
| `AIDER_DESK_USERNAME` / `AIDER_DESK_PASSWORD` | – | Enable HTTP Basic Auth. |
| `AIDER_DESK_READONLY` | `false` | Read-only mode (requires `AIDER_DESK_PROJECTS`). |

`AIDER_DESK_HEADLESS=true` is forced by the lite entry.

---

## Migrating from the Electron release

The Electron release and the lite server keep their machine-wide data in **different
directories**, so a fresh lite server starts with no providers, projects or settings:

| Build | Data dir |
| --- | --- |
| Electron release (`~/aider-desk.app`) | `~/Library/Application Support/aider-desk` |
| Lite server, non-Electron (`NODE_ENV != production`) | `~/Library/Application Support/aider-desk-dev-nodejs` |
| Lite server, `NODE_ENV=production` | `~/Library/Application Support/aider-desk-nodejs` |

The non-Electron path resolves through `env-paths`, which appends its default `-nodejs`
suffix — so `NODE_ENV=production` alone does **not** land in the Electron directory. To
reuse an existing install, point `AIDER_DESK_DATA_DIR` at it explicitly:

```bash
AIDER_DESK_DATA_DIR="$HOME/Library/Application Support/aider-desk" npm run start:lite
```

Caveats when sharing a directory the Electron app also uses:

- The lite entry calls `disableMemory()` and **writes `config.json`**, so memory gets
  turned off for the Electron app too. Set `AIDER_DESK_MEMORY_ENABLED=true` to keep it
  enabled, or copy `config.json` into a separate directory instead (below).
- Task/project modes are **not** rewritten: an `aider`-backed mode saved by the full build is
  mapped to `agent` when read, so switching back to the Electron app keeps your choice.
- Do not run both builds against the same directory at the same time — `config.json`
  is last-writer-wins.

Nothing else needs migrating:

| Data | Where | Action |
| --- | --- | --- |
| Global config — agents, skills, commands, hooks, extensions, `mcp-servers.json`, prompts, rules | `~/.aider-desk` (`AIDER_DESK_HOME_DIR`) | none — already shared by every build |
| Projects, tasks, sessions, per-project extensions | `<project>/.aider-desk/` | none — travels with the project |
| `openProjects` / `recentProjects`, settings, providers | `<data dir>/config.json` | comes along with the data dir |
| Usage/cost history (`messages` table) | `<data dir>/aider-desk.db` | comes along with the data dir |
| `python-venv/`, `aider-connector/`, `mcp-server/`, `memory.db/`, `logs/` | Electron data dir | unused by the lite profile |
| Electron caches (`Cache/`, `GPUCache/`, `Cookies`, …) | Electron data dir | unused — the lite profile's own `cache/` collides with Electron's `Cache/` on a case-insensitive filesystem |

To leave the release untouched, copy the portable files into a separate directory and
point `AIDER_DESK_DATA_DIR` at the copy:

```bash
LITE="$HOME/Library/Application Support/aider-desk-lite"
mkdir -p "$LITE"
cp "$HOME/Library/Application Support/aider-desk/"{config.json,models.json,aider-desk.db} "$LITE/"
```

---

## Scripts

| Command | Description |
| --- | --- |
| `npm run build:renderer` | Build the SPA into `out/renderer`. |
| `npm run build:server` | Build `out/server/runner.js` + `out/server/runner-lite.js` and copy `resources/` (its `prebuild:server` hook runs `build:renderer` first). |
| `npm run build:lite` | `build:renderer` then the server bundle + `resources/` copy. Bypasses the `build:server` hooks, so the Electron-only `postbuild:server` (`npm rebuild`, ~90 s here) never runs. |
| `npm run start:lite` | Run the lite server with Bun. |
| `npm run start:server` | (Upstream) run `out/server/runner.js` — still tries to bootstrap Python/Aider. |
| `bun scripts/soak-memory.mjs` | Runtime-memory soak: stub LLM + lite server on temp dirs, prompts via REST. `SOAK_PROMPTS` (20), `SOAK_TASKS` (1), `SOAK_PROMPT_CHARS`/`SOAK_RESPONSE_CHARS` (4000), `SOAK_SAMPLE_MS` (5000), `SOAK_PROMPT_DELAY_MS` (0), `SOAK_IDLE_WAIT_MS` (0, waits then samples + re-prompts the first task), `SOAK_KEEP=1` keeps the temp dir. Needs `out/server` built first. |

Build cost on an M-series Mac (`bun 1.3`): renderer ~19 s (was ~35 s before the react-icons
packs left the Vite module graph), server bundle ~1.5 s, `bun build --compile` ~1.6 s. The
renderer still dominates — it is Vite/Rollup with the React Compiler babel pass (~9 s of the
total). Every job Bun can take is already Bun: dependencies (`install:lite`),
the final executable (`dist-lite/scripts/build-lite-dist.ts`). Bun's bundler cannot replace Vite
for the SPA (no React Compiler babel plugin, no PostCSS/Tailwind config, no plugin API/HMR).

---

## Distributable build

`dist-lite/` turns this profile into a single executable with the Bun runtime and every
JavaScript dependency embedded — no Node/Bun/Python on the target:

```bash
cd dist-lite
./build.sh                    # -> out/aiderdesk-lite-<slug> (~135 MB) + smoke test
./package.sh                  # -> release/aiderdesk-lite-<version>-<slug>.tar.gz + .sha256
./install.sh                  # from the unpacked tarball -> ~/.local/{bin,lib}/aiderdesk-lite
```

Assets travel next to the binary (`renderer/`, `resources/{prompts,skills,<os>/probe}`) and
`run.sh` points the executable at them via `AIDER_DESK_RENDERER_DIR`,
`AIDER_DESK_RESOURCES_DIR`, `AIDER_DESK_NODE_PTY_PATH` and `AIDER_DESK_RUNTIME_MODULES_DIR`.
Memory embeddings (`@huggingface/transformers`, `@lancedb/lancedb`) are not shipped; see
`dist-lite/README.md` for the full layout and limitations.

## Measured results (macOS arm64)

| Metric | Value |
| --- | --- |
| Process start → HTTP ready | ~1.0–1.7 s |
| App bring-up after entry runs | **~88 ms** |
| Memory footprint — Bun | **~333 MB** |
| Server bundle `require()` (module eval) | ~1.09 s, 341 MB RSS (was ~1.24 s, 395 MB) |
| Server chunk `require()` after lazy provider SDKs | 356–403 ms / 176–195 MB RSS (was 408–518 ms / 190–207 MB; 4 runs each, Bun 1.4) |
| Renderer entry chunk | **5.63 MB raw / 1.72 MB gzip** (was 20.07 MB raw / 4.86 MB gzip) |
| Renderer JS fetched at startup | **5.63 MB raw / 1.72 MB gzip** (was ~31.5 MB raw / ~9.5 MB gzip: entry + the 6.6 MB `gi` and 4.9 MB `si` pack chunks) |
| Icon packs (lazy) | `assets/icon-packs-<hash>.js`, 28.65 MB raw / ~8.4 MB gzip — fetched only when a custom mode names a non-built-in icon or an extension UI component is rendered |
| Idle CPU | ~0.2% |
| Runtime soak (200 prompts × 4 KB prompt / 4 KB reply, 1 task) | RSS 334 → 953 MB before GC (3.1 MB/prompt of uncollected garbage); **post-GC RSS 190 → 318 MB (+128 MB, 0.64 MB/prompt)**; post-GC heapUsed 73 → 95 MB (+22 MB, 0.11 MB/prompt); `contextMessages` 400 |
| Runtime soak (40 prompts × 100 chars) | Post-GC heapUsed +18 MB (still ~0.45 MB/prompt retained with near-empty text); post-GC RSS +52 MB |
| Idle task unload (5 tasks × 30 prompts, 2 s idle timeout) | `contextMessages` 180 → 0 after idle (5 tasks unloaded, logged as `Unloaded idle task`); post-GC RSS 204 → 249 MB (+45 MB for 150 prompts, 0.30 MB/prompt vs 0.64 MB/prompt before); resuming a prompt on an evicted task reloads its context and continues (6 → 8 messages) |
| Runtime soak side effects (200 prompts) | Server log 3.6 MB (18 KB/prompt — the `:memory:` system-log SQLite keeps every row, never pruned); `messages` table 200 rows, DB 4.4 MB; task `context.json` 1.8 MB; 2 LLM requests per prompt (agent step + task-state classification call) |
| Bare Bun baseline | ~22 MB |

Most of the residual memory is the eagerly-loaded AI-provider SDK graph (~135 MB by
itself). See *Optional next steps*.

---

## Upstream sync guide

1. Work on a dedicated branch and keep `git config rerere.enabled true` so repeated
   conflict resolutions are remembered.
2. Merge `origin/main` periodically. Conflicts are expected only in the files
   listed under *Modified files* above — everything else is additive.
   Every fork edit inside an upstream file starts with a `// fork:` comment, so
   `grep -rn '// fork:' src/` lists the complete fork surface, and
   `git log -S'// fork:'` shows what moved in a merge.
3. Reinstall after every upstream bump — `npm run install:lite`. Pinned versions move with
   upstream, and a `node_modules` left over from the previous version fails `typecheck` on the
   SDK types (see *Troubleshooting*).
4. Generated/ignored artefacts are already in `.gitignore`
   (`out/`, `node_modules/`, `resources/probe-*`, `resources/*/probe*`, `packages/extensions/extensions.d.ts`) —
   do not commit them.
5. To temporarily remove the fork behaviour, build/run upstream instead:
   `npm run build:server && npm run start:server`.
6. `src/main/extensions/__tests__/extension-module-hooks.test.ts` needs
   `module.registerHooks`, i.e. Node >= 22.15 / 23.5 (upstream 0.97.0 requires Node >= 24).
   Bun and older Node builds expose no
   such export, so the file skips itself there; imported extension helpers are then not
   refreshed on reload in that runtime, which the loader logs as a warning.

---

## Troubleshooting

| Symptom | Fix |
| --- | --- |
| `Cannot find package 'file-type'` | Run with `--conditions=module-sync` (use `npm run start:lite`). |
| Bun crashes with a segmentation fault right after startup | Bun is 1.2.0 — upgrade to ≥ 1.3. |
| `Unable to load a SQLite implementation` | Bun has no `node:sqlite` and the `bun:sqlite` fallback failed; check `bun --version` (≥ 1.3). |
| `Failed to load extension …: No such built-in module: node:sqlite` | Extensions are executed by `jiti` outside the bundled server, so the `node:sqlite` alias does not reach them. Extensions that import `node:sqlite` (e.g. via `@aiderdesk/tree-sitter-utils`) cannot run on Bun yet; disable them or open that project in the full build. |
| `Failed to start server. Is port 23456 in use?` | Another instance is running; set `AIDER_DESK_PORT`. |
| `[NetworkManager] Failed to clear proxy` | Harmless under Bun (undici global-dispatcher difference); only matters if you use a proxy. |
| Agent code search fails | The lite profile does not install `probe` (removed from `postinstall`). Run `npm run download:probe` to fetch it into `resources/<platform>/probe`; the tools return a clear "binary not found" message until then. |
| Install fails with `CACError: Unknown option `--workspace`` (or spawns the Electron build) | Bun rewrites `npm` → `bun` inside scripts and ignores npm's `--workspace`. `build:extensions` uses `cd packages/extensions && npm run build`; use Bun ≥ 1.3. |
| `patch-package` fails: `Failed to apply patch for package …` | A stale `node_modules` from a previous install already has the patch applied. Run `rm -rf node_modules && bun install`. |
| `typecheck` fails with SDK type drift (e.g. a value of type `interrupted` not assignable to `FinishReason \| null`) | `node_modules` is left over from the previous version. Run `npm run install:lite` after every upstream bump — 0.93.0 pins `ai` 7.0.176, and a `node_modules` left from 0.91.0 (7.0.157) keeps the older `FinishReason` union and extension event types. |

---

## Optional next steps

- **Attribute per-prompt retained memory** — a 100-char-text soak still retains ~0.45 MB heap/prompt; candidates are the log buffer, `context.json`/undo snapshot copies (`[...this.messages]`) and the TPS counter's per-message map. Needs a `--heap-prof` pass before changing runtime behaviour.
- **Skip redundant task-state generation** — every prompt triggers a second `generateText` call to classify task state (2 requests/prompt in the soak). Consider skipping when the stop reason already determines the state.
- **Lazy-load `@ai-sdk/mcp`** — `mcp-manager.ts` still imports it at module load
  (~0.9 MB package) even when no MCP server is configured.
- **Split the icon pack asset per pack** — the lazy `assets/icon-packs-<hash>.js` is
  28.65 MB raw / ~8.4 MB gzip because it carries all 22 packs (`gi` and `si` are ~60 %).
  Loading only the pack named by an icon's prefix (e.g. `Fa*` → `fa`) would cut that; it
  needs a lazy registry because extensions read `props.icons` synchronously.
- **Remove Electron entirely** — delete `src/main/index.ts`, `ipc-handlers.ts`,
  `window-manager.ts`, `progress-window.ts`, `src/preload/`, `electron.vite.config.ts`,
  `electron-builder.yml` and the Electron dev dependencies.
- **Shrink the renderer bundle further** — the main SPA chunk is 5.63 MB now (was 20 MB);
  what is left is CodeMirror, zod, the markdown pipeline and radix/popper, with no single
  >1 MB static outlier.