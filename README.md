# Prometheus Bricks Coder 0.4.9 — Universal Dependency & Tool Installer

A Windows-oriented Electron + React desktop workstation for project planning, AI-assisted implementation, visual editing, reverse-engineering workflows, release protection, security-console handoff, website monitoring and deployment.

## 0.4.9 — Universal Dependency & Tool Installer

The Dependency Manager now provides a selectable installer catalogue and an **Install selected** batch workflow. On supported Windows 10/11 x64 and ARM64 systems:

- Node.js 22.23.4 is downloaded from the official Node.js release archive as a portable ZIP, checked against the official SHA-256 value, extracted into the per-user Prometheus managed-tools folder, and verified by executing `node.exe` and `npm.cmd`. It does not modify the machine PATH or registry.
- REA (`rea-agents`) and BLA (`bla-agents`) are installed into isolated per-user npm prefixes using the managed Node runtime when present, or a compatible system Node/npm otherwise. The REA/BLA adapters also use the managed Node runtime path when installed.
- Ghidra is downloaded from the official NSA GitHub release asset. A portable Eclipse Temurin JDK 25 is downloaded through Adoptium; Prometheus creates a launcher wrapper that points Ghidra at that JDK. Ghidra's own release archive and Java runtime are separate large downloads.
- ARTEX source is downloaded from `lucasbelem/artex`. With Docker Desktop and a running Docker Compose engine, Prometheus creates a local `.env` with a generated PostgreSQL password and starts the official Compose stack. First-run ARTEX administrator setup and LLM credentials are still completed by the user. ARTEX is AGPL-3.0 and is restricted to authorized defensive testing in isolated environments; its scan workflows are not automatically started by Prometheus.
- Docker Desktop and Ollama use their official Windows installers. Prometheus downloads the installer, verifies its Authenticode signature, and launches it interactively. UAC, licence acceptance, WSL2 setup, or a restart may be required. These system-level installers are not silently elevated.
- Vercel, Netlify, Firebase and Wrangler CLIs remain managed npm installations; account login and project authorization are separate.
- Checkboxes let the user select dependencies, and **Install selected** installs in prerequisite order. The batch stops after launching Docker Desktop/Ollama so the user can finish the interactive setup before continuing.

Managed application files are stored under Electron's per-user `userData/managed-tools` directory. Downloads are made over HTTPS, the Node archive is checked against the published release checksum, and interactive EXE installers must pass Windows Authenticode verification. Ghidra/JDK and ARTEX archive downloads record SHA-256 digests in the installation result where available; they are not independently signature-verified by this release.

### 0.4.9 verification status

- `npm test`: 93 passed, 0 failed.
- `npm run lint`: passed.
- React UI TSX transpilation: zero syntax diagnostics using the environment's TypeScript compiler.
- Windows-only download/extraction/installer workflows were **not executed in this Linux build environment**. Actual Node/Ghidra/JDK/Docker/Ollama downloads, Docker Compose startup, ARTEX first-run setup, and Windows installer signature checks still require a Windows machine with internet access. No claim is made that these external tools were installed or launched during this build.
- Full Vite/Electron production build and NSIS installer remain unverified because project dependencies were not installed in this environment.

## Integration capabilities carried forward from 0.4.7

This release adds real runtime adapters and workflow entry points, but does **not** claim that every external tool has been installed or exercised in this build environment.

