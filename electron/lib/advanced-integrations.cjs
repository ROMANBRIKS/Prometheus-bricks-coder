'use strict';
const fs = require('fs');
const path = require('path');
const os = require('os');
const crypto = require('crypto');
const { spawn } = require('child_process');

function inside(root, candidate) {
  const base = fs.realpathSync(path.resolve(root));
  const lexicalTarget = path.resolve(candidate);
  let cursor = lexicalTarget; const tail = [];
  while (!fs.existsSync(cursor)) { const parent = path.dirname(cursor); if (parent === cursor) break; tail.unshift(path.basename(cursor)); cursor = parent; }
  const resolvedParent = fs.realpathSync(cursor);
  const target = path.resolve(resolvedParent, ...tail);
  if (target !== base && !target.startsWith(base + path.sep)) throw new Error('Target must remain inside the selected project; symlinks outside the project are not allowed.');
  return target;
}
function run(command, args, cwd, timeoutMs = 180000, env = process.env) {
  return new Promise(resolve => {
    let output = ''; let settled = false; let child;
    const finish = result => { if (settled) return; settled = true; clearTimeout(timer); resolve({ ...result, output: output.slice(-1200000) }); };
    let timer;
    try { child = spawn(command, args, { cwd, env: { ...env }, windowsHide: true, shell: process.platform === 'win32' && /\.(cmd|bat)$/i.test(command) }); }
    catch (e) { return finish({ ok: false, code: null, error: e.message }); }
    const collect = d => { output += d.toString(); if (output.length > 1500000) output = output.slice(-1200000); };
    child.stdout?.on('data', collect); child.stderr?.on('data', collect);
    child.on('error', e => finish({ ok: false, code: null, error: e.message }));
    child.on('close', code => finish({ ok: code === 0, code }));
    timer = setTimeout(() => { try { child.kill(); } catch {} finish({ ok: false, code: null, timedOut: true, error: 'Process timed out.' }); }, timeoutMs);
  });
}
function npxCommand() { return process.platform === 'win32' ? 'npx.cmd' : 'npx'; }
function managedBin(root, id, bin) { if (!root) return null; const candidate = path.join(root, id, 'node_modules', '.bin', bin + (process.platform === 'win32' ? '.cmd' : '')); return fs.existsSync(candidate) ? candidate : null; }
function nodeVersionAtLeast(actual, required) {
  const a = String(actual).replace(/^v/, '').split('.').map(Number); const r = required.split('.').map(Number);
  if (required === '22.23.4') {
    const floor = a[0] === 22 ? [22,23,4] : a[0] === 24 ? [24,22,1] : a[0] >= 26 ? [26,12,1] : null;
    if (!floor) return false;
    for (let i = 0; i < 3; i++) { if ((a[i] || 0) > floor[i]) return true; if ((a[i] || 0) < floor[i]) return false; }
    return true;
  }
  for (let i = 0; i < 3; i++) { if ((a[i] || 0) > r[i]) return true; if ((a[i] || 0) < r[i]) return false; } return true;
}
async function runtimeCheck(cwd, managedToolsRoot = null) {
  const managedRoot = managedToolsRoot && path.join(managedToolsRoot, 'node', `node-v22.23.4-win-${process.arch === 'arm64' ? 'arm64' : 'x64'}`);
  const managedNode = managedRoot && path.join(managedRoot, 'node.exe');
  const useManaged = !!(managedNode && fs.existsSync(managedNode));
  const env = useManaged ? { ...process.env, PATH: `${managedRoot}${path.delimiter}${process.env.PATH || ''}` } : process.env;
  const r = await run(useManaged ? managedNode : (process.platform === 'win32' ? 'node.exe' : 'node'), ['--version'], cwd, 10000, env);
  const version = r.output.trim().split(/\s+/).pop() || 'unknown';
  return { ...r, version, supported: r.ok && nodeVersionAtLeast(version, '22.23.4'), env, managed: useManaged };
}
function reportPath(project, name) {
  const dir = path.join(project, '.prometheus', 'reports'); fs.mkdirSync(dir, { recursive: true });
  return path.join(dir, `${Date.now()}-${name}.json`);
}
async function runReaStaticAnalysis(project, targetRelative, managedToolsRoot = null) {
  const target = inside(project, path.resolve(project, targetRelative || '.'));
  if (!fs.existsSync(target)) throw new Error('REA target does not exist.');
  if (process.platform === 'win32' && /[&|<>^()%!\"]/.test(target)) throw new Error('Target path contains Windows command-shell metacharacters; move the project to a simpler path before running this CLI.');
  const st = fs.statSync(target);
  if (!(st.isDirectory() || /\.asar$/i.test(target))) throw new Error('REA static application analysis accepts an extracted app directory or ASAR/ZIP artifact.');
  const rt = await runtimeCheck(project, managedToolsRoot); if (!rt.supported) throw new Error(`REA requires a supported recent Node runtime. Detected ${rt.version}; need Node 22.23.4+ or a supported newer release.`);
  const localCli = managedBin(managedToolsRoot, 'rea', 'rea-agents');
  const result = localCli ? await run(localCli, ['analyze-javascript-application', target, '--json'], project, 600000, rt.env) : await run(npxCommand(), ['-y', 'rea-agents@latest', 'analyze-javascript-application', target, '--json'], project, 600000, rt.env);
  const outputFile = reportPath(project, 'rea-static-analysis');
  let parsed = null; try { parsed = JSON.parse(result.output); } catch {}
  fs.writeFileSync(outputFile, JSON.stringify({ integration: 'REA', target: path.relative(project, target), executedAt: new Date().toISOString(), exitCode: result.code, ok: result.ok, result: parsed, rawOutput: parsed ? undefined : result.output }, null, 2));
  return { ...result, target: path.relative(project, target) || '.', reportPath: path.relative(project, outputFile), parsed: !!parsed, note: 'REA static analysis executed locally. Native decompilation and runtime instrumentation require their own provider/tool prerequisites; this command does not recover original source code.' };
}
async function runBla(project, action, targetRelative, approved = false, originalRelative = '', managedToolsRoot = null) {
  const target = inside(project, path.resolve(project, targetRelative || '.'));
  if (!fs.existsSync(target)) throw new Error('BLA target does not exist.');
  if (process.platform === 'win32' && /[&|<>^()%!\"]/.test(target)) throw new Error('Target path contains Windows command-shell metacharacters; move the project to a simpler path before running this CLI.');
  const allowed = ['doctor', 'audit', 'harden', 'verify', 'lint'];
  if (!allowed.includes(action)) throw new Error('Unsupported BLA action.');
  if (['harden', 'verify'].includes(action) && !approved) throw new Error('Explicit user approval is required for BLA hardening/verification.');
  const rt = await runtimeCheck(project, managedToolsRoot); if (!rt.supported) throw new Error(`BLA requires system Node 22.23.4 or newer. Detected ${rt.version}.`);
  let args;
  if (action === 'doctor') args = ['-y', 'bla-agents@latest', 'doctor'];
  else if (action === 'audit') args = ['-y', 'bla-agents@latest', 'audit', target, '--json'];
  else if (action === 'lint') args = ['-y', 'bla-agents@latest', 'lint', target, '--json'];
  else if (action === 'harden') args = ['-y', 'bla-agents@latest', 'harden', target]; // default writes to a separate hardened output; never pass --apply
  else { if (!originalRelative) throw new Error('BLA verify requires both the protected artifact path and its original path.'); const original = inside(project, path.resolve(project, originalRelative)); if (!fs.existsSync(original)) throw new Error('Original artifact does not exist.'); args = ['-y', 'bla-agents@latest', 'verify', target, original]; }
  const localCli = managedBin(managedToolsRoot, 'bla', 'bla-agents');
  const result = localCli ? await run(localCli, args.filter((x, i) => !(x === '-y' || x === 'bla-agents@latest')), project, 600000, rt.env) : await run(npxCommand(), args, project, 600000, rt.env);
  let savedReport = null;
  if (['audit', 'lint'].includes(action)) { savedReport = reportPath(project, `bla-${action}`); fs.writeFileSync(savedReport, JSON.stringify({ integration: 'BLA', action, target: path.relative(project, target), executedAt: new Date().toISOString(), ok: result.ok, exitCode: result.code, output: result.output }, null, 2)); }
  return { ...result, action, target: path.relative(project, target) || '.', reportPath: savedReport ? path.relative(project, savedReport) : null, note: action === 'harden' ? 'BLA harden was run without --apply; source artifacts are not overwritten by Prometheus. Review the generated output and run your project tests before release.' : 'BLA CLI action completed; inspect the output and report before release.' };
}
async function connectArtex(baseUrl) {
  const u = new URL(String(baseUrl || 'http://127.0.0.1:8787'));
  if (!['http:', 'https:'].includes(u.protocol)) throw new Error('ARTEX URL must use HTTP or HTTPS.');
  if (!['localhost', '127.0.0.1', '::1'].includes(u.hostname) && !u.hostname.endsWith('.local')) throw new Error('For this desktop integration, connect only to a local ARTEX instance (localhost or *.local).');
  const started = Date.now();
  try {
    const response = await fetch(u, { method: 'GET', signal: AbortSignal.timeout(8000), redirect: 'manual' });
    return { connected: response.status > 0 && response.status < 500, status: response.status, elapsedMs: Date.now() - started, url: u.toString(), note: 'Connected to the local ARTEX web console. ARTEX scanning is launched and scoped inside ARTEX itself; Prometheus does not trigger autonomous exploitation. Import its exported JSON findings for unified review.' };
  } catch (e) { return { connected: false, url: u.toString(), error: e.message, note: 'Start ARTEX separately with its documented local runtime and configure its database/model provider, then connect again.' }; }
}
const DEPLOYERS = Object.freeze({
  vercel: { command: 'vercel', args: ['deploy', '--prod', '--yes'], label: 'Vercel production deploy' },
  netlify: { command: 'netlify', args: ['deploy', '--prod'], label: 'Netlify production deploy' },
  firebase: { command: 'firebase', args: ['deploy', '--only', 'hosting'], label: 'Firebase Hosting deploy' },
  cloudflare: { command: 'wrangler', args: ['pages', 'deploy', 'dist'], label: 'Cloudflare Pages deploy (dist/)' }
});
async function deployProject(project, provider, approved, managedToolsRoot = null) {
  if (!approved) throw new Error('Deployment requires explicit user approval.');
  const root = path.resolve(project); if (!fs.statSync(root).isDirectory()) throw new Error('Select a project folder first.');
  const spec = DEPLOYERS[provider]; if (!spec) throw new Error('Unsupported deployment provider.');
  if (provider === 'cloudflare' && !fs.existsSync(path.join(root, 'dist'))) throw new Error('Cloudflare Pages adapter expects a built dist/ folder. Run the project build first.');
  const bin = { vercel:'vercel', netlify:'netlify', firebase:'firebase', cloudflare:'wrangler' }[provider];
  const localCli = managedBin(managedToolsRoot, provider, bin);
  const command = localCli || (process.platform === 'win32' ? `${spec.command}.cmd` : spec.command);
  const result = await run(command, spec.args, root, 900000);
  return { ...result, provider, label: spec.label, note: 'Deployment command was run only after explicit approval. Confirm the resulting deployment URL and health check before considering release complete.' };
}

class MonitorService {
  constructor(storagePath, onEvent = () => {}) { this.storagePath = storagePath; this.onEvent = onEvent; this.timers = new Map(); this.rows = this.load(); }
  load() { try { const x = JSON.parse(fs.readFileSync(this.storagePath, 'utf8')); return Array.isArray(x) ? x : []; } catch { return []; } }
  save() { fs.mkdirSync(path.dirname(this.storagePath), { recursive: true }); fs.writeFileSync(this.storagePath, JSON.stringify(this.rows, null, 2)); }
  list() { return this.rows.map(({ id, url, intervalSeconds, enabled, lastCheck, history }) => ({ id, url, intervalSeconds, enabled, lastCheck, history: (history || []).slice(-20) })); }
  add(url, intervalSeconds = 60) {
    const u = new URL(String(url)); if (!['http:', 'https:'].includes(u.protocol)) throw new Error('Monitor URL must use HTTP or HTTPS.');
    if (this.rows.length >= 100) throw new Error('A maximum of 100 website monitors is supported.');
    const interval = Math.max(30, Math.min(3600, Number(intervalSeconds) || 60));
    const row = { id: crypto.randomUUID(), url: u.toString(), intervalSeconds: interval, enabled: true, history: [], lastCheck: null };
    this.rows.push(row); this.save(); this.start(row.id); return row;
  }
  start(id) { this.stop(id); const row = this.rows.find(x => x.id === id); if (!row || !row.enabled) return; this.check(id); const timer = setInterval(() => this.check(id), row.intervalSeconds * 1000); timer.unref?.(); this.timers.set(id, timer); }
  stop(id) { const timer = this.timers.get(id); if (timer) clearInterval(timer); this.timers.delete(id); }
  async check(id) {
    const row = this.rows.find(x => x.id === id); if (!row) return null;
    const start = Date.now(); let result;
    try { const r = await fetch(row.url, { method: 'GET', redirect: 'follow', signal: AbortSignal.timeout(12000) }); result = { at: new Date().toISOString(), ok: r.ok, status: r.status, latencyMs: Date.now() - start }; }
    catch (e) { result = { at: new Date().toISOString(), ok: false, status: null, latencyMs: Date.now() - start, error: e.message }; }
    row.lastCheck = result; row.history = [...(row.history || []), result].slice(-200); this.save(); this.onEvent({ id, url: row.url, ...result }); return result;
  }
  remove(id) { this.stop(id); this.rows = this.rows.filter(x => x.id !== id); this.save(); return this.list(); }
  setEnabled(id, enabled) { const row = this.rows.find(x => x.id === id); if (!row) throw new Error('Monitor not found.'); row.enabled = !!enabled; this.save(); if (row.enabled) this.start(id); else this.stop(id); return this.list(); }
  stopAll() { for (const id of this.timers.keys()) this.stop(id); }
}
module.exports = { inside, run, runtimeCheck, runReaStaticAnalysis, runBla, connectArtex, DEPLOYERS, deployProject, MonitorService };
