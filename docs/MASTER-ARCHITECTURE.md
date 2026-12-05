# Prometheus Bricks Coder — Master Architecture

## Product rule
The original desktop product remains the primary interface. Tools and repositories are specialist capabilities behind one controller, not separate applications presented as a cluttered launcher.

## Layers
1. **Experience layer** — Electron + React shell, project workspace, editor, live URL preview, activity log and focused specialist centres.
2. **Control plane** — task/session state, permissions, cancellation, progress, audit events, backups and adapter lifecycle.
3. **Intelligence layer** — provider/model routing, planning, project context, optional LangGraph workflow runtime and specialist agents.
4. **Project understanding** — file inventory, manifests, language/framework hints, dependency inventory, symbol/reference graph (future), API/database relationship graph (future), change impact analysis (future).
5. **Execution layer** — coding engine adapters; isolated Git worktrees or containers are required before production-grade autonomous execution.
6. **Specialist tools** — design skills, business skill, reverse engineering, application study, build hardening and authorized security testing.
7. **Verification and release** — type/lint/unit/integration/E2E/build/security tests, evidence report, staging preview, approval, deployment and rollback.

## Task lifecycle
`intake → inspect → plan → risk/impact review → assign → execute → integrate → test → repair → retest → preview → approve → release`.

The controller should keep one task record with user objective, constraints, protected paths, assumptions, chosen models/engines, delegated subtasks, modified files, commands, test results and final evidence. Agents must not claim success without command/test evidence.

## Instruction adherence
- Preserve the user's explicit functional requirements and protected files.
- Solve ordinary engineering obstacles autonomously within the granted scope.
- When a requirement is technically infeasible, report evidence and offer the closest viable alternatives rather than silently changing the requirement.
- Ask only for consequential decisions, missing credentials, scope expansion, destructive operations or external production actions.
- Provider/model policies and laws cannot be overridden by a Prometheus mode switch.

## Isolation and safety
The current foundation does not yet provide agent sandboxing. Before broad autonomous use, add per-task Git worktrees, filesystem allowlists, process/network controls, secret redaction, command approval policies, timeout/cancel/restart, resource limits and restore points. Security testing must be scoped to owned/authorized systems; destructive testing must use disposable staging/lab environments.

## Integration principles
- Keep upstream projects version-pinned and independently upgradeable.
- Use adapters rather than merging upstream codebases.
- Check each licence and transitive dependency before distribution.
- Detect optional dependencies and guide the user through installation; do not silently install.
- A repository in the registry is not an operational integration.

## Current 0.2.0 scope
Working: preserved foundation project operations, provider chat/planning, CLI detection/launch, static project inventory, basic dev-server preview launcher and UI shells.
Not yet implemented: durable orchestration runtime, semantic memory, multi-agent task protocol, worktree/container isolation, full source graph, skill loader, REA/BLA/ARTEX/Craft Anything runtime adapters, visual DOM inspector, automated test orchestration, deployment monitoring and release automation.
