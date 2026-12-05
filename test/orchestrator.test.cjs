const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { ROLES, runPlanningWorkflow, readMemory } = require('../electron/lib/orchestrator.cjs');

test('five-role workflow runs planner, three parallel reviewers, then integrator and writes memory', async () => {
  const project = fs.mkdtempSync(path.join(os.tmpdir(), 'pbc-workflow-'));
  const calls = [];
  let activeReviewers = 0;
  let maxActiveReviewers = 0;
  const result = await runPlanningWorkflow({
    project, task: 'Add a settings page', inventory: { files: ['src/App.tsx'] },
    roleModels: { planner: 'planner-model', security: 'security-model' },
    chat: async (messages, model) => {
      const prompt = messages[0].content;
      const role = ROLES.find(x => prompt.includes(`the ${x.title} in`));
      calls.push({ role: role.id, model });
      if (role.stage === 'parallel') {
        activeReviewers++;
        maxActiveReviewers = Math.max(maxActiveReviewers, activeReviewers);
        await new Promise(resolve => setTimeout(resolve, 15));
        activeReviewers--;
      }
      return `result-${role.id}`;
    }
  });
  assert.equal(calls.length, 5);
  assert.equal(result.results.length, 5);
  assert.deepEqual(result.results.map(x => x.role), ROLES.map(x => x.title));
  assert.ok(maxActiveReviewers >= 2, 'review specialists should overlap in execution');
  assert.equal(calls.find(x => x.role === 'planner').model, 'planner-model');
  assert.equal(calls.find(x => x.role === 'security').model, 'security-model');
  assert.equal(readMemory(project).length, 1);
  assert.match(result.note, /three reviewers worked in parallel/);
  fs.rmSync(project, { recursive: true, force: true });
});

test('multi-role planning rejects blank tasks', async () => {
  const project = fs.mkdtempSync(path.join(os.tmpdir(), 'pbc-workflow-'));
  await assert.rejects(() => runPlanningWorkflow({ project, task: ' ', inventory: {}, chat: async () => '' }), /Enter a task/);
  fs.rmSync(project, { recursive: true, force: true });
});
