'use strict';

const fs = require('fs');
const path = require('path');
const os = require('os');
const { spawn } = require('child_process');

const REPO_URLS = Object.freeze({
  elephantGoldfish: 'https://github.com/google/elephant-goldfish-model',
  deepseekHarness: 'https://github.com/deepseek-ai/deepseek-harness',
  heretic: 'https://github.com/p-e-w/heretic'
});

function inside(root, candidate) {
  const base = path.resolve(root);
  const target = path.resolve(candidate);
  return target === base || target.startsWith(`${base}${path.sep}`);
}

function commandExists(command, runner = defaultRunner) {
  return runner('command', process.platform === 'win32' ? 'where' : 'which', [command], { timeout: 5000 })
    .then(result => ({ available: result.code === 0, output: result.stdout.trim() || result.stderr.trim() }))
    .catch(error => ({ available: false, output: error.message }));
}

function defaultRunner(kind, executable, args, options = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(executable, args, { cwd: options.cwd, env: { ...process.env, ...(options.env || {}) }, shell: false });
    let stdout = ''; let stderr = '';
    const timer = options.timeout ? setTimeout(() => { child.kill('SIGTERM'); reject(new Error(`Command timed out after ${options.timeout}ms.`)); }, options.timeout) : null;
    child.stdout?.on('data', data => { stdout += data; options.onStdout?.(String(data)); });
    child.stderr?.on('data', data => { stderr += data; options.onStderr?.(String(data)); });
    child.on('error', reject);
    child.on('close', code => { if (timer) clearTimeout(timer); resolve({ code: code ?? 1, stdout, stderr }); });
  });
}

function makeStatus(id, name, available, details, extra = {}) {
  return { id, name, available, status: available ? 'available' : 'unavailable', details, repository: REPO_URLS[id], ...extra };
}

async function detectAll({ runner = defaultRunner, home = os.homedir(), env = process.env } = {}) {
  const [agy, claude, codex, dsh, heretic] = await Promise.all([
    commandExists('agy', runner), commandExists('claude', runner), commandExists('codex', runner),
    commandExists('dsh', runner), commandExists('heretic', runner)
  ]);
  const egmPaths = [
    path.join(home, '.gemini', 'config', 'plugins', 'egm'),
    path.join(home, '.claude', 'plugins', 'egm'),
    path.join(home, '.codex', 'plugins', 'egm')
  ].filter(candidate => fs.existsSync(candidate));
  const egmHarness = Boolean(agy.available || claude.available || codex.available);
  return {
    elephantGoldfish: makeStatus('elephantGoldfish', 'Elephant-Goldfish', egmHarness || egmPaths.length > 0,
      egmHarness ? 'A supported harness command is available; fresh-context capability must be verified at execution time.' : egmPaths.length ? 'Plugin files found, but no supported harness command was detected.' : 'No EGM plugin or supported harness was detected.',
      { harnesses: { agy: agy.available, claude: claude.available, codex: codex.available }, pluginPaths: egmPaths, freshContext: false, requiresFreshContext: true, license: 'Apache-2.0' }),
    deepseekHarness: makeStatus('deepseekHarness', 'DeepSeek Harness', dsh.available,
      dsh.available ? 'The dsh executable is available. The developer-preview web launcher is supported; task synchronization is not claimed.' : 'The dsh executable was not found. Install @deepseek-ai/dsh separately if desired.',
      { command: dsh.available ? 'dsh' : null, developerPreview: true, taskApi: false, license: 'MIT', defaultUrl: 'http://127.0.0.1:3080' }),
    heretic: makeStatus('heretic', 'Heretic Model Laboratory', heretic.available,
      heretic.available ? 'The heretic executable is available. Model processing remains a separate approved experiment.' : 'The heretic executable was not found. Requires Python 3.10+, PyTorch 2.6+, and heretic-llm.',
      { command: heretic.available ? 'heretic' : null, archived: true, license: 'AGPL-3.0', python: env.PYTHON || 'python3' })
  };
}

function assertWorkspace(workspace) {
  if (!workspace || !fs.existsSync(workspace) || !fs.statSync(workspace).isDirectory()) throw new Error('A real project workspace directory is required.');
  return path.resolve(workspace);
}

async function launchDeepSeek({ workspace, runner = defaultRunner, command = 'dsh', args = ['web', '--no-open'] } = {}) {
  const root = assertWorkspace(workspace);
  const check = await commandExists(command, runner);
  if (!check.available) throw new Error('DeepSeek Harness is not installed. Install @deepseek-ai/dsh separately before launch.');
  return runner('deepseek', command, args, { cwd: root, timeout: 10000 });
}

async function runHeretic({ workspace, model, outputDir, approved = false, runner = defaultRunner, command = 'heretic', args = [] } = {}) {
  const root = assertWorkspace(workspace);
  if (!approved) throw new Error('Explicit approval is required before Heretic model processing.');
  if (!model || typeof model !== 'string' || model.includes('\0')) throw new Error('A model identifier is required.');
  const destination = path.resolve(outputDir || path.join(root, '.prometheus', 'heretic-output'));
  if (!inside(root, destination)) throw new Error('Heretic output must remain inside the selected workspace.');
  fs.mkdirSync(destination, { recursive: true });
  const finalArgs = args.length ? args : [model];
  return runner('heretic', command, finalArgs, { cwd: root, env: { HERETIC_OUTPUT_DIR: destination }, timeout: 30000 });
}

function writeEgmArtifact(workspace, relativeFile, content) {
  const root = assertWorkspace(workspace);
  const target = path.resolve(root, relativeFile);
  if (!inside(root, target) || !relativeFile.endsWith('.md')) throw new Error('EGM artifacts must be Markdown files inside the workspace.');
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, String(content || ''), 'utf8');
  return target;
}

async function runEgmReview({ workspace, document, harnessCommand, harnessArgs = [], runner = defaultRunner } = {}) {
  const root = assertWorkspace(workspace);
  if (!document) throw new Error('An EGM design document is required.');
  const doc = path.resolve(root, document);
  if (!inside(root, doc) || !fs.existsSync(doc)) throw new Error('The EGM review document must exist inside the workspace.');
  if (!harnessCommand) return { supported: false, freshContext: false, reason: 'No configured harness command. EGM review requires a harness that can create fresh subagent contexts; Prometheus will not claim a review occurred.' };
  const check = await commandExists(harnessCommand, runner);
  if (!check.available) throw new Error(`Configured EGM harness command was not found: ${harnessCommand}`);
  const result = await runner('elephant-goldfish', harnessCommand, harnessArgs.length ? harnessArgs : ['egm-review', document], { cwd: root, timeout: 30000 });
  return { supported: true, freshContext: true, document, result };
}

module.exports = { REPO_URLS, inside, defaultRunner, detectAll, launchDeepSeek, runHeretic, writeEgmArtifact, runEgmReview };
