# Verification report

## Version 0.2.9

### Implemented in this update
- Five-role planning orchestration: Planner runs first; Architect, Independent Reviewer and Security Reviewer run concurrently; Integration Lead synthesizes the results.
- Per-role model-name overrides. All roles share the configured provider endpoint and API key; blank overrides use the default configured model.
- Project workflow memory records role/model routing and the coordination sequence.

### Checks performed in this environment
- `npm run test:all`: 23 tests passed, 0 failed.
- Electron main/preload and library JavaScript syntax checks passed.
- TypeScript transpile syntax check for `src/ui/App.tsx`: 0 syntax diagnostics.
- Full TypeScript typecheck / Vite production build: not verified; dependencies are not installed in this environment.
- Real provider calls and real independent coding-engine execution: not verified.
- Windows installer build and Windows runtime: not verified.

### Important limitations
- This is a lightweight in-app coordinator for provider chat calls. It is not LangGraph or Deep Agents integration.
- The three parallel specialists are separate role prompts/calls, not separate autonomous agents with independent tool access.
- Per-role routing changes the model name only; provider URL and credentials remain shared.
- Planning and review do not modify project source files. A coding engine must still be launched separately after the user reviews and approves the plan.

## 0.3.0 update
- Added bounded change detection between original project and isolated agent workspace.
- Added independent provider-backed code and security reviews after the coding/verification/repair loop.
- Reviewer and security reviewer can use separate model overrides; both default to the configured provider model.
- Review output is saved in the isolated workspace at `.prometheus/reviews/independent-review.json` and shown in the activity log.
- Reviews are advisory, do not alter source code, and do not change test pass/fail status.
- Review context excludes common secrets, dependency/build folders, symlinks, binary files and files over 1 MB; each file and total context are bounded.
- Added tests for added/modified/deleted file detection, secret/dependency exclusion and review prompt construction.


## 0.3.1 — persistent visual text editing

### Implemented
- Added source text search across supported source files (TS/TSX/JS/JSX/Vue/Svelte/HTML), excluding dependency/build/metadata folders, symlinks and files over 1 MB.
- Added guarded exact-match replacement. An edit is accepted only if the old text occurs exactly once in the selected source file; missing or repeated text is rejected.
- Added per-source-file backups (maximum 30) and undo/restore.
- Connected the selected preview element's visible text to the source search/edit panel.
- Existing persistent stylesheet editing remains available.

### Checks performed
- `node --test test/*.test.cjs`: 31 passed, 0 failed.
- `npm run lint`: passed (Electron main/preload and library syntax checks).
- `src/ui/App.tsx` TypeScript/JSX transpile syntax check: see current environment check below.
- ZIP integrity: verified after packaging.

### Limitations
- No framework compiler/source maps; exact visible text must appear literally in a supported source file.
- Duplicate text in a file is deliberately blocked rather than guessed.
- Drag/drop layout reorder still affects preview DOM only; it is not persisted to source.
- Full TypeScript typecheck, Vite production build, Electron GUI runtime and Windows installer were not verified in this environment because project dependencies are not installed here.


## 0.3.2 — persistent static-HTML layout reordering

### Implemented
- Added a guarded HTML source reordering routine for direct sibling elements with distinct, unique `id` attributes.
- Drag-and-drop in the same-origin preview now attempts to persist the order into the source file. The main process scans eligible `.html` / `.htm` files and writes only when exactly one candidate safely matches.
- Refuses ambiguous matches, duplicate IDs, different parents, malformed nesting, and meaningful text between sibling elements. JSX/TSX/Vue/Svelte are not rewritten.
- Saves the prior source under `.prometheus/visual-history/source/`, retains up to 30 backups per file, and exposes an **Undo last layout save** action.

### Checks performed in this environment
- `npm run test:all`: 36 tests passed, 0 failed.
- Electron main/preload and library JavaScript syntax checks: passed.
- TypeScript transpile syntax check for `src/ui/App.tsx`: 0 syntax diagnostics.
- ZIP integrity: verified after packaging.
- Full TypeScript typecheck / Vite production build: not verified; project dependencies are not installed in this environment.
- Electron GUI interaction and Windows installer/runtime: not verified.

