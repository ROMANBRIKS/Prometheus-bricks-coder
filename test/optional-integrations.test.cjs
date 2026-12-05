'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const adapters = require('../electron/lib/optional-integrations.cjs');

function fakeRunner() { return Promise.resolve({ code: 1, stdout: '', stderr: 'not installed' }); }

test('optional integration detection reports unavailable tools without failing', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'pbc-optional-'));
  try {
    const status = await adapters.detectAll({ runner: fakeRunner, home: root });
    assert.equal(status.elephantGoldfish.available, false);
    assert.equal(status.elephantGoldfish.freshContext, false);
    assert.equal(status.deepseekHarness.available, false);
    assert.equal(status.heretic.available, false);
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
});

test('EGM refuses to claim an independent review without a configured harness', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'pbc-egm-'));
  try {
    fs.mkdirSync(path.join(root, 'docs'), { recursive: true });
    fs.writeFileSync(path.join(root, 'docs', 'design.md'), '# Design');
    const result = await adapters.runEgmReview({ workspace: root, document: 'docs/design.md', runner: fakeRunner });
    assert.equal(result.supported, false);
    assert.equal(result.freshContext, false);
    assert.match(result.reason, /fresh.*context/);
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
});

test('Heretic requires approval and keeps output inside the project workspace', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'pbc-heretic-'));
  try {
    await assert.rejects(() => adapters.runHeretic({ workspace: root, model: 'org/model', runner: fakeRunner }), /Explicit approval/);
    await assert.rejects(() => adapters.runHeretic({ workspace: root, model: 'org/model', outputDir: path.dirname(root), approved: true, runner: fakeRunner }), /inside/);
    const result = await adapters.runHeretic({ workspace: root, model: 'org/model', approved: true, runner: fakeRunner });
    assert.equal(result.code, 1);
    assert.ok(fs.existsSync(path.join(root, '.prometheus', 'heretic-output')));
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
});

test('DeepSeek launch requires a real workspace and installed command', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'pbc-dsh-'));
  try { await assert.rejects(() => adapters.launchDeepSeek({ workspace: root, runner: fakeRunner }), /not installed/); }
  finally { fs.rmSync(root, { recursive: true, force: true }); }
});