### Working in the application source
- Project explorer/editor, source backups, ZIP export, OpenAI-compatible provider and Ollama discovery.
- LangGraph `StateGraph` planning: Planner → parallel Architect / Independent Reviewer / Security Reviewer → Integration Lead.
- Deep Agents execution against a separate project copy using a project-rooted `FilesystemBackend` with virtual path restrictions. The agent receives guarded REA static-analysis and BLA audit/lint tools. No shell, BLA harden or deployment tool is exposed to the Deep Agent. Prometheus then runs its own verification and review stages.
- REA static JavaScript/Electron application analysis through the official `rea-agents` CLI; JSON evidence is saved under `.prometheus/reports/`.
- BLA `doctor`, `audit`, `lint` and non-in-place `harden` through the official `bla-agents` CLI. Hardening requires a native confirmation dialog and Prometheus never passes `--apply`.
- ARTEX local-console connection and existing JSON report import. ARTEX remains a separate application with its own database, model configuration and target-scope controls; Prometheus does not launch its autonomous scan/exploitation workflows.
- Persistent HTTP website health monitoring while the desktop application is running.
- Explicit-approval deployment adapters for Vercel, Netlify, Firebase Hosting and Cloudflare Pages.
- Existing visual editor, guarded framework-aware source editing, backups and undo.

### External prerequisites / limits
- Run `npm install` in the application folder to install LangGraph, Deep Agents, Zod and their model adapter. Deep Agents requires a tool-calling model; not every local Ollama model supports tool calling.
- REA and BLA are installed into the per-user managed npm prefixes by the Dependency Manager and can use the Prometheus-managed Node 22.23.4 runtime. Native REA analysis additionally requires a compatible Ghidra/Hopper/IDA provider; Android analysis has separate tool prerequisites.
- ARTEX can be installed and started through the Dependency Manager using Docker Compose. Prometheus still connects to its local web console and imports reports; it is not a full ARTEX task/MCP API adapter.
- Monitoring runs on the desktop and stops when Prometheus exits; it is not an always-on cloud monitoring service.
- Deployment CLIs can be installed into managed storage; provider authentication, project settings and build configuration remain the user's responsibility. Deployments are live actions and require a native confirmation dialog.
- The production dependency install, LangGraph/Deep Agents end-to-end execution, live REA/BLA commands, live ARTEX session, provider deployments, production build and Windows installer were not verified in this environment.

## Requirements
- Windows 10/11 64-bit
- Node.js 20+ for the desktop app dependencies; Node.js 22.23.4+ recommended/required for REA and BLA CLI actions
- npm and Git recommended
- Optional: Ollama (can be launched from the Dependency Manager) plus a downloaded model with tool-calling support for Deep Agents
- Optional deployment CLIs: installable from the Dependency Manager (`vercel`, `netlify`, `firebase`, `wrangler`)
- Optional REA native providers: managed Ghidra installation or existing Hopper/IDA, depending on platform and target

## Run from source
1. Extract this ZIP to a writable folder.
2. Open PowerShell in `Prometheus_Bricks_Coder`.
3. Run `npm install`.
4. Run `npm run dev`.

## Build Windows installer
Run `npm install` then `npm run dist:win`. The installer output is placed in `release/`. The installer has not been built or Windows-tested as part of this generated archive; build it on a Windows machine with dependencies installed.

## 0.3.1 — Persistent visual text editing
- The preview inspector now captures the selected element's visible text (up to 2,000 characters).
- **Find exact source match** searches supported TS, TSX, JS, JSX, Vue, Svelte and HTML source files while skipping dependency/build folders, `.prometheus`, symlinks and files larger than 1 MB.
- A source candidate is editable only when the exact text occurs once in that file. Missing or ambiguous matches are blocked; Prometheus does not guess which repeated text to change.
- Saving replaces that exact source string and records the previous complete file under `.prometheus/visual-history/source/`. The Visual Studio panel provides **Undo source edit**; up to 30 backups are retained per source file.
- Existing stylesheet edits continue to validate CSS structure and retain their own bounded undo history.
- Drag-and-drop remains preview-only. Framework-aware component mapping, persisted layout reorder, general property-panel editing and full visual diff/restore remain future work.


