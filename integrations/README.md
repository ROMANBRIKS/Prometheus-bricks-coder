# Integration boundary

Third-party projects are not copied into the Electron renderer. Each integration should be implemented as an isolated adapter with:

- manifest: identity, version, upstream URL, licence, supported OS/runtime and installation requirements;
- capability declaration: commands, file access, network access and supported workflows;
- lifecycle: detect, configure, start, health-check, stop and uninstall;
- task contract: normalized request, progress events, structured result, logs and cancellation;
- permissions: workspace scope, protected paths, network allowlist and explicit approval for destructive actions;
- verification: adapter tests and upstream-version compatibility checks.

Registry statuses: `planned`, `registry-only`, `cli-detection-and-launch-adapter`, `adapter-tested`, `runtime-verified`. Never promote an integration to a stronger status without evidence.