### Limitations
- Persistent drag/drop currently supports static HTML only and requires both elements to have unique IDs and share the same direct parent.
- Framework-aware component source mapping and JSX/TSX/Vue/Svelte layout editing remain future work.
- If the preview changes but the source cannot be matched safely, the UI reports that the change is temporary and does not modify source.


## 0.3.3 — persistent React JSX/TSX layout reordering

### Implemented
- Extended the guarded layout reorder path to scan `.jsx` and `.tsx` source files in addition to `.html` / `.htm`.
- Added a conservative JSX tag/parent scanner that preserves nested markup and attributes, supports self-closing elements and fragment parents, and reorders only direct sibling elements with unique literal `id` attributes.
- JSX edits are refused when the selected siblings are separated by text, expressions or comments; when JSX nesting is malformed/ambiguous; or when more than one source file matches.
- Existing per-file source backups and Undo last layout save are reused.
- Updated Visual Studio labels and documentation to distinguish supported HTML/JSX/TSX from unsupported Vue/Svelte and complex JSX cases.

### Checks performed in this environment
- `npm run test:all`: 42 passed, 0 failed; lint/syntax checks passed.
- TypeScript `transpileModule` check for `src/ui/App.tsx`: 0 syntax diagnostics.
- `npm run build`: blocked because React, React DOM, `react/jsx-runtime`, and `lucide-react` dependencies are not installed in this environment. This is not a successful production build or full typecheck.
- Electron GUI interaction and Windows installer/runtime were not verified.
- ZIP integrity checked after packaging.

### Limitations
- The JSX routine is a conservative scanner, not a full TypeScript/JSX parser or compiler-backed AST transform. It may refuse valid but complex TSX files (for example, generic JSX-like syntax) rather than edit them.
- Only direct sibling reordering with unique literal IDs is supported. Dynamic IDs, Vue/Svelte, conditional-expression children, meaningful text between siblings, comment-separated children, arbitrary prop editing and framework source maps remain unsupported.
- The app still requires a same-origin preview for DOM selection and drag/drop.


## 0.3.4 — Vue/Svelte layout support and persistent element properties

### Implemented
- Extended the conservative HTML-like sibling reorder routine to `.vue` and `.svelte` source files. Vue `<template>` markup and Svelte markup can be reordered when the selected elements have unique literal IDs, are direct siblings, and contain only whitespace between nodes. Script/style contents are not rewritten by the reorder scanner.
- Added persistent source attribute editing for `class`/`className`, `title`, `alt`, `role`, `aria-*` and `data-*` attributes. Existing literal attributes can be replaced and missing supported attributes can be added.
- Attribute edits are limited to a unique literal element ID and one source-file match. Ambiguous, unsupported or unsafe attribute names are rejected.
- Attribute and layout writes reuse the per-file source backup/undo history.
- Added Visual Studio controls for editing supported attributes from a selected live DOM element.

### Checks performed
- `node --test test/*.test.cjs`: 48 passed, 0 failed.
- `npm run lint`: passed.
- TypeScript `transpileModule` syntax check for `src/ui/App.tsx`: 0 syntax diagnostics.
- ZIP integrity: checked after packaging.
- Full `npm run build`: blocked because npm dependencies (React, React DOM, lucide-react and related type packages) are not installed. The full typecheck and Vite production build are therefore unverified.
- Electron GUI interaction, real framework project preview and Windows installer/runtime were not verified in this environment.

### Limitations
- The live component tree is a same-origin DOM tree, not a compiler-backed React/Vue/Svelte component tree. Source matching remains heuristic.
- Persistent property editing is restricted to literal id-targeted class/className, title, alt, role, aria-* and data-* attributes. It does not edit dynamic/bound attributes, arbitrary component props, event handlers, URLs, CSS declarations or framework ASTs.
- Vue/Svelte reordering is conservative and may refuse valid templates containing directives, meaningful text, comments, dynamic IDs or expression-separated children.
- This release does not provide general-purpose visual drag/drop for nested reparenting. Only direct siblings can be reordered.


## 0.3.5 update