## 0.3.2 — Persistent static-HTML layout reordering
- Drag-and-drop now attempts to persist the new order into the project source instead of only changing the preview DOM.
- Persistent layout saving is deliberately limited to static `.html` / `.htm` files. Both dragged and target elements must have distinct, unique `id` attributes and be direct sibling elements under the same parent.
- Prometheus scans eligible HTML files and saves only when exactly one file safely matches. It refuses duplicate IDs, ambiguous files, different parents, malformed nesting, meaningful text between sibling elements, or unsupported framework files rather than guessing.
- The previous HTML source is backed up under `.prometheus/visual-history/source/`; **Undo last layout save** restores it. Up to 30 source backups are retained per file.
- JSX/TSX/Vue/Svelte source reordering, framework-aware component mapping, general property editing and full visual diff/restore remain future work.


## 0.3.3 — Persistent React JSX/TSX layout reordering
- Extends persistent drag-and-drop source saving to common React `.jsx` and `.tsx` files, as well as the existing `.html` / `.htm` support.
- Requires unique literal `id="..."` attributes, direct sibling elements and one unambiguous matching source file. Nested JSX attributes and ordinary nested child elements are preserved.
- Supports self-closing JSX elements and fragment parents.
- Refuses expression/comment/text-separated siblings, duplicate IDs, malformed or ambiguous JSX, different parents and multiple candidate files. Refused edits are not written to source.
- Source backups and the existing undo action are retained.
- Vue/Svelte layouts, compiler/source-map-based component mapping, arbitrary component props and full property editing remain unsupported. This is a conservative source scanner, not a full JSX compiler or AST transformation.


## 0.3.5 — framework-aware source index

- Added a project-wide markup source index for HTML, React JSX/TSX, Vue single-file components and Svelte files. It records tag, literal id, line, source file, detected component owner (where a recognizable declaration exists) and mapping confidence.
- Unique literal IDs are marked as exact tag-location mappings. Duplicate IDs are explicitly blocked; elements without literal IDs remain candidate-only and are not marked editable.
- Selecting a preview element with a literal ID now prefers an exact unique source match before falling back to heuristic id/class/tag candidates.
- Visual Studio displays the indexed markup nodes and their source locations.
- This remains a conservative lexical source index, not a compiler-generated AST, symbol graph or guaranteed framework component tree. Dynamic IDs, generated components, conditional branches and advanced template syntax may not map.

## 0.3.6 — nested source component tree

The Visual Studio now builds a nested React JSX/TSX source tree with the TypeScript compiler AST. It records element/component nesting, source offsets and lines, component-owner names, and literal versus expression-based attributes. Duplicate and dynamic IDs are blocked from direct editing. HTML, Vue and Svelte also show nested markup trees, but those are explicitly scanner-derived rather than compiler-backed. The TypeScript compiler is included as a production dependency for the packaged app. See `docs/VERIFICATION-REPORT.md` for test results and remaining limitations.

## Visual Studio compiler/source mapping (0.3.7)

React JSX/TSX indexing uses the TypeScript compiler AST. Vue single-file components use `@vue/compiler-sfc` and `@vue/compiler-dom`; Svelte files use `svelte/compiler`. Tree entries carry source locations, and selecting one opens the file at its source offset. HTML and compiler-unavailable Vue/Svelte projects use a clearly-labelled conservative fallback. Static literal properties remain the only direct attribute edits; arbitrary dynamic expressions are not rewritten automatically.

A Windows GitHub Actions workflow (`.github/workflows/windows-release.yml`) is configured to run tests, build the production app, create the NSIS installer and upload the installer artifact. It must complete successfully on a Windows runner before the installer can be considered verified.


## Version 0.3.8 — Dynamic visual property editing

The Visual Studio can now persist edits to an existing expression-bound property on a uniquely identified JSX/TSX, Vue, or Svelte element. Examples include `disabled={isBusy}` in React/Svelte and `:disabled="isBusy"` in Vue. The editor validates that the replacement is a syntactically valid JavaScript expression, refuses duplicate IDs, refuses literal-to-expression conversion, and blocks event-handler properties. A source backup is created before each successful write.

This is intentionally constrained expression replacement, not a full semantic refactor engine. It does not infer framework state, create new props, edit event handlers, guarantee type correctness, or execute the expression. Run the project's own formatter, type checker, tests, and preview after editing.

