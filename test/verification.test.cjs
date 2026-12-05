const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { detectChecks, verifyProject } = require('../electron/lib/verification.cjs');

test('detects only explicitly declared package scripts', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'pbc-verify-'));
  fs.writeFileSync(path.join(root, 'package.json'), JSON.stringify({ scripts: { test: 'node --test', build: 'vite build', dev: 'vite' } }));
  assert.deepEqual(detectChecks(root).map(x => x.id), ['test', 'build']);
  fs.rmSync(root, { recursive: true, force: true });
});

test('reports checks as skipped when no supported test setup exists', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'pbc-verify-'));
  const result = await verifyProject(root);
  assert.equal(result.overall, 'not-run');
  assert.equal(result.skipped, 1);
  fs.rmSync(root, { recursive: true, force: true });
});

test('runs a safe declared Node test script and records its real outcome', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'pbc-verify-'));
  fs.writeFileSync(path.join(root, 'package.json'), JSON.stringify({ scripts: { test: 'node -e "process.exit(0)"' } }));
  const result = await verifyProject(root, { timeoutMs: 10000 });
  assert.equal(result.overall, 'passed');
  assert.equal(result.passed, 1);
  fs.rmSync(root, { recursive: true, force: true });
});

const { buildRepairPrompt, failedChecks, runRepairLoop } = require('../electron/lib/repair-loop.cjs');

test('repair prompt includes failed check output and forbids weakening tests', () => {
  const verification = { results: [{ id: 'test', label: 'npm test', status: 'failed', code: 1, output: 'Expected 2 but received 1' }] };
  const prompt = buildRepairPrompt('Original task and approved plan', verification, 1);
  assert.match(prompt, /Original task and approved plan/);
  assert.match(prompt, /Expected 2 but received 1/);
  assert.match(prompt, /Do not remove tests/);
  assert.equal(failedChecks(verification).length, 1);
});

test('repair loop retries failed checks and stops after a passing retest', async () => {
  let agentCalls = 0;
  let verifyCalls = 0;
  const result = await runRepairLoop({
    engine: 'fake', initialPrompt: 'approved task', cwd: '/unused', maxRepairs: 2,
    runAgent: async (_engine, prompt) => { agentCalls++; if (agentCalls === 2) assert.match(prompt, /FAILED VERIFICATION CHECKS/); return { ok: true, code: 0, output: 'agent finished' }; },
    verify: async () => { verifyCalls++; return verifyCalls === 1
      ? { overall: 'issues-found', results: [{ id: 'test', label: 'tests', status: 'failed', ok: false, output: 'test failed' }] }
      : { overall: 'passed', results: [{ id: 'test', label: 'tests', status: 'passed', ok: true }] }; }
  });
  assert.equal(agentCalls, 2);
  assert.equal(result.repairsUsed, 1);
  assert.equal(result.repairStatus, 'verified');
  assert.equal(result.ok, true);
});

test('repair loop stops after the configured repair limit and reports unresolved failures', async () => {
  let calls = 0;
  const result = await runRepairLoop({
    engine: 'fake', initialPrompt: 'task', cwd: '/unused', maxRepairs: 1,
    runAgent: async () => { calls++; return { ok: true, code: 0 }; },
    verify: async () => ({ overall: 'issues-found', results: [{ id: 'lint', status: 'failed', ok: false, output: 'lint error' }] })
  });
  assert.equal(calls, 2);
  assert.equal(result.repairsUsed, 1);
  assert.equal(result.repairStatus, 'unresolved');
  assert.equal(result.ok, false);
});
