const fs = require('fs');
const path = require('path');
const os = require('os');
const crypto = require('crypto');

const SKIP_DIRS = new Set(['.git', 'node_modules', 'dist', 'build', '.next', '.venv', 'venv', 'coverage', '.cache', '.prometheus-backups', 'release']);
const SECRET_FILE = /^(\.env(?!\.example$|\.sample$)|.*\.(pem|key|p12|pfx|keystore)|id_rsa|id_ed25519|credentials\.json|service-account.*\.json)$/i;
const MAX_FILES = 20000;
const MAX_BYTES = 500 * 1024 * 1024;

function createIsolatedWorkspace(project, baseDir = path.join(os.tmpdir(), 'prometheus-bricks-workspaces')) {
  const root = path.resolve(project);
  const stat = fs.statSync(root);
  if (!stat.isDirectory()) throw new Error('Choose a project folder before starting a coding task.');
  const id = `${Date.now()}-${crypto.randomBytes(4).toString('hex')}`;
  const workspace = path.join(baseDir, crypto.createHash('sha256').update(root).digest('hex').slice(0, 12), id);
  fs.mkdirSync(workspace, { recursive: true });
  let files = 0;
  let bytes = 0;
  const skipped = { directories: 0, secrets: 0, symlinks: 0 };
  function copyDir(source, destination) {
    for (const entry of fs.readdirSync(source, { withFileTypes: true })) {
      if (entry.isSymbolicLink()) { skipped.symlinks++; continue; }
      if (entry.isDirectory()) {
        if (SKIP_DIRS.has(entry.name)) { skipped.directories++; continue; }
        const target = path.join(destination, entry.name);
        fs.mkdirSync(target, { recursive: true });
        copyDir(path.join(source, entry.name), target);
      } else if (entry.isFile()) {
        if (SECRET_FILE.test(entry.name)) { skipped.secrets++; continue; }
        const from = path.join(source, entry.name);
        const size = fs.statSync(from).size;
        if (files + 1 > MAX_FILES) throw new Error(`Workspace copy stopped: project exceeds the ${MAX_FILES.toLocaleString()} file safety limit.`);
        if (bytes + size > MAX_BYTES) throw new Error('Workspace copy stopped: project exceeds the 500 MB safety limit.');
        const to = path.join(destination, entry.name);
        fs.copyFileSync(from, to, fs.constants.COPYFILE_EXCL);
        files++; bytes += size;
      }
    }
  }
  try {
    copyDir(root, workspace);
    fs.writeFileSync(path.join(workspace, '.prometheus-workspace.json'), JSON.stringify({ createdAt: new Date().toISOString(), originalProject: root, isolated: true, secretsExcluded: true }, null, 2));
  } catch (error) {
    fs.rmSync(workspace, { recursive: true, force: true });
    throw error;
  }
  return { workspace, filesCopied: files, bytesCopied: bytes, skipped, originalProject: root };
}

module.exports = { createIsolatedWorkspace, SKIP_DIRS, SECRET_FILE, MAX_FILES, MAX_BYTES };