## Version 0.3.9

- Added a searchable nested source component tree in Visual Studio. Filter by tag, literal ID, owning component, framework, or file path.
- Filtering preserves matching ancestors so nested matches remain visible in context.
- The framework source-map list uses the same filter text.
- Existing source-navigation, guarded literal/dynamic property editing, backups, and undo behaviour are retained.

### 0.3.9 verification status

- `npm run test:all`: 62 tests passed; JavaScript syntax checks passed.
- React UI TSX transpilation: zero syntax diagnostics using the machine TypeScript compiler.
- Full `npm run build` remains blocked in this environment because React, React DOM, and Lucide dependencies could not be installed (network install timed out).
- The Windows NSIS installer has not been built or verified here. The Windows GitHub Actions workflow remains the intended Windows build/installer verification path.


## Version 0.4.0 — Persistent cross-parent visual movement

The Visual Studio drag editor can now move a uniquely identified element into the destination parent of another uniquely identified element, in addition to supported sibling reordering. This is implemented for guarded HTML and JSX/TSX source ranges; Vue and Svelte single-file markup use the guarded markup scanner. Moves are refused when IDs are ambiguous, source ranges are malformed, or the move would place an ancestor inside its descendant. A source backup is created by the existing persistence handler before writing. Formatting around a moved node may need manual cleanup.


## Version 0.4.1 — AST-validated React component movement

- React JSX/TSX layout moves now require a clean TypeScript compiler parse before and after the edit.
- The moved node must still exist exactly once, end up under the expected destination parent, and retain an identical subtree fingerprint (tag/component kind, all attribute values including expressions, and nested children).
- Dynamic descendants and expression-valued attributes are moved as an unchanged source range; they are not evaluated or rewritten.
- Malformed source, dynamic IDs, duplicate IDs, unexpected parent relationships, or any subtree change are rejected before the source persistence layer writes a backup or modifies the file.
- HTML, Vue and Svelte continue to use the conservative markup scanner; native compiler-semantic validation for those formats is not claimed in this release.

## Version 0.4.2 — compiler-gated Vue and Svelte visual movement

- Vue `.vue` and Svelte `.svelte` source moves now use native framework compiler APIs to parse/validate both the original and proposed source before a change is eligible for persistence.
- Unique static `id` values are required. Dynamic attributes, nested markup and component source ranges are moved intact.
- Moves across different Vue structural-directive contexts and Svelte conditional/each/await/key/snippet branches are rejected to avoid changing runtime semantics.
- React JSX/TSX continues to use TypeScript AST validation. HTML retains its guarded markup path.
- Compiler packages are declared in `package.json`; if they are not installed, Vue/Svelte source moves fail closed instead of silently falling back to scanner-based writes.

Verification in the current environment: 70 automated tests passed and Node syntax lint passed. Native Vue/Svelte compiler execution, the production build and the Windows installer could not be verified because dependency installation timed out; those checks remain pending in a dependency-enabled/Windows environment.


## 0.4.3 — Conditional-branch-safe visual editing

- Vue/Svelte cross-parent movement now explicitly checks that source and destination resolve to the exact same compiler-derived rendering context.
- Moves inside one conditional branch or loop iteration are allowed when the native compiler AST confirms the context; moves across `if/else`, loop, await, slot, or keyed-block boundaries are refused.
- After transformation, the source is reparsed and the destination parent, rendering context, and exact moved source subtree are verified.
- Exact subtree preservation protects directives, event handlers, slots, nested blocks, and dynamic expressions from accidental rewriting.
- The feature fails closed when compiler dependencies or reliable source ranges are unavailable.

Verification note: Vue/Svelte end-to-end compiler movement tests require installing the declared npm dependencies. Unit tests for the branch guard and source-subtree preservation do not require those packages.


## 0.4.4 — approved conditional-branch visual editing

