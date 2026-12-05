const test = require('node:test');
const assert = require('node:assert/strict');
const { buildExecutionBrief } = require('../electron/lib/execution-brief.cjs');

test('execution brief includes the original request and reviewed plan', () => {
  const brief = buildExecutionBrief('Add a settings page', '1. Create Settings.tsx\n2. Add route');
  assert.match(brief, /Add a settings page/);
  assert.match(brief, /Create Settings\.tsx/);
  assert.match(brief, /Do not claim tests passed/);
});

test('execution brief refuses missing task or plan', () => {
  assert.throws(() => buildExecutionBrief('', 'plan'), /original user task/);
  assert.throws(() => buildExecutionBrief('task', ''), /reviewed implementation plan/);
});

test('execution brief enforces input size limits', () => {
  assert.throws(() => buildExecutionBrief('x'.repeat(20001), 'plan'), /20,000/);
  assert.throws(() => buildExecutionBrief('task', 'x'.repeat(60001)), /60,000/);
});