### Implemented
- Added `indexFrameworkElements` to index markup tags in supported HTML, React JSX/TSX, Vue and Svelte source files.
- Records source file, line, tag, literal id, detected component owner (when recognizable), framework and mapping classification.
- Marks unique literal IDs as exact source tag mappings; duplicate IDs are blocked; nodes without literal IDs remain non-editable candidates.
- Added a project IPC endpoint and Visual Studio source-index view.
- DOM source mapping now prefers a single unique literal-ID match and reports ambiguous matches rather than presenting them as exact.

### Checks performed
- `npm run test:all`: 51 tests passed, 0 failed.
- Electron main/preload/library JavaScript syntax checks passed.
- TypeScript transpile syntax check for `src/ui/App.tsx`: 0 syntax diagnostics.
- `npm run build`: blocked because React, React DOM, lucide-react and their type declarations are not installed; the environment has no project `node_modules`. This is not a successful production build.
- Windows installer build and Windows runtime remain unverified.

### Limitations
- The index is lexical and conservative, not compiler-generated AST/source maps. It does not resolve dynamic IDs, conditional branches, framework runtime component instances, generated markup or all advanced template syntax.
- Exact mapping means a unique literal ID was found in one source file; it does not prove that the source node is the runtime origin in every build configuration.

## 0.3.6 — nested source component tree and TypeScript AST indexing

### Implemented
- Added the TypeScript compiler API as a production dependency so the packaged Electron application can parse React `.jsx` and `.tsx` source at runtime.
- React JSX/TSX source indexing now uses the TypeScript compiler AST rather than the previous lexical tag scanner. The index includes nested parent/child nodes, intrinsic elements, custom component tags, fragments, component-owner names, literal/expression attribute metadata, exact source offsets and line numbers.
- Unique literal `id` values receive AST-backed source mappings. Duplicate IDs and dynamic/expression-based IDs are explicitly blocked from direct editing.
- Added parser diagnostics so files with JSX syntax errors are identified instead of silently presented as clean.
- Added nested markup trees for HTML, Vue and Svelte using a conservative scanner. These are clearly labelled as scanner-derived; no Vue or Svelte compiler integration is claimed.
- Visual Studio now displays the nested source tree by file and opens the selected source file. The flat framework index and existing guarded editing paths remain available.

### Checks performed
- `node --test test/*.test.cjs`: 55 passed, 0 failed.
- `npm run lint`: passed.
- TypeScript `transpileModule` syntax check for `src/ui/App.tsx`: 0 syntax diagnostics.
- Manual parser fixtures confirmed nested React component structure, literal/dynamic ID handling, duplicate-ID blocking, and HTML/Vue/Svelte nested markup tree behavior.
- ZIP integrity is checked after packaging.
- Full npm production build, Electron GUI interaction, real application preview and Windows installer/runtime are not verified in this environment because the project dependencies are not installed locally.

### Limitations
- Compiler AST indexing is implemented for React JSX/TSX only. HTML, Vue and Svelte use a conservative markup scanner, not their native compilers.
- This is a source component tree, not a runtime React fiber tree or guaranteed production-bundle source map. It does not resolve component instances created by routing, portals, dynamic imports, runtime conditionals or generated code.
- Direct editing remains gated by unique literal IDs and the existing supported source-edit routines. Dynamic IDs, computed props, conditional reparenting and arbitrary component prop transformations are not directly editable.
- Clicking a source-tree entry opens its file; automatic cursor positioning at the AST source offset is not yet implemented.

## Version 0.3.7 — Visual Studio framework/source navigation milestone

### Implemented in source
- Added native Vue single-file-component parsing through `@vue/compiler-sfc` plus `@vue/compiler-dom` template AST traversal.
- Added native Svelte AST parsing through `svelte/compiler`.
- Declared Vue and Svelte compiler packages as application dependencies.
- React JSX/TSX continues to use the TypeScript compiler AST.
- Framework tree entries now carry source line and offset; selecting an entry opens the editor and places the caret at that source offset/line.
- Added a Windows GitHub Actions workflow to install dependencies, run tests, run the production build, build the NSIS installer, verify an installer artifact exists, and upload it.
- When a Vue/Svelte compiler dependency is absent at runtime, the app explicitly labels its tree as a conservative fallback and reports that compiler-backed mapping is unavailable.

