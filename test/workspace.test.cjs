const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createIsolatedWorkspace } = require('../electron/lib/workspace.cjs');

test('creates a separate project copy and leaves original files unchanged', () => {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'pbc-workspace-test-'));
  const project = path.join(temp, 'project'); const base = path.join(temp, 'workspaces');
  fs.mkdirSync(path.join(project, 'src'), { recursive: true });
  fs.writeFileSync(path.join(project, 'src', 'app.js'), 'original');
  const result = createIsolatedWorkspace(project, base);
  fs.writeFileSync(path.join(result.workspace, 'src', 'app.js'), 'agent edit');
  assert.equal(fs.readFileSync(path.join(project, 'src', 'app.js'), 'utf8'), 'original');
  assert.equal(fs.readFileSync(path.join(result.workspace, 'src', 'app.js'), 'utf8'), 'agent edit');
  assert.equal(result.filesCopied, 1);
  fs.rmSync(temp, { recursive: true, force: true });
});

test('excludes common secret files and bulky dependency folders', () => {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'pbc-workspace-test-'));
  const project = path.join(temp, 'project');
  fs.mkdirSync(path.join(project, 'node_modules', 'pkg'), { recursive: true });
  fs.writeFileSync(path.join(project, '.env'), 'SECRET=do-not-copy');
  fs.writeFileSync(path.join(project, '.env.example'), 'PUBLIC=example');
  fs.writeFileSync(path.join(project, 'node_modules', 'pkg', 'index.js'), 'large dependency');
  fs.writeFileSync(path.join(project, 'app.js'), 'safe');
  const result = createIsolatedWorkspace(project, path.join(temp, 'workspaces'));
  assert.equal(fs.existsSync(path.join(result.workspace, '.env')), false);
  assert.equal(fs.existsSync(path.join(result.workspace, '.env.example')), true);
  assert.equal(fs.existsSync(path.join(result.workspace, 'node_modules')), false);
  assert.equal(result.skipped.secrets, 1);
  fs.rmSync(temp, { recursive: true, force: true });
});
