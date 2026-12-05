const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');

function detectChecks(project) {
  const checks = [];
  const packageFile = path.join(project, 'package.json');
  if (fs.existsSync(packageFile)) {
    let pkg = {};
    try { pkg = JSON.parse(fs.readFileSync(packageFile, 'utf8')); } catch { return [{ id: 'manifest', label: 'Read package.json', command: null, args: [], skipped: true, reason: 'package.json is invalid JSON' }]; }
    const scripts = pkg.scripts || {};
    for (const name of ['test', 'lint', 'typecheck', 'build']) {
      if (typeof scripts[name] === 'string' && scripts[name].trim()) checks.push({ id: name, label: `npm ${name}`, command: 'npm', args: ['run', name] });
    }
  }
  if (fs.existsSync(path.join(project, 'Cargo.toml'))) checks.push({ id: 'cargo-test', label: 'cargo test', command: 'cargo', args: ['test'] });
  if (fs.existsSync(path.join(project, 'go.mod'))) checks.push({ id: 'go-test', label: 'go test ./...', command: 'go', args: ['test', './...'] });
  if (!checks.length) return [{ id: 'none', label: 'Project tests', command: null, args: [], skipped: true, reason: 'No supported test/build scripts or manifests were found.' }];
  return checks;
}
function runCheck(check, cwd, options = {}) {
  if (check.skipped || !check.command) return Promise.resolve({ ...check, status: 'skipped', ok: null, output: check.reason || 'Not run.' });
  const timeoutMs = options.timeoutMs || 180000;
  const isWin = process.platform === 'win32';
  const command = isWin && check.command === 'npm' ? 'npm.cmd' : check.command;
  return new Promise(resolve => {
    let output = ''; let settled = false; let timedOut = false;
    const finish = result => { if (settled) return; settled = true; clearTimeout(timer); resolve({ ...check, ...result, output: output.slice(-30000) }); };
    let child;
    try { child = spawn(command, check.args, { cwd, shell: isWin && check.command === 'npm', windowsHide: true }); }
    catch (error) { return finish({ status: 'error', ok: false, output: error.message }); }
    const collect = chunk => { output += chunk.toString(); if (output.length > 40000) output = output.slice(-30000); };
    child.stdout?.on('data', collect); child.stderr?.on('data', collect);
    child.on('error', error => finish({ status: 'error', ok: false, output: error.message }));
    child.on('close', code => finish({ status: timedOut ? 'timeout' : code === 0 ? 'passed' : 'failed', ok: !timedOut && code === 0, code }));
    const timer = setTimeout(() => { timedOut = true; try { child.kill('SIGTERM'); } catch {} setTimeout(() => { try { child.kill('SIGKILL'); } catch {} }, 3000).unref?.(); }, timeoutMs);
  });
}
async function verifyProject(project, options = {}) {
  const checks = detectChecks(project);
  const results = [];
  for (const check of checks) results.push(await runCheck(check, project, options));
  const executed = results.filter(x => x.status !== 'skipped');
  return { results, executed: executed.length, passed: executed.filter(x => x.ok).length, failed: executed.filter(x => x.ok === false).length, skipped: results.length - executed.length, overall: executed.length === 0 ? 'not-run' : executed.every(x => x.ok) ? 'passed' : 'issues-found' };
}
module.exports = { detectChecks, runCheck, verifyProject };