- Added a two-stage conditional branch move workflow for Vue and Svelte source: preview first, explicit user approval second. No source write occurs during preview.
- Svelte supports a direct move between the two branches of the same `if` block, the body/else branches of the same `each` block, or pending/then/catch branches of the same `await` block. Moves across nested or unrelated blocks are refused.
- Vue support is deliberately limited to elements inside explicit sibling `<template v-if>`, `<template v-else-if>` or `<template v-else>` branch containers. Adjacent `v-if`/`v-else` elements are not rewritten.
- The preview shows the source context, destination context, framework parser, source excerpts before/after, and a warning that rendering conditions change.
- Applying requires an explicit approval flag and a source SHA-256 match from the preview. If the file changed after preview, the write is rejected and the user must generate a new preview.
- The proposed source is reparsed/recompiled and the moved element's destination parent, rendering context and exact source subtree are checked before writing. A timestamped backup is saved; existing source undo can restore it.
- Current scope: Vue and Svelte only, with unique static IDs. React conditional branch rewriting, arbitrary branch synthesis, moving across nested blocks, and semantic state/prop refactoring remain unsupported.

### 0.4.4 verification status

- `npm test`: 77 passed, 0 failed.
- `npm run lint`: Node syntax checks passed.
- React UI TSX transpile syntax check: to be recorded in the release verification report.
- Native Vue/Svelte compiler-backed end-to-end preview/apply tests require the declared framework dependencies. Those packages are not installed in this environment, so compiler runtime execution and the production build remain unverified here.
- Windows NSIS installer has not been built in this environment. The existing Windows Actions workflow remains the path for a real Windows build and installer check.


## 0.4.5 — compiler-validated React conditional branch editing

- Extended the two-stage conditional-branch preview/approval workflow to React JSX and TSX using the TypeScript compiler AST.
- Supports moving a unique-ID JSX root from one direct arm of the same ternary conditional or the direct `then`/`else` return of the same `if/else` statement into the opposite arm.
- The original branch root is replaced with `null`; the destination branch is wrapped in a JSX fragment so both the moved node and destination node remain valid JSX siblings.
- The moved JSX subtree is copied as an exact source slice, preserving nested content, dynamic props, handlers and formatting inside the moved subtree.
- The proposed source is reparsed by TypeScript; the moved node must resolve exactly once in the destination branch and retain its exact source text.
- Preview remains read-only. Apply requires explicit approval and the source SHA-256 captured during preview; a timestamped backup is created before saving.
- Refuses nested JSX moves, multi-node conditional branch synthesis, unrelated conditions, malformed JSX, dynamic/duplicate IDs, and ambiguous source-file matches. This is intentionally narrow: it does not refactor React state, props, effects or conditional expressions.

### 0.4.5 verification status

- `npm test`: 80 passed, 0 failed.
- `npm run lint`: passed (Node syntax checks).
- React UI TSX transpile syntax check: 0 diagnostics using the installed TypeScript compiler.
- ZIP integrity: verified after packaging.
- `npm install --no-audit --no-fund --ignore-scripts`: timed out; project dependencies remain unavailable.
- Full production build and Windows NSIS installer: not verified. The Windows GitHub Actions workflow remains the route to an actual Windows build and installer artifact.

## 0.4.7 — Core integration adapters (2026-11-27)

### LangGraph and Deep Agents
- Added `@langchain/langgraph`, `deepagents`, `@langchain/openai`, `@langchain/core`, and `langchain` runtime dependencies.
- The planning workflow now executes a real LangGraph `StateGraph`: Planner → parallel Architect / Independent Reviewer / Security Reviewer branches → Integration Lead. It uses the configured OpenAI-compatible endpoint and records workflow history under `.prometheus/memory/`.
- Added a Deep Agents execution path. It creates a separate copy of the selected project and gives Deep Agents a `FilesystemBackend` rooted to that workspace with `virtualMode: true`. No shell or deployment tool is supplied to Deep Agents. Prometheus runs its existing verification stage and independent code/security review after the agent returns. The original project is not auto-merged.
- Deep Agents requires a tool-calling model endpoint. Local Ollama models vary in tool-calling support; a model that cannot call tools will fail at runtime.

