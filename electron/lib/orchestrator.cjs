const fs = require('fs');
const path = require('path');

const ROLES = Object.freeze([
  { id: 'planner', title: 'Planner', stage: 'first', instruction: 'Convert the request into a precise implementation plan, scope, assumptions, risks and acceptance criteria. Do not claim changes were made.' },
  { id: 'architect', title: 'Architect', stage: 'parallel', instruction: 'Review the plan against the project inventory. Identify affected modules, interfaces, dependencies, compatibility risks and safer alternatives.' },
  { id: 'reviewer', title: 'Independent reviewer', stage: 'parallel', instruction: 'Independently critique the plan. Find missing requirements, unsafe assumptions, test gaps and possible regressions. Be specific.' },
  { id: 'security', title: 'Security reviewer', stage: 'parallel', instruction: 'Review the proposed work for secrets exposure, unsafe file operations, authorization, data loss, dependency and application security risks. Recommend safe controls.' },
  { id: 'integrator', title: 'Integration lead', stage: 'last', instruction: 'Produce a concise execution brief combining all specialist findings. Resolve contradictions explicitly and list implementation, acceptance and verification steps.' }
]);
function projectMemoryPath(project) { return path.join(project, '.prometheus', 'memory', 'workflow-history.json'); }
function readMemory(project) {
  const p = projectMemoryPath(project);
  try { const x = JSON.parse(fs.readFileSync(p, 'utf8')); return Array.isArray(x) ? x.slice(-40) : []; } catch { return []; }
}
function appendMemory(project, entry) {
  const p = projectMemoryPath(project); fs.mkdirSync(path.dirname(p), { recursive: true });
  const rows = readMemory(project); rows.push(entry); fs.writeFileSync(p, JSON.stringify(rows.slice(-40), null, 2));
}
async function runPlanningWorkflow({ project, task, inventory, chat, roleModels = {} }) {
  if (!project || !fs.statSync(project).isDirectory()) throw new Error('Select a valid project folder.');
  if (!String(task || '').trim()) throw new Error('Enter a task before starting orchestration.');
  const history = readMemory(project);
  const context = JSON.stringify({ inventory, recentProjectDecisions: history.slice(-8) }).slice(0, 18000);
  const callRole = async (role, prior) => {
    const output = await chat([
      { role: 'system', content: `You are the ${role.title} in Prometheus Bricks Coder. ${role.instruction} Respect user authorization and protected files. If uncertain, state uncertainty. Never claim tests or edits occurred unless tools actually performed them.` },
      { role: 'user', content: `User request:\n${task}\n\nProject context:\n${context}\n\nPrior specialist findings:\n${prior || '(none)'}` }
    ], String(roleModels[role.id] || '').trim() || undefined);
    return { role: role.title, roleId: role.id, model: String(roleModels[role.id] || '').trim() || 'default', output: String(output || '') };
  };
  // Planner defines the shared scope. Architect, independent reviewer and security reviewer
  // then inspect the same plan concurrently. Integrator reconciles their findings last.
  const planner = await callRole(ROLES[0], '');
  const parallelRoles = ROLES.filter(r => r.stage === 'parallel');
  const parallel = await Promise.all(parallelRoles.map(role => callRole(role, `Planner:\n${planner.output}`)));
  const findings = [planner, ...parallel];
  const integrator = await callRole(ROLES.find(r => r.id === 'integrator'), findings.map(r => `${r.role}:\n${r.output}`).join('\n\n').slice(-24000));
  const results = [...findings, integrator];
  const record = { id: `wf-${Date.now()}`, createdAt: new Date().toISOString(), task: String(task), roles: results.map(r => r.role), roleModels: Object.fromEntries(results.map(r => [r.roleId, r.model])), approved: false, status: 'plan-ready', coordination: 'planner -> parallel specialist reviews -> integrator' };
  appendMemory(project, record);
  return { workflowId: record.id, results, coordination: record.coordination, memoryEntries: readMemory(project).length, note: 'Five specialist roles completed: the planner worked first, three reviewers worked in parallel, and the integration lead reconciled their findings. Role-specific model overrides are supported. This is planning and review only; no source files were changed and no coding agent was launched.' };
}
module.exports = { ROLES, readMemory, appendMemory, runPlanningWorkflow };
