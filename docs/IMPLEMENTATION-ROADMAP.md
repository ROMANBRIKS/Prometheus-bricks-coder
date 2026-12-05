# Implementation Roadmap

## Phase 1 — Reliability and safety foundation
Add task persistence, Git detection/worktrees, scoped file operations, command policy, cancellation, crash recovery and automated tests. Preserve current visual design.

## Phase 2 — Intelligence runtime
Integrate LangGraph behind an internal orchestration interface; evaluate Deep Agents for planning/delegation. Persist task state and project summaries locally. Support provider/model selection and fallback policies.

## Phase 3 — Coding engines
Build version-aware adapters for OpenCode, OpenHands, Aider, SWE-agent and Cline. Normalize task input, progress, tool output, changed-file manifests and cancellation. Test each engine against disposable sample projects.

## Phase 4 — Software understanding
Add language-aware parsing, symbol/reference indexing, import graphs, route/API discovery, database schema hints and change-impact tests. Keep scan evidence and confidence levels.

## Phase 5 — Design and business skills
Build reviewed SKILL.md loader, skill permissions, manual invocation and optional per-project automatic hooks. Integrate Taste, Emil Kowalski, Impeccable, Unslop and Founder Skill only after upstream source/licence/version checks.

## Phase 6 — Specialist tools
Create isolated adapters for REA, Craft Anything, BLA and ARTEX. Confirm supported OS/runtime, upstream licence, installation requirements and safe execution. Do not claim tool operation before a test fixture passes.

## Phase 7 — Visual studio
Responsive preview widths, same-origin DOM selection, persistent stylesheet/text editing, and guarded static-HTML sibling reordering with backup/undo are implemented. Remaining: framework-aware source/component mapping, persisted JSX/TSX/Vue/Svelte layout edits, proposed patch diff approval, general property editing and full visual restore. Keep the live runtime preview as the source of truth.

## Phase 8 — Verification, security and release
Automate type checks, lint, unit/integration/E2E, build checks, dependency/security scans and evidence reports. Add authorized scheduled monitoring, staging gates, deployment approval and rollback.

## Phase gates
Every phase must include a working build, repeatable test instructions, known limitations, and a backup/rollback path before it is marked complete.

## 0.2.1 working additions (not a final release)
- Added bounded local diagnostics for JCode, Craft Anything and ARTEX CLI availability. These are diagnostics only; they do not claim a working task protocol.
- Added a BLA doctor runner through `npx bla-agents doctor`, guarded by the upstream Node.js minimum 22.23.4. This does not run hardening or promotion.
- Added an ARTEX JSON report import and local review view. This does not execute ARTEX or validate the report's authenticity.
- Added a reviewed skill importer for the five allowlisted repositories. It copies the first discovered `SKILL.md` folder into the selected project and never overwrites an existing destination. Imported skill content is inactive and must be reviewed before use.
- Added node:test coverage for path containment, BLA Node version gating and the skill repository allowlist.

Still not implemented: JCode/Craft Anything write-capable adapters, BLA hardening workflow, ARTEX test execution, full skill runtime/permissions, LangGraph/Deep Agents orchestration, component tree, DOM-to-source mapping, drag/drop visual editing, and full Windows build verification.


## 0.2.2 visual editing additions
- Persistent source stylesheet editing for CSS-family files with structural validation and bounded per-file version history.
- Responsive preview width controls and a static source component declaration inventory.
- Still not a live DOM tree, DOM click-to-source mapping, drag-and-drop visual designer or complete undo/redo history.

## 0.2.9 — Specialist orchestration update
- Five-role workflow: Planner → parallel Architect / Independent Reviewer / Security Reviewer → Integration Lead.
- Supports per-role model-name overrides while sharing the configured provider endpoint and credentials.
- Stores role routing and coordination order in project workflow memory.
- This remains a provider-backed planning/review pipeline; it does not itself launch independent coding agents or execute source changes.

## 0.3.1 visual editing milestone
- Added exact-match text source search and editing for supported TS/TSX/JS/JSX/Vue/Svelte/HTML files.
- Ambiguous matches are blocked; previous source is backed up and can be restored.

## 0.3.2 visual layout milestone
- Added persistent drag/drop reordering for static HTML sibling elements with unique IDs.
- The app scans HTML files and writes only when one safe source match exists.
- Added source backup and undo for layout saves.
- Framework-aware JSX/TSX/Vue/Svelte reordering and compiler-backed source mapping remain open.


## 0.3.3 visual layout milestone
- Added guarded persistent sibling reordering for common React JSX/TSX source with unique literal IDs, in addition to HTML.
- Complex or ambiguous JSX is refused; no compiler-backed AST mapping is claimed.
- Vue/Svelte and general visual property editing remain open.


