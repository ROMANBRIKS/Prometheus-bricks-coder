'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { normalizeTask, normalizeResult } = require('../electron/lib/agent-contract.cjs');
const { ModelManager } = require('../electron/lib/model-manager.cjs');
const { IntelligenceEngine } = require('../electron/lib/intelligence-engine.cjs');

test('agent contracts normalize task and result envelopes', () => {
  const task = normalizeTask({ description: 'Build feature', role: 'developer', permissions: ['workspace:write'] });
  assert.match(task.taskId, /^task-/);
  assert.equal(task.state, 'queued');
  assert.deepEqual(task.permissions, ['workspace:write']);
  const result = normalizeResult({ taskId: task.taskId, agentId: 'aider', ok: true, filesModified: ['src/App.tsx'], tests: [{ label: 'unit', status: 'passed' }] });
  assert.equal(result.ok, true);
  assert.deepEqual(result.filesModified, ['src/App.tsx']);
});

test('model manager persists profiles and role assignments without storing API keys in profile JSON', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'pbc-models-'));
  const secrets = new Map();
  const manager = new ModelManager({ file: path.join(root, 'models.json'), secretStore: { has:k=>secrets.has(k), get:k=>secrets.get(k)||'', set:(k,v)=>secrets.set(k,v), delete:k=>secrets.delete(k) } });
  try {
    const profile = manager.upsert({ id: 'ollama-local', name: 'Ollama coder', provider: 'ollama', baseUrl: 'http://127.0.0.1:11434/v1', model: 'qwen2.5-coder:7b', local: true }, 'secret');
    manager.assign('developer', profile.id);
    assert.equal(manager.snapshot().assignments.developer, 'ollama-local');
    assert.equal(manager.credential(profile.id), 'secret');
    const raw = fs.readFileSync(path.join(root, 'models.json'), 'utf8');
    assert.equal(raw.includes('secret'), false);
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
});

test('intelligence engine persists task lifecycle and emits real events', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'pbc-intelligence-'));
  const engine = new IntelligenceEngine({ file: path.join(root, 'state.json') });
  const events = [];
  engine.on('event', event => events.push(event));
  try {
    const task = engine.createTask({ projectId: 'demo', description: 'Plan a feature', state: 'planning' });
    engine.transition(task.taskId, 'awaiting-approval', { planVersion: 1 });
    engine.recordResult({ taskId: task.taskId, agentId: 'planner', ok: true, status: 'completed', output: 'Plan ready' });
    const snapshot = engine.snapshot();
    assert.equal(snapshot.completedTasks, 1);
    assert.equal(snapshot.activeTasks, 0);
    assert.ok(events.some(event => event.type === 'task.created'));
    assert.ok(events.some(event => event.type === 'agent.result'));
    const persisted = JSON.parse(fs.readFileSync(path.join(root, 'state.json'), 'utf8'));
    assert.equal(persisted.tasks[0].result.output, 'Plan ready');
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
});