### Verification performed in this development environment
- `npm test`: 57 passed, 0 failed.
- `npm run lint`: passed (Node syntax checks).
- `node --check electron/lib/visual.cjs`: passed.
- Dependency installation was attempted but timed out; therefore the newly declared Vue/Svelte compiler APIs could not be executed in this environment.
- `npm run build` was attempted and failed at TypeScript compilation because React, React DOM, lucide-react and their type packages are not installed in this environment. This is an environment/dependency failure; it is not a passing production build.
- The React UI TSX transpile-only syntax check completed with 0 diagnostics using the system TypeScript compiler.
- The Windows NSIS installer was not built here. The new Windows workflow is configured to perform those checks on GitHub Actions, but it has not yet run.

### Remaining limitation / honest status
- The four goals are not all fully verified in this archive. Native Vue/Svelte compiler integration is implemented but awaits dependency-backed execution in CI. Source navigation is implemented using compiler offsets where available and conservative line navigation for fallback trees. The existing safe property editor still edits static literal attributes; arbitrary dynamic expressions/props are identified but are not safely rewritten. Windows build and installer verification are configured in CI but remain pending an actual Windows runner result.


## 0.4.0 verification

- 66 automated tests passed, 0 failed.
- `npm run lint` passed (Node syntax checks).
- ZIP integrity checked after packaging.
- Production build and Windows installer were not verified in this environment.


## 0.4.1 verification

### Implemented
- React JSX/TSX layout moves are gated by TypeScript compiler AST validation of both original and transformed source.
- The selected nodes must map uniquely, the moved node must be under the destination node's parent after the edit, and a recursive subtree fingerprint must remain identical (including expression-valued attributes and descendants).
- Invalid JSX/TSX source and dynamic/duplicate IDs are rejected before persistence.
- HTML, Vue and Svelte retain the 0.4.0 guarded markup-scanner path; this release does not claim compiler-semantic reparenting for those formats.

### Checks performed
- `node --test test/*.test.cjs`: 69 passed, 0 failed.
- `npm run lint`: passed.
- React JSX/TSX AST parsing uses the globally available TypeScript compiler in this test environment.
- Vue and Svelte compiler packages are declared dependencies but were not installed in this environment; no native Vue/Svelte compiler move test is claimed.
- `npm run build`: failed at TypeScript typecheck because React, React DOM, JSX runtime, and Lucide packages are absent from `node_modules`; this is an environment/dependency failure, not a successful build.
- Windows NSIS installer and Windows runtime remain unverified; the repository workflow is configured but has not been run from this session.

## 0.4.2 verification

### Implemented
- Added compiler-gated Vue and Svelte source movement using `@vue/compiler-sfc` + `@vue/compiler-dom` and `svelte/compiler`.
- The proposed source is reparsed/recompiled before it can be returned for persistence; the AST must confirm the moved unique literal-ID node now has the target's parent.
- Dynamic attribute source text is moved as one exact source range, preserving its expressions and nested content.
- Movement across different Vue structural-directive contexts or Svelte if/each/await/key/snippet branches is refused. Ancestor cycles, duplicate IDs, dynamic IDs, malformed source and unavailable compilers fail closed.
- Wired `.vue` and `.svelte` drag/drop IPC to the new compiler-validated movement path. React JSX/TSX continues to use its TypeScript AST validation.

### Checks performed
- `npm test`: 70 passed, 0 failed.
- `npm run lint`: passed (Node syntax checks).
- Vue/Svelte compiler-backed movement could not be executed in this environment because npm dependency installation timed out and those packages are not present in `node_modules`. The added path therefore remains unverified against live compiler packages here.
- Production build and Windows installer remain unverified; no Windows runner was available in this session.


## 0.4.4 verification

### Implemented
- Added `conditionalBranchMoveGuard` for direct sibling branch switches in Svelte `IfBlock`, `EachBlock` and `AwaitBlock` contexts. Nested/unrelated block moves are rejected.
- Added Vue conditional moves only for elements within explicit sibling `<template v-if>`, `<template v-else-if>` and `<template v-else>` branch containers. Adjacent directive elements are rejected because moving them could break Vue's conditional-chain adjacency semantics.
- Added compiler-validated preview generation that returns before/after excerpts and warns that rendering behaviour changes. Preview does not write source.
- Added explicit-approval apply IPC. It checks the preview source SHA-256 to reject stale previews, recomputes the transformation, reparses/recompiles, verifies destination parent/context and exact moved source, then writes a timestamped backup before saving.
- Added UI controls for source/destination IDs, before/after positioning, preview review and explicit approval. Existing undo can restore the previous source.

