const fs = require('fs');
const path = require('path');
const os = require('os');
const { spawn } = require('child_process');

const SKILL_REPOSITORIES = Object.freeze({
  'taste-skill': 'Leonxlnx/taste-skill',
  'emil-skills': 'Emilkowalski/skills',
  'impeccable': 'pbakaus/impeccable',
  'unslop': 'heydamir/unslop',
  'founder-skill': 'Jakeschincariol/founder-skill'
});
const TOOL_COMMANDS = Object.freeze({
  jcode: { command: 'jcode', args: ['--help'], minNode: null, purpose: 'Check the local JCode CLI help; no project files are changed.' },
  'craft-anything': { command: 'craft-anything', args: ['--help'], minNode: null, purpose: 'Check whether a Craft Anything CLI is installed; no project files are changed.' },
  artex: { command: 'artex', args: ['--help'], minNode: null, purpose: 'Check whether an ARTEX CLI is installed; no security test is started.' }
});
function safeProjectPath(project, relative) {
  const root = path.resolve(project);
  const target = path.resolve(root, relative || '.');
  if (target !== root && !target.startsWith(root + path.sep)) throw new Error('Path escapes selected project.');
  return target;
}
function run(command, args, cwd, timeoutMs = 30000) {
  return new Promise(resolve => {
    let output = ''; let settled = false;
    const finish = result => { if (!settled) { settled = true; clearTimeout(timer); resolve(result); } };
    let child; let timer;
    try { child = spawn(command, args, { cwd, windowsHide: true, shell: process.platform === 'win32' && /\.cmd$/i.test(command) }); }
    catch (e) { return finish({ ok: false, code: null, output: e.message }); }
    const collect = chunk => { output += chunk.toString(); if (output.length > 200000) output = output.slice(-200000); };
    child.stdout.on('data', collect); child.stderr.on('data', collect);
    child.on('error', e => finish({ ok: false, code: null, output: e.message }));
    child.on('close', code => finish({ ok: code === 0, code, output }));
    timer = setTimeout(() => { try { child.kill(); } catch {} finish({ ok: false, code: null, timedOut: true, output: output + '\n[Timed out]' }); }, timeoutMs);
  });
}
function findSkillDirs(root, depth = 0, found = []) {
  if (depth > 7 || found.length >= 100) return found;
  let entries; try { entries = fs.readdirSync(root, { withFileTypes: true }); } catch { return found; }
  if (entries.some(e => e.isFile() && e.name.toLowerCase() === 'skill.md')) found.push(root);
  for (const e of entries) if (e.isDirectory() && !['.git','node_modules','.next','dist','build'].includes(e.name)) findSkillDirs(path.join(root, e.name), depth + 1, found);
  return found;
}
async function importSkill(project, skillId) {
  if (!SKILL_REPOSITORIES[skillId]) throw new Error('Skill is not on the approved repository list.');
  if (!project || !fs.statSync(project).isDirectory()) throw new Error('Select a valid project first.');
  const repo = SKILL_REPOSITORIES[skillId];
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'pbc-skill-'));
  const checkout = path.join(temp, 'repo');
  try {
    const cloned = await run('git', ['clone', '--depth', '1', 'https://github.com/' + repo + '.git', checkout], temp, 120000);
    if (!cloned.ok) throw new Error('Git clone failed: ' + cloned.output.slice(-2500));
    const skillDirs = findSkillDirs(checkout);
    if (!skillDirs.length) throw new Error('Repository cloned, but no SKILL.md was found. Nothing was installed.');
    const chosen = skillDirs[0];
    const destination = safeProjectPath(project, path.join('.prometheus', 'skills', skillId));
    if (fs.existsSync(destination)) throw new Error('This skill already exists in the project. Remove or back it up before replacing it.');
    fs.mkdirSync(path.dirname(destination), { recursive: true });
    fs.cpSync(chosen, destination, { recursive: true, errorOnExist: true });
    return { ok: true, repository: repo, skillPath: path.relative(project, destination).replace(/\\/g, '/'), sourceSkillFoldersFound: skillDirs.length, message: 'Skill files copied for review. They are not automatically executed.' };
  } finally { fs.rmSync(temp, { recursive: true, force: true }); }
}
function parseArtexReport(reportPath) {
  const stat = fs.statSync(reportPath);
  if (stat.size > 10 * 1024 * 1024) throw new Error('Report exceeds the 10 MB import limit.');
  const raw = fs.readFileSync(reportPath, 'utf8');
  const parsed = JSON.parse(raw);
  if (!parsed || typeof parsed !== 'object') throw new Error('JSON report must contain an object or array.');
  const findings = Array.isArray(parsed) ? parsed : (parsed.findings || parsed.results || parsed.issues || []);
  return {
    sourceFile: path.basename(reportPath),
    importedAt: new Date().toISOString(),
    topLevelKeys: parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? Object.keys(parsed) : [],
    findingCount: Array.isArray(findings) ? findings.length : null,
    findings: Array.isArray(findings) ? findings.slice(0, 500) : null,
    raw: parsed,
    note: 'Imported report data only. This does not execute ARTEX or validate the report source.'
  };
}
function nodeVersionAtLeast(actual, required) {
  const a = String(actual).replace(/^v/, '').split('.').map(Number);
  const r = required.split('.').map(Number);
  if (required === '22.23.4') {
    const floor = a[0] === 22 ? [22,23,4] : a[0] === 24 ? [24,22,1] : a[0] >= 26 ? [26,12,1] : null;
    if (!floor) return false;
    for (let i = 0; i < 3; i++) { if ((a[i] || 0) > floor[i]) return true; if ((a[i] || 0) < floor[i]) return false; }
    return true;
  }
  for (let i = 0; i < 3; i++) { if ((a[i] || 0) > r[i]) return true; if ((a[i] || 0) < r[i]) return false; }
  return true;
}
module.exports = { SKILL_REPOSITORIES, TOOL_COMMANDS, safeProjectPath, run, importSkill, parseArtexReport, nodeVersionAtLeast };
