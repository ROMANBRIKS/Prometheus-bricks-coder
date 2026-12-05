'use strict';
const fs = require('fs');
const path = require('path');

function modelConfig(config) {
  const baseUrl = String(config?.baseUrl || '').replace(/\/+$/, '');
  if (!/^https?:\/\//i.test(baseUrl)) throw new Error('Configure a valid OpenAI-compatible provider URL first.');
  if (!String(config?.model || '').trim()) throw new Error('Choose a model before starting the agent workflow.');
  return { model: String(config.model), apiKey: String(config.apiKey || 'local-provider'), configuration: { baseURL: baseUrl }, temperature: 0 };
}
function projectContext(project, inventory, history) {
  return JSON.stringify({ project: path.basename(project), inventory, recentDecisions: history.slice(-8) }).slice(0, 20000);
}
async function runLangGraphPlanning({ project, task, inventory, chat, roleModels = {}, history = [] }) {
  if (!project || !fs.statSync(project).isDirectory()) throw new Error('Select a valid project folder.');
  if (!String(task || '').trim()) throw new Error('Enter a task before starting the workflow.');
  let langgraph;
  try { langgraph = await import('@langchain/langgraph'); }
  catch (e) { throw new Error('LangGraph runtime is not installed. Run npm install in the Prometheus application folder. ' + e.message); }
  const { Annotation, StateGraph, START, END } = langgraph;
  const context = projectContext(project, inventory, history);
  const roles = {
    planner: ['Planner', 'Turn the request into a clear plan, scope, assumptions, risks and acceptance criteria.'],
    architect: ['Architect', 'Review architecture, files, dependencies, interfaces and compatibility risks.'],
    reviewer: ['Independent reviewer', 'Challenge assumptions, identify missing requirements, regressions and test gaps.'],
    security: ['Security reviewer', 'Review secrets, authorization, dependency, data-loss and application-security risks.'],
    integrator: ['Integration lead', 'Synthesize the plan and parallel reviews. Resolve conflicts and define an executable, testable sequence.']
  };
  const call = async (id, prior = '') => {
    const [title, instruction] = roles[id];
    return String(await chat([
      { role: 'system', content: `You are the ${title} in Prometheus Bricks Coder. ${instruction} Do not claim changes or tests occurred. Respect user authorization and protected files. State uncertainty.` },
      { role: 'user', content: `User task:\n${task}\n\nProject context:\n${context}\n\nPrior findings:\n${prior || '(none)'}` }
    ], String(roleModels[id] || '').trim() || undefined));
  };
  const channel = () => Annotation({ reducer: (_old, value) => value, default: () => '' });
  const State = Annotation.Root({ task: channel(), planner: channel(), architect: channel(), reviewer: channel(), security: channel(), integrator: channel() });
  const graph = new StateGraph(State)
    .addNode('planner', async () => ({ planner: await call('planner') }))
    .addNode('architect', async s => ({ architect: await call('architect', `Planner:\n${s.planner}`) }))
    .addNode('reviewer', async s => ({ reviewer: await call('reviewer', `Planner:\n${s.planner}`) }))
    .addNode('security', async s => ({ security: await call('security', `Planner:\n${s.planner}`) }))
    .addNode('integrator', async s => ({ integrator: await call('integrator', `Planner:\n${s.planner}\n\nArchitect:\n${s.architect}\n\nIndependent review:\n${s.reviewer}\n\nSecurity review:\n${s.security}`) }))
    .addEdge(START, 'planner')
    .addEdge('planner', 'architect').addEdge('planner', 'reviewer').addEdge('planner', 'security')
    .addEdge(['architect', 'reviewer', 'security'], 'integrator')
    .addEdge('integrator', END).compile();
  const state = await graph.invoke({ task: String(task), planner: '', architect: '', reviewer: '', security: '', integrator: '' });
  const results = Object.keys(roles).map(id => ({ role: roles[id][0], roleId: id, model: String(roleModels[id] || 'default'), output: state[id] }));
  const record = { id: `lg-${Date.now()}`, createdAt: new Date().toISOString(), task: String(task), engine: 'LangGraph StateGraph', parallelReview: true, approved: false, status: 'plan-ready', roles: results.map(r => r.role) };
  const memoryFile = path.join(project, '.prometheus', 'memory', 'workflow-history.json');
  fs.mkdirSync(path.dirname(memoryFile), { recursive: true });
  let rows = []; try { rows = JSON.parse(fs.readFileSync(memoryFile, 'utf8')); } catch {}
  rows.push(record); fs.writeFileSync(memoryFile, JSON.stringify(rows.slice(-40), null, 2));
  return { workflowId: record.id, results, coordination: 'LangGraph StateGraph: planner → three parallel specialist nodes → integration lead', engine: 'LangGraph', memoryEntries: Math.min(rows.length, 40), note: 'LangGraph runtime executed the planning graph. The planner ran first; architecture, independent and security reviews ran as parallel graph branches; integration lead synthesized their outputs. No project source files were changed.' };
}
async function runDeepAgentTask({ workspace, task, approvedPlan, providerConfig }) {
  if (!workspace || !fs.statSync(workspace).isDirectory()) throw new Error('An isolated agent workspace is required.');
  const cfg = modelConfig(providerConfig);
  let deepagents, openai, coreTools, zodModule;
  try { [deepagents, openai, coreTools, zodModule] = await Promise.all([import('deepagents'), import('@langchain/openai'), import('@langchain/core/tools'), import('zod')]); }
  catch (e) { throw new Error('Deep Agents, LangChain OpenAI adapter, LangChain tools or Zod is not installed. Run npm install in the Prometheus application folder. ' + e.message); }
  const { createDeepAgent, FilesystemBackend } = deepagents;
  const { ChatOpenAI } = openai;
  const { tool } = coreTools;
  const { z } = zodModule;
  const { runReaStaticAnalysis, runBla } = require('./advanced-integrations.cjs');
  const model = new ChatOpenAI(cfg);
  const workspaceRoot = path.resolve(workspace);
  const backend = new FilesystemBackend({ rootDir: workspaceRoot, virtualMode: true });
  const reaTool = tool(async ({ target }) => JSON.stringify(await runReaStaticAnalysis(workspaceRoot, target || '.')), {
    name: 'rea_static_analysis',
    description: 'Run local REA static JavaScript/Electron application analysis on a directory or ASAR inside this isolated workspace. Returns saved evidence/report path. Does not perform network scanning or recover original source.',
    schema: z.object({ target: z.string().default('.').describe('Project-relative directory or ASAR path inside this workspace.') })
  });
  const blaAuditTool = tool(async ({ target }) => JSON.stringify(await runBla(workspaceRoot, 'audit', target || '.', false)), {
    name: 'bla_audit', description: 'Run BLA read-only release-exposure audit against an artifact inside this isolated workspace.',
    schema: z.object({ target: z.string().default('.').describe('Project-relative artifact or directory inside this workspace.') })
  });
  const blaLintTool = tool(async ({ target }) => JSON.stringify(await runBla(workspaceRoot, 'lint', target || '.', false)), {
    name: 'bla_lint', description: 'Run BLA read-only packaging and protection lint against this isolated workspace.',
    schema: z.object({ target: z.string().default('.').describe('Project-relative project/build directory inside this workspace.') })
  });
  const agent = createDeepAgent({
    model,
    backend,
    tools: [reaTool, blaAuditTool, blaLintTool],
    systemPrompt: `You are the implementation agent inside Prometheus Bricks Coder. You may read and modify files only within the supplied isolated workspace using the filesystem tools. Do not access secrets, credentials, environment files, parent folders or external systems. Do not deploy. You have REA static analysis, BLA audit and BLA lint tools for defensive local project inspection. Never use them on artifacts outside this workspace. BLA hardening is not available to this agent; the user must run it separately through the Prometheus Security Centre and approve it. Do not claim tests passed unless actually executed by a tool; this agent has no shell tool, so report tests as not run. Plan with todos, delegate bounded subtasks where useful, inspect existing code before editing, preserve unrelated behavior, and report exact changed files and limitations.\nApproved implementation plan:\n${approvedPlan}`
  });
  const result = await agent.invoke({ messages: [{ role: 'user', content: `Implement this task in the isolated project workspace.\n\nOriginal request:\n${task}\n\nApproved plan:\n${approvedPlan}\n\nInspect the project first, make the required source changes, and finish with a concise change report. Do not deploy or access anything outside this workspace.` }] });
  const messages = result?.messages || [];
  const last = [...messages].reverse().find(m => m?.type === 'ai' || m?._getType?.() === 'ai');
  const output = typeof last?.content === 'string' ? last.content : JSON.stringify(last?.content || result).slice(0, 30000);
  return { ok: true, output, engine: 'Deep Agents (LangGraph-backed)', workspace: path.resolve(workspace), messageCount: messages.length, note: 'Deep Agents ran with its filesystem backend rooted to the isolated workspace. No shell tool or deployment tool was provided; tests must be run by the Prometheus verification stage.' };
}
module.exports = { runLangGraphPlanning, runDeepAgentTask };