### Checks performed
- `npm test`: 77 passed, 0 failed.
- `npm run lint`: passed (Electron main/preload and library Node syntax checks).
- React UI TSX transpile syntax check: 0 diagnostics using the system TypeScript compiler.
- Vue/Svelte compiler runtime tests: not executed because `@vue/compiler-sfc`, `@vue/compiler-dom` and `svelte/compiler` are not installed in this environment. The feature fails closed when those dependencies are unavailable.
- Full production build and Windows installer: not verified. A successful Windows workflow run is still required before claiming installer verification.

### Scope and limitations
- Only Vue and Svelte source files with unique static IDs are supported by this approved branch-move workflow.
- Svelte is limited to direct sibling branch pairs within one supported block. Vue is limited to explicit sibling template branch wrappers.
- React JSX/TSX conditional branch moves, nested cross-block movement, automatic branch creation, dynamic IDs, semantic state/prop updates, formatting, and runtime behaviour equivalence are not implemented or claimed.
- A compiler-valid move can intentionally change when an element renders. Users must review the preview, approve the change, then run their own formatter, tests and preview.


## 0.4.5 verification

### Implemented
- React JSX/TSX is now included in the approved conditional branch preview/apply source scan.
- TypeScript compiler AST identifies JSX nodes inside the two direct arms of one ternary conditional or the direct then/else return arms of one if/else statement.
- Only a JSX element that is the complete direct branch root can be moved. The source branch is replaced with `null`; the destination branch is wrapped in a JSX fragment containing both nodes.
- The full moved subtree is copied unchanged. The proposed source must parse without TypeScript JSX diagnostics and the moved element must appear exactly once in the destination branch with an identical source slice.
- Apply still requires explicit approval and the SHA-256 preview guard; the existing timestamped source backup/undo flow is retained.

### Checks performed
- `npm test`: 80 passed, 0 failed.
- `npm run lint`: passed.
- React UI TSX transpile syntax check: 0 diagnostics.
- ZIP integrity: passed.
- Dependency installation timed out; `node_modules` is absent.
- Full TypeScript project build/Vite production build and Windows installer were not verified.

### Scope limitations
- React branch movement is limited to direct branch-root JSX nodes in one ternary or one `if/else` statement. It does not move nested JSX children or synthesize multi-node conditional branches.
- A move intentionally changes render conditions. Prometheus preserves the exact moved JSX source but cannot prove runtime equivalence or automatically migrate component state, hooks, props or effects. Run the project's own tests and preview after approval.

## 0.4.6 Windows build pipeline update (2026-11-27)

- The Windows GitHub Actions workflow now runs on manual dispatch, pull requests, pushes to `main`/`master`, and version tags (`v*`).
- The workflow installs Node.js 22 dependencies, runs `npm run test:all`, builds the Vite/TypeScript production app, creates the NSIS installer, verifies that a `*-Setup.exe` exists, and publishes the installer with a SHA-256 checksum.
- `scripts/build-windows.ps1` now runs tests and syntax checks before the production build and installer packaging.
- `scripts/setup-windows.ps1` uses explicit npm retry and timeout settings.
- Local verification in this environment: `npm test` = 80 passed, 0 failed; `npm run lint` passed; ZIP integrity passed after packaging.
- Dependency installation could not complete in this environment (npm install timed out and `node_modules` was not created). Consequently, the production build and Windows installer have **not** been run or verified here. The Windows workflow must run in the user's GitHub repository or on a Windows machine to produce a real installer artifact.

## 0.4.7 integration verification (2026-11-27)

