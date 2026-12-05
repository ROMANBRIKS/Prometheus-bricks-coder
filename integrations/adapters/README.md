# Local adapter implementation (0.2.4 working build)

This folder documents the adapters actually wired into Electron IPC. It does not bundle third-party tools.

- **JCode:** local command help/detection only (`jcode --help`). The upstream repository/CLI contract still needs confirmation before a project-writing launch adapter can be safely enabled.
- **Craft Anything:** local command help/detection only (`craft-anything --help`). No unverified modification command is invoked.
- **BLA:** guarded doctor command through `npx --yes bla-agents doctor`; it checks the system Node executable against the upstream declared minimum 22.23.4 (not Electron embedded Node). No hardening/promotion is performed by this adapter.
- **ARTEX:** imports a user-selected JSON report for review. It does not run security tests.
- **Design/business skills:** clones only the five allowlisted repositories, locates a `SKILL.md`, copies its containing skill folder into `.prometheus/skills/<id>`, and leaves it inactive for review. Existing destinations are never overwritten.

All commands have timeouts and bounded output. These adapters require the relevant local tools, Git/network access, or npm access at runtime.

- **Visual Studio:** same-origin live DOM tree, heuristic source-location candidate search, and temporary preview-only drag reorder. The DOM tree is not a compiler-generated framework tree; drag operations do not persist source layout.
- **Intelligence:** four sequential provider-backed specialist roles with local workflow metadata memory. This is an in-app orchestrator, not the LangGraph/Deep Agents runtime and not parallel autonomous coding agents.