### REA
- Added a real `rea-agents` CLI adapter for static JavaScript/Electron application analysis using `analyze-javascript-application <target> --json`.
- Analysis runs locally and saves the JSON evidence/report under `.prometheus/reports/`.
- This adapter is not a complete wrapper for every REA provider. Native decompilation, Android/JADX, Ghidra/Hopper/IDA and runtime instrumentation require their own tools, providers and platform prerequisites. REA does not promise recovery of original source code.

### BLA
- Added official `bla-agents` CLI adapters for `doctor`, `audit`, `lint`, and `harden`.
- `harden` requires a native confirmation dialog and deliberately does not pass `--apply`; BLA's separate `.bla-hardened` output is produced without replacing the original build. BLA's harden pipeline itself runs its audit/protect/verify stages.
- BLA requires system Node.js 22.23.4 or newer. Prometheus checks the system Node executable, not Electron's embedded Node runtime.

### ARTEX
- Added a local ARTEX console connection check and launch action, plus existing JSON report import into Prometheus.
- **Scope limitation:** ARTEX is a separate autonomous penetration-testing application with its own backend, database and model configuration. This release does not embed ARTEX, invoke its task API, or launch scans from Prometheus. Run ARTEX separately and restrict its own scope to assets you own or have written authorization to test. Prometheus does not trigger exploitation or data-exfiltration workflows.
- The selected upstream/fork declares AGPL-3.0; it is not copied into this project.

### Background monitoring and deployments
- Added persistent URL monitors stored in the app's user-data directory. While Prometheus is running, it performs scheduled HTTP GET checks (30–3600 second interval), records status/latency history, and emits monitor events in the activity log. It is not a 24/7 cloud monitor; checks stop when the desktop app exits.
- Added explicit-approval CLI adapters for Vercel, Netlify, Firebase Hosting and Cloudflare Pages. The provider CLI must be installed and authenticated separately. A native confirmation dialog appears before any production deployment. Cloudflare Pages expects an existing `dist/` folder.
- These adapters run fixed provider commands; provider project configuration, secrets, build settings, custom domains and deployment rollback still belong to the provider CLI/account.

### Verification for 0.4.7
- `npm run test:all`: **87 tests passed, 0 failed**.
- Electron and library JavaScript syntax checks passed.
- React UI TSX transpile syntax check: **0 diagnostics**.
- ZIP integrity verified after packaging.
- Dependencies could not be installed in this environment, so the LangGraph and Deep Agents runtime graph/agent were not executed end-to-end. REA/BLA CLIs were not downloaded or run. ARTEX was not connected to a live instance. Deployment CLIs were not run. Production Vite build and Windows installer remain unverified.


## Dependency & Integration Manager (0.4.8)

The desktop application now includes a Dependency & Integration Manager. It detects the system Node/npm runtime, checks whether core packages are present, checks managed CLI packages, and offers explicit installation actions. REA, BLA, Vercel, Netlify, Firebase and Wrangler are installed into a per-user Prometheus-managed tools directory (not globally). The REA/BLA/deployment adapters prefer these managed CLI binaries when present and retain their existing `npx`/PATH fallback behaviour.

Node.js, Ollama, ARTEX and Ghidra are treated as separately installed prerequisites and have official download links. ARTEX is not silently downloaded or installed because it is a separate application with its own setup requirements. Ollama models are never downloaded automatically. AI provider credentials and hosting account logins remain user-configured.

Safety boundaries: installs require an explicit user action; npm installs use a managed prefix; no admin elevation, automatic PATH changes, provider login, model downloads or production deployment is performed by dependency setup. Core dependencies can be installed from a source checkout; an already packaged desktop app treats core dependencies as installer-managed and refuses in-place npm mutation.
