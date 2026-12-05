# Prometheus Bricks Coder 0.5.0 Intelligence Architecture

## Purpose

Prometheus remains the existing Electron + React application. The 0.5.0 slice adds a central Intelligence Engine, normalized agent contracts, model/profile management, and a renderer management centre without replacing the project explorer, visual editor, backups, undo, dependency manager, deployment adapters, security approvals, or existing AI-provider configuration.

## Core layers

- `electron/lib/agent-contract.cjs` defines normalized task and result envelopes and the allowed task lifecycle states.
- `electron/lib/intelligence-engine.cjs` owns durable task state, lifecycle transitions, bounded event history, result recording, and aggregate status counts. State is stored in the Electron user-data directory as `intelligence-state.json`.
- `electron/lib/model-manager.cjs` stores non-secret model profiles and role assignments in `model-profiles.json`. Credentials are kept separately through Electron `safeStorage` when available and are never included in profile JSON.
- `electron/main.cjs` owns the controller instances and exposes narrowly scoped IPC handlers. Existing LangGraph, Deep Agents, and coding-engine operations report lifecycle transitions through the controller while retaining their existing isolated workspace and approval paths.
- `electron/lib/optional-integrations.cjs` provides real availability checks and bounded operations for the optional external projects. It does not report an EGM review as independent unless a configured harness command is actually launched.
- `electron/preload.cjs` exposes the secure bridge; `src/ui/App.tsx` displays controller counts, profiles, assignments, and optional integration status.

## Lifecycle

The supported states are `queued`, `planning`, `awaiting-approval`, `assigned`, `running`, `verifying`, `repairing`, `reviewing`, `completed`, `failed`, and `cancelled`. A task is normalized before persistence. Results are normalized before they are attached to a task. Terminal states clear the active task, while each transition and result emits a durable `intelligence:event` event.

## Staged capability strategy

### Stage 1: native Prometheus controller (implemented)

Prometheus owns coordination and provides the common task/result contract. Existing backends remain selectable capabilities rather than becoming independent controllers.

### Stage 2: Elephant-Goldfish-style planning/review (adapter implemented)

Prometheus can create Markdown design artifacts inside the selected project and invoke a configured EGM-compatible harness command against an existing document. If no such command is configured, the adapter returns `supported: false` and `freshContext: false`; it never simulates independent review. EGM remains an optional Apache-2.0 plugin/workflow and is not treated as a model or required runtime dependency.

### Stage 3: DeepSeek Harness (optional detection/launch adapter implemented)

Prometheus detects the `dsh` command and can launch `dsh web --no-open` in the selected project workspace. Because the official project is a developer preview and the verified interface is a web launcher rather than a stable task/result API, Prometheus does not claim native task submission or synchronization.

### Stage 4: Heretic (optional model laboratory adapter implemented)

Prometheus detects the `heretic` command and can launch an explicitly approved experiment with output under `.prometheus/heretic-output` or another project-contained directory. It requires a model identifier and never changes the active Intelligence Engine model profile. Heretic is an archived AGPL-3.0 Python/PyTorch model-modification tool, not an agent orchestrator, and remains isolated from normal coding workflows.

## Security and compatibility rules

- IPC remains preload-mediated; renderer code does not receive filesystem or shell access.
- Credentials are separated from non-secret model metadata.
- Existing approval gates remain authoritative for BLA hardening, deployments, source edits, and protected files.
- Optional integrations must fail closed and must not be required for the existing Prometheus features to start.
- No adapter may silently write outside the selected project or isolated workspace.
- Heretic processing requires explicit approval. DeepSeek launch is optional and bounded to the selected workspace. EGM review requires a real fresh-context-capable harness.

## Validation performed

- Node test suite: 97 passing tests before the optional adapter slice; optional adapter tests are added for the next validation run.
- Electron backend syntax lint: passed before the optional adapter slice; the new adapter is included in the next lint run.
- TypeScript/Vite production build: passed after dependencies were installed and the BLA declaration was corrected to allow its existing optional approval argument.

## Verified external references

The implementation boundaries follow the official repositories: [Elephant-Goldfish Model](https://github.com/google/elephant-goldfish-model), its [harness documentation](https://github.com/google/elephant-goldfish-model/blob/main/docs/harnesses.md), [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness), and [Heretic](https://github.com/p-e-w/heretic). Their current documentation identifies EGM fresh-context reviewers, DeepSeek Harness as a developer preview, and Heretic as archived and AGPL-3.0.
