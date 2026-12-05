const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');
const { inside, DEPLOYERS, MonitorService, connectArtex } = require('../electron/lib/advanced-integrations.cjs');

test('advanced integration path guard rejects targets outside the project', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'pbc-root-'));
  assert.equal(inside(root, path.join(root, 'dist')), path.join(root, 'dist'));
  assert.throws(() => inside(root, path.join(root, '..', 'outside')), /inside the selected project/);
  fs.rmSync(root, { recursive: true, force: true });
});

test('deployment adapters use fixed provider command contracts', () => {
  assert.deepEqual(DEPLOYERS.vercel.args, ['deploy', '--prod', '--yes']);
  assert.deepEqual(DEPLOYERS.netlify.args, ['deploy', '--prod']);
  assert.deepEqual(DEPLOYERS.firebase.args, ['deploy', '--only', 'hosting']);
  assert.deepEqual(DEPLOYERS.cloudflare.args, ['pages', 'deploy', 'dist']);
});

test('monitor service persists monitors and records HTTP health results', async () => {
  const server = http.createServer((req, res) => { res.writeHead(200, { 'content-type': 'text/plain' }); res.end('ok'); });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'pbc-monitor-'));
  try {
    const store = path.join(root, 'monitors.json');
    const service = new MonitorService(store);
    const row = service.add(`http://127.0.0.1:${server.address().port}/health`, 3600);
    service.stop(row.id);
    const result = await service.check(row.id);
    assert.equal(result.ok, true);
    assert.equal(result.status, 200);
    assert.ok(result.latencyMs >= 0);
    assert.equal(service.list()[0].lastCheck.status, 200);
    assert.ok(fs.existsSync(store));
    service.stopAll();
  } finally {
    server.close();
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('ARTEX connector refuses non-local instances and accepts loopback service', async () => {
  await assert.rejects(connectArtex('https://example.com'), /local ARTEX instance/);
  const server = http.createServer((req, res) => { res.writeHead(200); res.end('ARTEX'); });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  try {
    const result = await connectArtex(`http://127.0.0.1:${server.address().port}`);
    assert.equal(result.connected, true);
    assert.equal(result.status, 200);
  } finally { server.close(); }
});

test('BLA hardening fails closed without approval before invoking the CLI', async () => {
  const { runBla } = require('../electron/lib/advanced-integrations.cjs');
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'pbc-bla-'));
  try { await assert.rejects(runBla(root, 'harden', '.', false), /Explicit user approval/); }
  finally { fs.rmSync(root, { recursive: true, force: true }); }
});

test('production deployment fails closed without approval', async () => {
  const { deployProject } = require('../electron/lib/advanced-integrations.cjs');
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'pbc-deploy-'));
  try { await assert.rejects(deployProject(root, 'vercel', false), /explicit user approval/); }
  finally { fs.rmSync(root, { recursive: true, force: true }); }
});

test('project path guard rejects symlinks that resolve outside the project', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'pbc-symlink-root-'));
  const outside = fs.mkdtempSync(path.join(os.tmpdir(), 'pbc-symlink-outside-'));
  try {
    const link = path.join(root, 'linked'); fs.symlinkSync(outside, link, process.platform === 'win32' ? 'junction' : 'dir');
    assert.throws(() => inside(root, path.join(link, 'file.txt')), /symlinks outside/);
  } finally { fs.rmSync(root, { recursive: true, force: true }); fs.rmSync(outside, { recursive: true, force: true }); }
});
