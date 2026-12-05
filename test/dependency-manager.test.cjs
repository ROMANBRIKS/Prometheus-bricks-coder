const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { DependencyManager, CATALOG, nodeVersionAtLeast, NODE_VERSION } = require('../electron/lib/dependency-manager.cjs');

test('catalog exposes managed installers for Node, REA, BLA, ARTEX and Ghidra', () => {
  for (const id of ['node','rea','bla','artex','ghidra','docker','vercel','netlify','firebase','cloudflare']) assert.ok(CATALOG.some(x => x.id === id), `missing ${id}`);
  for (const id of ['node','artex','ghidra']) assert.equal(CATALOG.find(x => x.id === id).manual, false);
  assert.equal(CATALOG.find(x => x.id === 'node').kind, 'managed-runtime');
  assert.equal(CATALOG.find(x => x.id === 'artex').kind, 'managed-service');
  assert.equal(CATALOG.find(x => x.id === 'ghidra').kind, 'managed-app');
});

test('Node version gate accepts 22.23.4 and newer supported majors', () => {
  assert.equal(NODE_VERSION, '22.23.4');
  assert.equal(nodeVersionAtLeast('v22.23.3'), false);
  assert.equal(nodeVersionAtLeast('v22.23.4'), true);
  assert.equal(nodeVersionAtLeast('v24.0.0'), false);
  assert.equal(nodeVersionAtLeast('v24.22.1'), true);
  assert.equal(nodeVersionAtLeast('v26.12.1'), true);
  assert.equal(nodeVersionAtLeast('v23.0.0'), false);
});

test('managed CLI install uses per-user prefix and requires supported Node', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'pbc-deps-'));
  const calls = [];
  const manager = new DependencyManager({ appRoot: root, storageRoot: path.join(root, 'tools'), runner: async (cmd,args,cwd) => { calls.push({cmd,args,cwd}); return {ok:true,code:0,output:cmd.includes('node')?'v24.22.1':'installed'}; } });
  try {
    const result = await manager.install('rea');
    assert.equal(result.ok, true);
    assert.ok(calls[0].args.includes('--version'));
    assert.ok(calls[2].args.includes('--prefix'));
    assert.ok(calls[2].args.includes(path.join(root, 'tools', 'rea')));
    assert.ok(calls[2].args.includes('rea-agents@latest'));
    assert.equal(calls[2].args.includes('-g'), false);
  } finally { fs.rmSync(root, {recursive:true,force:true}); }
});

test('npm tools refuse installation until a supported Node runtime is available', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'pbc-deps-old-node-'));
  const manager = new DependencyManager({ appRoot: root, storageRoot: path.join(root, 'tools'), runner: async()=>({ok:true,code:0,output:'v20.11.0'}) });
  try { await assert.rejects(manager.install('bla'), /Install Prometheus-managed Node.js first/); }
  finally { fs.rmSync(root, {recursive:true,force:true}); }
});

test('packaged app cannot mutate bundled core dependencies', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'pbc-deps-packaged-'));
  const manager = new DependencyManager({ appRoot: root, storageRoot: path.join(root, 'tools'), coreInstallAllowed: false, runner: async()=>({ok:true,code:0,output:'v24.0.0'}) });
  try { await assert.rejects(manager.install('core'), /cannot be modified in place/); }
  finally { fs.rmSync(root, {recursive:true,force:true}); }
});

test('unknown dependency IDs are rejected', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'pbc-deps-unknown-'));
  const manager = new DependencyManager({ appRoot: root, storageRoot: path.join(root, 'tools') });
  try { await assert.rejects(manager.install('made-up-tool'), /Unknown dependency identifier/); }
  finally { fs.rmSync(root, {recursive:true,force:true}); }
});

test('managed Node installer downloads, extracts, verifies and keeps files in the per-user tools root', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'pbc-node-install-'));
  const storage = path.join(root, 'managed');
  const calls = [];
  const arch = process.arch === 'arm64' ? 'arm64' : 'x64';
  const expectedSha = arch === 'arm64' ? 'a8b8cd79cbbb3062435f449591d98dd63730bbbf30ce2d7cc3a6376c236cb111' : 'cbc74b5e0982c9dbb41525fd8fb5dcd32fbee237863f7829072f4639a1ce5f20';
  const manager = new DependencyManager({
    appRoot: root, storageRoot: storage, platform: 'win32',
    downloader: async (url, dest) => { calls.push({kind:'download',url,dest}); fs.mkdirSync(path.dirname(dest),{recursive:true}); fs.writeFileSync(dest,'mock zip'); return {path:dest,bytes:8,sha256:expectedSha}; },
    extractor: async (_zip, dest) => { const nodeDir=path.join(dest,`node-v22.23.4-win-${arch}`); fs.mkdirSync(nodeDir,{recursive:true}); fs.writeFileSync(path.join(nodeDir,'node.exe'),'mock'); fs.writeFileSync(path.join(nodeDir,'npm.cmd'),'mock'); calls.push({kind:'extract',dest}); },
    runner: async (cmd,args,cwd) => { calls.push({kind:'run',cmd,args,cwd}); return {ok:true,code:0,output:'v22.23.4'}; }
  });
  try {
    const result=await manager.install('node');
    assert.equal(result.ok,true);
    assert.equal(result.version,'v22.23.4');
    assert.equal(fs.existsSync(path.join(storage,'node',`node-v22.23.4-win-${arch}`,'node.exe')),true);
    assert.equal(fs.existsSync(path.join(storage,'node',`node-v22.23.4-win-${arch}`,'npm.cmd')),true);
    assert.equal(fs.existsSync(path.join(storage,'node',`node-v22.23.4-win-${arch}.zip`)),false);
    assert.match(calls[0].url,new RegExp(`nodejs\\.org/dist/v22\\.23\\.4/node-v22\\.23\\.4-win-${arch}\\.zip`));
  } finally { fs.rmSync(root,{recursive:true,force:true}); }
});