## 0.3.4 visual editing milestone
- Extended guarded sibling reorder to Vue single-file component templates and Svelte markup. Script/style blocks are preserved; expression-separated or otherwise ambiguous layouts are refused.
- Added persistent literal attribute editing for class/className, title, alt, role, aria-* and data-* attributes across supported HTML, JSX/TSX, Vue and Svelte markup.
- Attribute changes require a unique literal id and a single unambiguous source file; each write is backed up and undoable.
- Live tree is still a same-origin DOM tree with heuristic source matching, not a compiler-backed framework component tree.


## 0.3.5 visual source mapping milestone
- Added a framework-aware lexical index of markup nodes in HTML, JSX/TSX, Vue and Svelte source files.
- Unique literal IDs map to exact source tag line/file; duplicate IDs are blocked; no-ID nodes remain heuristic candidates.
- Added detected component-owner labels where source declarations are recognizable and surfaced the index in Visual Studio.
- Still outstanding: compiler/AST-backed mapping, dynamic expression resolution, true framework component hierarchy, stable source maps for production bundles, and safe edits to conditional/expression-separated children.

## 0.3.6 visual source-tree milestone
- React JSX/TSX now use the TypeScript compiler AST to produce nested source trees, exact source ranges, component ownership, attribute metadata and parser diagnostics.
- HTML, Vue and Svelte display nested scanner-derived markup trees; native Vue/Svelte compiler integration remains open.
- Direct source editing remains limited to unique literal IDs and the existing guarded editing operations.


### 0.4.0 update

- Implemented guarded cross-parent movement for unique literal-ID elements in HTML and JSX/TSX source. Vue and Svelte markup route through the HTML-like source scanner.
- Ancestor-to-descendant moves are blocked.
- Full framework semantic refactoring, expression/conditional-aware reparenting, and automated formatting are still outstanding.


### 0.4.1 update

- React JSX/TSX movement is now compiler-AST validated on both the original and proposed source.
- The move must preserve the complete subtree fingerprint, including dynamic property expressions and nested mapped children, and produce the expected destination-parent relationship.
- React edits fail closed when TypeScript parser diagnostics are present.
- HTML, Vue and Svelte still use the conservative markup scanner; compiler-semantic validation and full conditional/directive-aware reparenting remain open.

### 0.4.2 update

- Added a compiler-gated Vue/Svelte move path; both original and proposed source must pass native compiler validation.
- Moves preserve the full source range for the selected node, including dynamic attributes and nested content.
- Cross-branch/loop/await/key/slot-like structural contexts are conservatively blocked rather than silently changing runtime behavior.
- React remains TypeScript-AST validated. Full semantic refactoring of conditional blocks, compiler transforms, automatic formatting and broader no-ID component selection remain future work.
- Vue/Svelte implementation awaits dependency-backed test execution because package installation timed out in the development environment.


### 0.4.4 update

- Added approved branch moves for a narrow set of compiler-confirmed Vue/Svelte branch pairs.
- Preview/apply are separate IPC operations; apply requires explicit approval and a source hash matching the preview.
- The proposed file is reparsed/recompiled and validated before a backup-backed write.
- The feature does not claim unrestricted conditional refactoring. React, nested cross-block moves, automatic branch creation, and semantic prop/state repair remain future work.


## 0.4.5 completed
- Added explicit-preview/approval React JSX/TSX conditional branch movement for direct ternary and if/else return arms, with TypeScript AST validation, source hash protection, exact subtree preservation, backup and undo.

## Next verification milestone
- Run dependency installation and `npm run build` on a network-enabled CI runner, then run the existing Windows workflow to build and verify the NSIS installer.
- Expand React branch transformation only after additional fixtures cover nested JSX, fragments, multiple returns, and conditional expressions without weakening the current fail-closed constraints.

## 0.4.7 — core integration adapters
- LangGraph is now used as the actual StateGraph runtime for planning with parallel specialist review branches.
- Deep Agents is wired into the coding workflow using a separate isolated workspace and a root-restricted virtual filesystem backend. It receives REA static-analysis and BLA audit/lint tools; it receives no shell, deployment or BLA harden capability.
- REA static JavaScript/Electron analysis and BLA doctor/audit/lint/harden have direct CLI adapters.
- ARTEX is connected as a local console and report-import workflow only. Full task/API control is not integrated because this release does not establish a supported ARTEX task API contract.
- Background HTTP monitoring persists while the desktop application runs; Vercel, Netlify, Firebase Hosting and Cloudflare Pages deployment adapters require explicit native confirmation.
- Remaining verification gates: install the new npm dependencies, run LangGraph and Deep Agents end-to-end with a tool-calling model, exercise REA/BLA on sample artifacts, connect to a live ARTEX instance, run deployment CLI smoke tests, complete production build and test on Windows.