- Added a real LangGraph StateGraph planning graph with one planner node, three parallel reviewer nodes and an integration node.
- Added Deep Agents execution rooted to an isolated project workspace via `FilesystemBackend({ rootDir, virtualMode: true })`; guarded REA static-analysis and BLA audit/lint tools are exposed, but no shell, BLA harden or deployment tool is supplied.
- Added REA static JS/Electron analysis adapter (`rea-agents analyze-javascript-application ... --json`).
- Added BLA CLI adapter for doctor/audit/lint/harden; harden requires native confirmation and does not use `--apply`.
- Added ARTEX local-console connection and existing JSON report import. This is not an ARTEX scan/task API integration.
- Added persistent HTTP URL monitoring while the desktop process runs and fixed-command deployment adapters with native confirmation.
- Automated checks: 87 tests passed; JavaScript syntax checks passed; TSX transpile syntax diagnostics 0; ZIP integrity passed.
- Not verified: npm dependency installation, runtime execution of LangGraph/Deep Agents, actual REA/BLA CLI runs, live ARTEX integration, deployment provider CLI execution, Vite production build, Windows installer.


## 0.4.8 Dependency Manager verification

Added `electron/lib/dependency-manager.cjs`, dependency inventory/install IPC, a Dependencies navigation section, per-user npm package prefixes for REA/BLA and deployment CLIs, official installer links for manual prerequisites, and managed-binary preference in REA/BLA/deployment adapters. Automated tests cover catalogue classification, Node version gating, local-prefix installation arguments, manual-install refusal, and packaged-core mutation refusal.

This source-only environment can run the Node test suite and syntax checks. It cannot establish actual npm registry availability, install the external packages, run live REA/BLA/ARTEX/deployment actions, or produce a Windows installer. Those remain runtime verification tasks on a machine with network access and the relevant accounts/tools.

## 0.4.9 — Universal Dependency & Tool Installer

### Implemented
- Added a selectable dependency catalogue and sequential **Install selected** batch workflow.
- Added a managed portable Node.js 22.23.4 Windows ZIP installer. It verifies the archive against the published Node.js SHA-256 checksum, extracts under per-user managed storage, verifies `node.exe` and `npm.cmd`, and does not modify system PATH/registry.
- REA and BLA managed npm-prefix installation now uses the managed Node runtime when installed, or a compatible system Node/npm. The REA/BLA execution adapters also add the managed Node directory to the child-process PATH.
- Added Ghidra installation from the official NSA GitHub release asset plus Eclipse Temurin JDK 25 from Adoptium. Prometheus creates a `Launch-Ghidra.bat` wrapper setting the portable Java runtime.
- Added ARTEX source acquisition from `lucasbelem/artex`; when Docker Desktop's engine is running, Prometheus creates a per-install `.env` with a generated PostgreSQL password and starts the local Docker Compose stack. ARTEX's first-run admin setup and model credentials remain user-configured. The install action presents an explicit defensive-use warning.
- Added Docker Desktop and Ollama official installer download/launch flows. Both installers must pass Windows Authenticode status and expected-publisher checks, and launch interactively rather than silently elevating.
- Added managed install flow for Vercel, Netlify, Firebase CLI and Wrangler.
- Added download size limits, redirect limits, HTTPS-only download paths, per-user install roots and post-install checks where executable verification is available.

### Checks performed in this environment
- `npm test`: 94 passed, 0 failed.
- `npm run lint`: passed.
- React UI TSX `transpileModule` syntax check: 0 diagnostics.
- Managed Node install orchestration was tested with mocked download/extraction/runner functions, including version and file verification.
- `node --check` passed for the dependency manager, main process and advanced integration adapter.
- Windows-only real downloads, PowerShell archive extraction, Authenticode validation, Docker Desktop installation, Docker Compose/ARTEX startup and Ghidra/JDK launch were not executable in this Linux environment. These are implemented but not yet end-to-end verified on Windows.
- Full production build and NSIS installer remain unverified because project dependencies were not installed in this environment.

### Known boundaries
- Docker Desktop may require UAC, WSL2 configuration, licence acceptance and a restart; Prometheus deliberately launches its official interactive installer instead of silently installing privileged services.
- ARTEX requires Docker Desktop to be installed and running. It is an AGPL-3.0 security framework; only use it in isolated environments and against targets you own or have explicit written authorization to test. Prometheus installs/starts the service but does not initiate a scan.
- Ollama installation does not download AI models. Models and provider credentials are separate user choices.
- Ghidra/Temurin downloads record hashes; Ghidra's GitHub release digest is checked when the API publishes one. Node uses a pinned official SHA-256. Docker/Ollama installers require valid Authenticode signatures from the expected publisher.
