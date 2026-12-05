const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { collectChanges, buildReviewMessages } = require('../electron/lib/change-review.cjs');

function temp() { return fs.mkdtempSync(path.join(os.tmpdir(), 'pbc-review-')); }
test('change review detects added, modified and deleted files', () => {
  const original = temp(); const workspace = temp();
  fs.writeFileSync(path.join(original, 'same.js'), 'same');
  fs.writeFileSync(path.join(original, 'edit.js'), 'old');
  fs.writeFileSync(path.join(original, 'remove.js'), 'remove');
  fs.writeFileSync(path.join(workspace, 'same.js'), 'same');
  fs.writeFileSync(path.join(workspace, 'edit.js'), 'new');
  fs.writeFileSync(path.join(workspace, 'added.js'), 'added');
  const result = collectChanges(original, workspace);
  assert.deepEqual(result.changes.map(x => `${x.kind}:${x.file}`).sort(), ['added:added.js', 'deleted:remove.js', 'modified:edit.js'].sort());
  fs.rmSync(original, { recursive: true, force: true }); fs.rmSync(workspace, { recursive: true, force: true });
});
test('change review excludes secret files and dependency folders', () => {
  const original = temp(); const workspace = temp();
  fs.writeFileSync(path.join(workspace, '.env'), 'SECRET=1');
  fs.mkdirSync(path.join(workspace, 'node_modules')); fs.writeFileSync(path.join(workspace, 'node_modules', 'x.js'), 'ignored');
  fs.writeFileSync(path.join(workspace, 'safe.js'), 'const ok = true;');
  const result = collectChanges(original, workspace);
  assert.deepEqual(result.changes.map(x => x.file), ['safe.js']);
  fs.rmSync(original, { recursive: true, force: true }); fs.rmSync(workspace, { recursive: true, force: true });
});
test('review prompt includes task, plan and role-appropriate review instruction', () => {
  const messages = buildReviewMessages('Add login', 'Use Firebase Auth', [{ file: 'auth.ts', kind: 'modified', content: 'export const login = () => true;' }], 'security');
  assert.match(messages[0].content, /security reviewer/i);
  assert.match(messages[1].content, /Add login/);
  assert.match(messages[1].content, /Use Firebase Auth/);
  assert.match(messages[1].content, /auth.ts/);
});
