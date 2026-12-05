const { app, BrowserWindow, ipcMain, dialog, shell, safeStorage } = require("electron");
const path = require("path");
const fs = require("fs");
const { spawn } = require("child_process");
const https = require("https");
const http = require("http");
const crypto = require("crypto");
const { ModelManager } = require('./lib/model-manager.cjs');
const { IntelligenceEngine } = require('./lib/intelligence-engine.cjs');
const { normalizeResult } = require('./lib/agent-contract.cjs');
const optionalIntegrations = require('./lib/optional-integrations.cjs');

let win;
let modelManager = null;
let intelligenceEngine = null;

function getModelSecretStore() {
  const file = path.join(app.getPath('userData'), 'model-secrets.json');
  let values = {};
  try { values = JSON.parse(fs.readFileSync(file, 'utf8')); } catch {}
  const save = () => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, JSON.stringify(values, null, 2), { mode: 0o600 }); };
  return {
    has: key => Boolean(values[key]),
    get: key => { if (!values[key]) return ''; try { return safeStorage.isEncryptionAvailable() ? safeStorage.decryptString(Buffer.from(values[key], 'base64')) : ''; } catch { return ''; } },
    set: (key, value) => { if (!safeStorage.isEncryptionAvailable()) throw new Error('OS-backed credential storage is unavailable. The model profile was not saved with credentials.'); values[key] = safeStorage.encryptString(String(value)).toString('base64'); save(); },
    delete: key => { delete values[key]; save(); }
  };
}

function getModelManager() {
  if (!modelManager) modelManager = new ModelManager({ file: path.join(app.getPath('userData'), 'model-profiles.json'), secretStore: getModelSecretStore() });
  return modelManager;
}

function getIntelligenceEngine() {
  if (!intelligenceEngine) {
    intelligenceEngine = new IntelligenceEngine({ file: path.join(app.getPath('userData'), 'intelligence-state.json'), modelManager: getModelManager() });
    intelligenceEngine.on('event', event => win?.webContents.send('intelligence:event', event));
  }
  return intelligenceEngine;
}
function createWindow() {
  win = new BrowserWindow({
    width: 1440, height: 920, minWidth: 1050, minHeight: 700,
    backgroundColor: "#090d18",
    webPreferences: { preload: path.join(__dirname, "preload.cjs"), contextIsolation: true, nodeIntegration: false }
  });
  if (!app.isPackaged) win.loadURL("http://127.0.0.1:5173");
  else win.loadFile(path.join(__dirname, "../dist/index.html"));
}
app.whenReady().then(createWindow);
app.on("window-all-closed", () => { if (process.platform !== "darwin") app.quit(); });
app.on("before-quit", () => { monitorService?.stopAll(); });

function safePath(project, relative) {
  const base = path.resolve(project);
  const target = path.resolve(base, relative || ".");
  if (target !== base && !target.startsWith(base + path.sep)) throw new Error("Path is outside the selected project.");
  return target;
}
ipcMain.handle("project:choose", async () => {
  const r = await dialog.showOpenDialog(win, { properties:["openDirectory"] });
  return r.canceled ? null : r.filePaths[0];
});
ipcMain.handle("project:create", async (_, name) => {
  const r = await dialog.showOpenDialog(win, { properties:["openDirectory","createDirectory"] });
  if (r.canceled) return null;
  const p = path.join(r.filePaths[0], String(name || "new-project").replace(/[<>:"/\\|?*]/g,"-"));
  fs.mkdirSync(p, {recursive:true}); return p;
});
ipcMain.handle("project:list", async (_, project) => {
  if (!project) return [];
  const out = [];
  function walk(dir, prefix="") {
    for (const ent of fs.readdirSync(dir,{withFileTypes:true})) {
      if (["node_modules",".git","dist","build"].includes(ent.name)) continue;
      const rel = path.join(prefix,ent.name);
      if (ent.isDirectory()) walk(path.join(dir,ent.name),rel);
      else out.push({path:rel.replace(/\\/g,"/"), size:fs.statSync(path.join(dir,ent.name)).size});
      if (out.length > 1500) return;
    }
  }
  walk(project); return out;
});
ipcMain.handle("project:read", async (_, project, rel) => fs.readFileSync(safePath(project,rel),"utf8"));
ipcMain.handle("project:write", async (_, project, rel, content) => {
  const target = safePath(project,rel); fs.mkdirSync(path.dirname(target),{recursive:true});
  if (fs.existsSync(target)) {
    const backupDir = path.join(project,".prometheus-backups",new Date().toISOString().replace(/[:.]/g,"-"));
    fs.mkdirSync(path.dirname(path.join(backupDir,rel)),{recursive:true});
    fs.copyFileSync(target,path.join(backupDir,rel));
  }
  fs.writeFileSync(target,String(content),"utf8"); return true;
});
ipcMain.handle("project:export", async (_, project) => {
  const r = await dialog.showSaveDialog(win,{defaultPath:path.basename(project)+".zip",filters:[{name:"ZIP",extensions:["zip"]}]});
  if (r.canceled) return null;
  // Use PowerShell's Compress-Archive on Windows; no dependency bundled.
  const ps = `Compress-Archive -Path '${project.replace(/'/g,"''")}\\*' -DestinationPath '${r.filePath.replace(/'/g,"''")}' -Force`;
  await new Promise((resolve,reject)=>{ const p=spawn("powershell.exe",["-NoProfile","-Command",ps]); p.on("close",c=>c===0?resolve():reject(new Error("ZIP export failed. Install/enable PowerShell."))); });
  return r.filePath;
});
ipcMain.handle("system:check", async (_, command) => new Promise(resolve => {
  const exe = process.platform === "win32" ? "where.exe" : "which";
  const p = spawn(exe,[command],{windowsHide:true}); let out="";
  p.stdout.on("data",d=>out+=d.toString()); p.on("close",c=>resolve({available:c===0, path:out.trim()}));
}));
ipcMain.handle("engine:run", async (_, engine, args, cwd) => {
  const commands = { opencode:"opencode", aider:"aider", "swe-agent":"swe-agent", openhands:"openhands" };
  const cmd = commands[engine]; if (!cmd) throw new Error("Unknown engine");
  return new Promise(resolve => {
    const p = spawn(cmd,args||[],{cwd, shell:false, windowsHide:true});
    let output="";
    p.stdout.on("data",d=>{output+=d.toString(); win?.webContents.send("engine:output",d.toString());});
    p.stderr.on("data",d=>{output+=d.toString(); win?.webContents.send("engine:output",d.toString());});
    p.on("error",e=>resolve({ok:false,output:e.message}));
    p.on("close",code=>resolve({ok:code===0,code,output}));
  });
});
ipcMain.handle("shell:open", async (_, target) => shell.openPath(target));
ipcMain.handle("ollama:models", async () => {
  const url = new URL("http://127.0.0.1:11434/api/tags");
  return new Promise(resolve => { http.get(url,res=>{let d="";res.on("data",x=>d+=x);res.on("end",()=>{try{resolve(JSON.parse(d).models||[])}catch{resolve([])}})}).on("error",()=>resolve([])); });
});
ipcMain.handle("provider:chat", async (_, config, messages) => {
  const endpoint = String(config.baseUrl||"").replace(/\/+$/,"") + "/chat/completions";
  const u = new URL(endpoint);
  const payload = JSON.stringify({model:config.model,messages,temperature:0.1});
  const lib = u.protocol === "https:" ? https : http;
  return new Promise((resolve,reject)=>{
    const req=lib.request(u,{method:"POST",headers:{"Content-Type":"application/json","Authorization":"Bearer "+(config.apiKey||"")}},res=>{
      let data="";res.on("data",d=>data+=d);res.on("end",()=>{try{const j=JSON.parse(data); if(res.statusCode>=400) reject(new Error(j.error?.message||data)); else resolve(j.choices?.[0]?.message?.content||"");}catch(e){reject(e)}});
    });
    req.on("error",reject);req.write(payload);req.end();
  });
});

// Prometheus Intelligence Engine: the durable controller boundary for all optional
// planning, agent, model and execution backends.
ipcMain.handle('intelligence:status', async () => getIntelligenceEngine().snapshot());
ipcMain.handle('intelligence:models', async () => getModelManager().snapshot());
ipcMain.handle('intelligence:save-model', async (_, profile, apiKey) => getModelManager().upsert(profile, apiKey));
ipcMain.handle('intelligence:remove-model', async (_, profileId) => getModelManager().remove(String(profileId || '')));
ipcMain.handle('intelligence:assign-model', async (_, role, profileId) => getModelManager().assign(String(role || ''), profileId ? String(profileId) : null));
ipcMain.handle('intelligence:create-task', async (_, input) => getIntelligenceEngine().createTask(input));
ipcMain.handle('intelligence:transition', async (_, taskId, state, patch) => getIntelligenceEngine().transition(String(taskId || ''), String(state || ''), patch || {}));
ipcMain.handle('intelligence:events', async () => getIntelligenceEngine().snapshot().recentEvents);
ipcMain.handle('optional-integrations:status', async () => optionalIntegrations.detectAll());
ipcMain.handle('optional-integrations:egm-artifact', async (_, project, relativeFile, content) => optionalIntegrations.writeEgmArtifact(project, relativeFile, content));
ipcMain.handle('optional-integrations:egm-review', async (_, project, document, harnessCommand, harnessArgs = []) => optionalIntegrations.runEgmReview({ workspace: project, document, harnessCommand, harnessArgs }));
ipcMain.handle('optional-integrations:deepseek-launch', async (_, project, command = 'dsh', args = ['web', '--no-open']) => optionalIntegrations.launchDeepSeek({ workspace: project, command, args }));
ipcMain.handle('optional-integrations:heretic-run', async (_, project, model, outputDir, approved, args = []) => optionalIntegrations.runHeretic({ workspace: project, model, outputDir, approved, args }));

// Additional Prometheus project-intelligence and preview IPC handlers.
ipcMain.handle("project:analyze", async (_, project) => {
  const files = [];
  const extensions = {};
  const manifests = {};
  function walk(dir, prefix = "") {
    for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
      if (["node_modules", ".git", "dist", "build", ".next", ".venv", "venv"].includes(ent.name)) continue;
      const rel = path.join(prefix, ent.name).replace(/\\/g, "/");
      if (ent.isDirectory()) walk(path.join(dir, ent.name), rel);
      else {
        files.push(rel);
        const ext = path.extname(ent.name).toLowerCase() || "[no extension]";
        extensions[ext] = (extensions[ext] || 0) + 1;
        if (["package.json", "pyproject.toml", "requirements.txt", "Cargo.toml", "go.mod", "composer.json"].includes(ent.name)) {
          try { manifests[rel] = fs.readFileSync(path.join(project, rel), "utf8").slice(0, 12000); } catch {}
        }
      }
      if (files.length >= 3000) return;
    }
  }
  walk(project);
  let packageInfo = null;
  try { packageInfo = JSON.parse(fs.readFileSync(path.join(project, "package.json"), "utf8")); } catch {}
  return { root: path.basename(project), totalFiles: files.length, files: files.slice(0, 500), extensionCounts: extensions, manifests, package: packageInfo ? { name: packageInfo.name, scripts: packageInfo.scripts, dependencies: Object.keys(packageInfo.dependencies || {}), devDependencies: Object.keys(packageInfo.devDependencies || {}) } : null, note: "Static inventory only; this scan does not prove runtime behaviour or map every dynamic connection." };
});
let previewProcess = null;
ipcMain.handle("preview:start", async (_, project) => {
  if (previewProcess) { try { previewProcess.kill(); } catch {} previewProcess = null; }
  const pkgPath = path.join(project, "package.json");
  if (!fs.existsSync(pkgPath)) return { url: null, message: "No package.json found. Start the project's preview server manually and enter its URL." };
  let pkg; try { pkg = JSON.parse(fs.readFileSync(pkgPath, "utf8")); } catch { return { url: null, message: "package.json could not be read." }; }
  if (!pkg.scripts || (!pkg.scripts.dev && !pkg.scripts.start)) return { url: null, message: "No dev or start script found. Start the application manually and enter its URL." };
  const command = process.platform === "win32" ? "npm.cmd" : "npm";
  const args = ["run", pkg.scripts.dev ? "dev" : "start", "--", "--host", "127.0.0.1"];
  return await new Promise(resolve => {
    let output = ""; let settled = false;
    try {
      previewProcess = spawn(command, args, { cwd: project, windowsHide: true, shell: process.platform === "win32" });
      const finish = (result) => { if (!settled) { settled = true; resolve(result); } };
      const inspect = d => {
        output += d.toString(); win?.webContents.send("engine:output", d.toString());
        const match = output.match(/https?:\/\/(?:localhost|127\.0\.0\.1):\d+/i);
        if (match) finish({ url: match[0].replace("localhost", "127.0.0.1"), message: "Preview server launched." });
      };
      previewProcess.stdout.on("data", inspect); previewProcess.stderr.on("data", inspect);
      previewProcess.on("error", e => finish({ url: null, message: e.message }));
      previewProcess.on("close", code => { if (!settled) finish({ url: null, message: `Preview process exited (${code}). ${output.slice(-1000)}` }); });
      setTimeout(() => finish({ url: "http://127.0.0.1:5173", message: "Preview process started; confirm its actual port in the log if different." }), 4500);
    } catch (e) { finish({ url: null, message: e.message }); }
  });
});
ipcMain.handle("engine:run-task", async (_, engine, task, cwd, approvedPlan, providerConfig, reviewModels = {}) => {
  const controller = getIntelligenceEngine();
  const controllerTask = controller.createTask({ projectId: path.basename(cwd), description: task, role: 'developer', backend: engine, state: 'assigned', permissions: ['workspace:read', 'workspace:write'], completionCriteria: ['Agent returns', 'verification completes', 'review evidence is recorded'] });
  const executionBrief = buildExecutionBrief(task, approvedPlan);
  const definitions = {
    opencode: prompt => ({ cmd: "opencode", args: ["run", prompt] }),
    aider: prompt => ({ cmd: "aider", args: ["--message", prompt] }),
    "swe-agent": prompt => ({ cmd: "swe-agent", args: ["--problem_statement", prompt] }),
    openhands: prompt => ({ cmd: "openhands", args: ["--task", prompt] }),
    cline: prompt => ({ cmd: "cline", args: ["--task", prompt] })
  };
  if (!definitions[engine]) throw new Error("Unknown coding engine");
  const isolated = createIsolatedWorkspace(cwd, path.join(app.getPath('userData'), 'agent-workspaces'));
  controller.transition(controllerTask.taskId, 'running', { workspace: isolated.workspace, ownedPaths: ['workspace'] });

  const runAgent = async (_engine, prompt, workspace, attempt = 0) => {
    const def = definitions[engine](prompt);
    if (attempt > 0) win?.webContents.send('engine:output', `\n[Prometheus] Starting automatic repair ${attempt} of 2...\n`);
    return await new Promise(resolve => {
      let settled = false;
      let output = '';
      let timedOut = false;
      let timer = null;
      const finish = result => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve({ ...result, output: output.slice(-500000) });
      };
      let child;
      try {
        child = spawn(def.cmd, def.args, { cwd: workspace, shell: false, windowsHide: true });
      } catch (error) {
        finish({ ok: false, output: error.message });
        return;
      }
      const collect = data => {
        output += data.toString();
        if (output.length > 500000) output = output.slice(-500000);
        win?.webContents.send("engine:output", data.toString());
      };
      child.stdout?.on('data', collect);
      child.stderr?.on('data', collect);
      child.on('error', error => finish({ ok: false, output: error.message }));
      child.on('close', code => finish({ ok: !timedOut && code === 0, code, timedOut }));
      timer = setTimeout(() => {
        timedOut = true;
        try { child.kill('SIGTERM'); } catch {}
        setTimeout(() => { try { child.kill('SIGKILL'); } catch {} }, 3000).unref?.();
      }, 15 * 60 * 1000);
    });
  };

  const result = await runRepairLoop({
    engine,
    initialPrompt: executionBrief,
    cwd: isolated.workspace,
    runAgent,
    verify: workspace => verifyProject(workspace, { timeoutMs: 180000 }),
    maxRepairs: 2
  });
  let independentReviews = null;
  let changeSummary = null;
  if (providerConfig?.baseUrl && providerConfig?.model) {
    try {
      const changeTools = require('./lib/change-review.cjs');
      changeSummary = changeTools.collectChanges(cwd, isolated.workspace);
      const reviewRoles = ['reviewer', 'security'];
      const reviews = await Promise.all(reviewRoles.map(async role => {
        try {
          const modelName = String(reviewModels[role] || '').trim() || undefined;
          const output = await requestProviderChat(providerConfig, changeTools.buildReviewMessages(task, approvedPlan, changeSummary.changes, role), modelName);
          return { role, model: modelName || providerConfig.model, status: 'completed', output };
        } catch (error) { return { role, model: String(reviewModels[role] || providerConfig.model), status: 'failed', error: error.message }; }
      }));
      independentReviews = { reviews, changedFileCount: changeSummary.changedFileCount, truncated: changeSummary.truncated, note: 'Independent post-implementation review of changed text files. Findings are advisory and do not alter source files.' };
      const reportDir = path.join(isolated.workspace, '.prometheus', 'reviews');
      fs.mkdirSync(reportDir, { recursive: true });
      fs.writeFileSync(path.join(reportDir, 'independent-review.json'), JSON.stringify(independentReviews, null, 2), 'utf8');
    } catch (error) { independentReviews = { status: 'failed', error: error.message, note: 'Code review did not complete; this does not change the test verification result.' }; }
  }
  const output = {
    ...result,
    independentReviews,
    changedFileCount: changeSummary?.changedFileCount ?? null,
    output: result.agent?.output || '',
    workspace: isolated.workspace,
    filesCopied: isolated.filesCopied,
    skipped: isolated.skipped,
    originalProjectUnchanged: true,
    controllerTaskId: controllerTask.taskId
  };
  controller.recordResult(normalizeResult({ taskId: controllerTask.taskId, agentId: engine, ok: Boolean(result.ok), status: result.ok ? 'completed' : 'failed', output: output.output, tests: result.verification?.results || [], recommendations: independentReviews?.reviews || [] }));
  return output;
});
ipcMain.handle("external:open", async (_, target) => {
  const u = new URL(String(target));
  if (!["http:", "https:"].includes(u.protocol)) throw new Error("Only HTTP and HTTPS URLs are allowed.");
  return shell.openExternal(u.toString());
});

// Verified, bounded integrations added in 0.2.1 and extended in 0.2.2. External tools remain optional.
const integrationTools = require('./lib/integrations.cjs');
ipcMain.handle('integration:check', async (_, toolId) => {
  if (toolId === 'bla') {
    const runtime = await integrationTools.run(process.platform === 'win32' ? 'node.exe' : 'node', ['--version'], app.getPath('userData'), 10000);
    const version = runtime.output.trim().split(/\s+/).pop() || 'unknown';
    if (!runtime.ok || !integrationTools.nodeVersionAtLeast(version, '22.23.4')) return { available: false, blocked: true, version, message: `BLA requires system Node.js 22.23.4 or newer. Detected: ${version}.` };
    const cli = await integrationTools.run(process.platform === 'win32' ? 'npx.cmd' : 'npx', ['--yes', 'bla-agents', 'doctor'], app.getPath('userData'), 120000);
    return { available: cli.ok, version, ...cli, message: cli.ok ? 'BLA doctor completed using the system Node runtime.' : 'System Node meets the minimum, but BLA doctor did not complete.' };
  }
  const def = integrationTools.TOOL_COMMANDS[toolId];
  if (!def) throw new Error('Unknown integration tool.');
  const result = await integrationTools.run(def.command, def.args, app.getPath('userData'), 12000);
  return { available: result.code === 0, ...result, purpose: def.purpose };
});
ipcMain.handle('integration:bla-doctor', async () => {
  const runtime = await integrationTools.run(process.platform === 'win32' ? 'node.exe' : 'node', ['--version'], app.getPath('userData'), 10000);
  const version = runtime.output.trim().split(/\s+/).pop() || 'unknown';
  if (!runtime.ok || !integrationTools.nodeVersionAtLeast(version, '22.23.4')) return { ok: false, blocked: true, output: `BLA requires system Node.js 22.23.4 or newer. Detected: ${version}.` };
  const command = process.platform === 'win32' ? 'npx.cmd' : 'npx';
  return integrationTools.run(command, ['--yes', 'bla-agents', 'doctor'], app.getPath('userData'), 120000);
});
ipcMain.handle('integration:import-skill', async (_, project, skillId) => integrationTools.importSkill(project, skillId));
ipcMain.handle('integration:import-artex-report', async () => {
  const picked = await dialog.showOpenDialog(win, { properties: ['openFile'], filters: [{ name: 'JSON report', extensions: ['json'] }] });
  if (picked.canceled || !picked.filePaths[0]) return null;
  const report = integrationTools.parseArtexReport(picked.filePaths[0]);
  const destination = path.join(app.getPath('userData'), 'imported-reports');
  fs.mkdirSync(destination, { recursive: true });
  const safeName = path.basename(picked.filePaths[0]).replace(/[^a-z0-9._-]/gi, '_');
  const outputPath = path.join(destination, `${Date.now()}-${safeName}`);
  fs.writeFileSync(outputPath, JSON.stringify(report, null, 2), 'utf8');
  return { ...report, savedTo: outputPath };
});



// Multi-role planning orchestration and durable project memory.
const workflowCore = require('./lib/orchestrator.cjs');
const { buildExecutionBrief } = require('./lib/execution-brief.cjs');
const { createIsolatedWorkspace } = require('./lib/workspace.cjs');
const { verifyProject } = require('./lib/verification.cjs');
const { runRepairLoop } = require('./lib/repair-loop.cjs');
function requestProviderChat(config, messages, modelOverride) {
  const endpoint = String(config.baseUrl || '').replace(/\/+$/, '') + '/chat/completions';
  const u = new URL(endpoint);
  const payload = JSON.stringify({ model: modelOverride || config.model, messages, temperature: 0.1 });
  const lib = u.protocol === 'https:' ? https : http;
  return new Promise((resolve, reject) => {
    const req = lib.request(u, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + (config.apiKey || '') } }, res => {
      let data = ''; res.on('data', d => data += d); res.on('end', () => {
        try { const j = JSON.parse(data); if (res.statusCode >= 400) reject(new Error(j.error?.message || data)); else resolve(j.choices?.[0]?.message?.content || ''); }
        catch (e) { reject(e); }
      });
    }); req.on('error', reject); req.setTimeout(120000, () => req.destroy(new Error('Provider request timed out.'))); req.write(payload); req.end();
  });
}
const langgraphRuntime = require('./lib/langgraph-runtime.cjs');
ipcMain.handle('workflow:plan', async (_, config, project, task, roleModels = {}) => {
  const controller = getIntelligenceEngine();
  const controllerTask = controller.createTask({ projectId: path.basename(project), description: task, role: 'chief_coordinator', backend: 'langgraph', state: 'planning', completionCriteria: ['Produce a reviewed plan without changing project source.'] });
  const safeInventory = { root: path.basename(project), files: fs.readdirSync(project).slice(0, 150), package: (() => { try { const j = JSON.parse(fs.readFileSync(path.join(project, 'package.json'), 'utf8')); return { name: j.name, scripts: j.scripts, dependencies: Object.keys(j.dependencies || {}) }; } catch { return null; } })() };
  try {
    const result = await langgraphRuntime.runLangGraphPlanning({ project, task, inventory: safeInventory, roleModels, history: workflowCore.readMemory(project), chat: (messages, modelOverride) => requestProviderChat(config, messages, modelOverride) });
    controller.transition(controllerTask.taskId, 'awaiting-approval', { result, backend: 'langgraph' });
    return { ...result, controllerTaskId: controllerTask.taskId };
  } catch (error) {
    controller.transition(controllerTask.taskId, 'failed', { error: error.message });
    throw error;
  }
});
ipcMain.handle('deepagent:run', async (_, project, task, approvedPlan, providerConfig) => {
  const controller = getIntelligenceEngine();
  const controllerTask = controller.createTask({ projectId: path.basename(project), description: task, role: 'developer', backend: 'deep-agents', state: 'assigned', permissions: ['workspace:read', 'workspace:write'], completionCriteria: ['Run verification after the isolated agent returns.'] });
  const brief = buildExecutionBrief(task, approvedPlan);
  const isolated = createIsolatedWorkspace(project, path.join(app.getPath('userData'), 'agent-workspaces'));
  controller.transition(controllerTask.taskId, 'running', { workspace: isolated.workspace });
  let result;
  try { result = await langgraphRuntime.runDeepAgentTask({ workspace: isolated.workspace, task, approvedPlan: brief, providerConfig }); }
  catch (error) { controller.transition(controllerTask.taskId, 'failed', { error: error.message, workspace: isolated.workspace }); throw error; }
  const verification = await verifyProject(isolated.workspace, { timeoutMs: 180000 });
  let review = null;
  try {
    const changes = require('./lib/change-review.cjs').collectChanges(project, isolated.workspace);
    const reviews = await Promise.all(['reviewer','security'].map(async role => {
      try { return { role, status: 'completed', output: await requestProviderChat(providerConfig, require('./lib/change-review.cjs').buildReviewMessages(task, brief, changes.changes, role)) }; }
      catch (e) { return { role, status: 'failed', error: e.message }; }
    }));
    review = { changedFileCount: changes.changedFileCount, reviews };
    const dir = path.join(isolated.workspace, '.prometheus', 'reviews'); fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(path.join(dir, 'deep-agent-review.json'), JSON.stringify(review, null, 2));
  } catch (e) { review = { status: 'failed', error: e.message }; }
  const output = { ...result, verification, review, workspace: isolated.workspace, filesCopied: isolated.filesCopied, originalProjectUnchanged: true, controllerTaskId: controllerTask.taskId };
  controller.recordResult(normalizeResult({ taskId: controllerTask.taskId, agentId: 'deep-agents', ok: Boolean(result.ok && verification?.overall === 'passed'), status: result.ok ? 'completed' : 'failed', output: result.output, tests: verification?.results || [], limitations: ['Deep Agents has no shell tool; Prometheus verification owns test execution.'] }));
  return output;
});
ipcMain.handle('workflow:memory', async (_, project) => workflowCore.readMemory(project));
ipcMain.handle('project:verify', async (_, project) => verifyProject(project, { timeoutMs: 180000 }));


// Operational integrations: REA static analysis, BLA release protection, ARTEX local console,
// scheduled URL health monitoring and explicit-approval deployment adapters.
const advanced = require('./lib/advanced-integrations.cjs');
let monitorService = null;
function getMonitorService() {
  if (!monitorService) {
    monitorService = new advanced.MonitorService(path.join(app.getPath('userData'), 'website-monitors.json'), event => win?.webContents.send('monitor:event', event));
    for (const row of monitorService.rows) if (row.enabled) monitorService.start(row.id);
  }
  return monitorService;
}
ipcMain.handle('rea:analyze', async (_, project, target) => advanced.runReaStaticAnalysis(project, target, path.join(app.getPath('userData'), 'managed-tools')));
ipcMain.handle('bla:run', async (_, project, action, target) => {
  let approved = false;
  if (action === 'harden') { const choice = await dialog.showMessageBox(win, { type: 'warning', title: 'Approve BLA hardening', message: 'Run BLA hardening on this project artifact?', detail: 'BLA will write a separate .bla-hardened output. Prometheus will not pass --apply and will not overwrite your original build.', buttons: ['Cancel', 'Run BLA harden'], defaultId: 0, cancelId: 0 }); approved = choice.response === 1; }
  return advanced.runBla(project, action, target, approved, '', path.join(app.getPath('userData'), 'managed-tools'));
});
ipcMain.handle('artex:connect', async (_, url) => advanced.connectArtex(url));
ipcMain.handle('monitor:list', async () => getMonitorService().list());
ipcMain.handle('monitor:add', async (_, url, interval) => getMonitorService().add(url, interval));
ipcMain.handle('monitor:remove', async (_, id) => getMonitorService().remove(id));
ipcMain.handle('monitor:toggle', async (_, id, enabled) => getMonitorService().setEnabled(id, enabled));
ipcMain.handle('monitor:check', async (_, id) => getMonitorService().check(id));
ipcMain.handle('deploy:run', async (_, project, provider) => {
  const choice = await dialog.showMessageBox(win, { type: 'warning', title: 'Approve production deployment', message: `Deploy this project to ${provider} production?`, detail: 'This is a live release action. Make sure the project is reviewed, built and the provider CLI is authenticated.', buttons: ['Cancel', 'Deploy to production'], defaultId: 0, cancelId: 0 });
  return advanced.deployProject(project, provider, choice.response === 1, path.join(app.getPath('userData'), 'managed-tools'));
});


// Per-user dependency manager: installs npm tools into an app-owned directory and
// never performs silent system-wide installs or downloads heavyweight optional tools.
const { DependencyManager } = require('./lib/dependency-manager.cjs');
let dependencyManager = null;
function getDependencyManager() {
  if (!dependencyManager) dependencyManager = new DependencyManager({ appRoot: app.getAppPath(), storageRoot: path.join(app.getPath('userData'), 'managed-tools'), coreInstallAllowed: !app.isPackaged });
  return dependencyManager;
}
ipcMain.handle('dependencies:status', async () => getDependencyManager().status());
ipcMain.handle('dependencies:install', async (_, id) => {
  if (id === 'artex') {
    const choice = await dialog.showMessageBox(win, { type: 'warning', title: 'Install ARTEX security workbench', message: 'Install and start ARTEX locally?', detail: 'ARTEX is an autonomous penetration-testing framework. Prometheus will download its official source and start its local Docker Compose services. Use it only in isolated environments and against systems you own or have explicit written authorization to test. Docker may download several gigabytes. ARTEX model credentials and first-run admin setup are configured separately.', buttons: ['Cancel', 'Install ARTEX'], defaultId: 0, cancelId: 0 });
    if (choice.response !== 1) return { ok: false, cancelled: true, id: 'artex', output: 'Installation cancelled by user.' };
  }
  return getDependencyManager().install(id);
});
ipcMain.handle('dependencies:open-manual', async (_, id) => {
  const url = await getDependencyManager().openManual(id);
  await shell.openExternal(url);
  return { opened: true, url };
});

// Visual Studio: persistent stylesheet editing, bounded history and source component inventory.
function listStylesheets(project) {
  const root = path.resolve(project); const found = [];
  function walk(dir) {
    for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
      if (['node_modules','.git','dist','build','.next','.venv','venv','.prometheus-backups'].includes(ent.name)) continue;
      const full = path.join(dir, ent.name);
      if (ent.isDirectory()) walk(full);
      else if (/\.(css|scss|sass|less)$/i.test(ent.name) && found.length < 500) found.push(path.relative(root, full).replace(/\\/g,'/'));
    }
  }
  walk(root); return found;
}
function visualHistoryDir(project, rel) {
  const key = Buffer.from(rel).toString('hex').slice(0,80);
  return path.join(project, '.prometheus', 'visual-history', key);
}
ipcMain.handle('visual:list-stylesheets', async (_, project) => listStylesheets(project));
ipcMain.handle('visual:read-stylesheet', async (_, project, rel) => fs.readFile(safePath(project, rel), 'utf8'));
const visualTools = require('./lib/visual.cjs');
ipcMain.handle('visual:save-stylesheet', async (_, project, rel, css) => {
  if (!/\.(css|scss|sass|less)$/i.test(rel)) throw new Error('Only stylesheet files can be edited here.');
  const validation = visualTools.validateStylesheet(css); if (!validation.ok) throw new Error(validation.message);
  const target=safePath(project,rel); if(!fs.existsSync(target))throw new Error('Stylesheet no longer exists.');
  const current=fs.readFileSync(target,'utf8'); if(current===css)return {saved:false,message:'No changes to save.'};
  const dir=visualHistoryDir(project,rel); fs.mkdirSync(dir,{recursive:true});
  const stamp=new Date().toISOString().replace(/[:.]/g,'-');
  fs.writeFileSync(path.join(dir,stamp+'.css'),current,'utf8');
  const backups=fs.readdirSync(dir).filter(x=>x.endsWith('.css')).sort();
  while(backups.length>30){const old=backups.shift();fs.rmSync(path.join(dir,old),{force:true});}
  fs.writeFileSync(target,css,'utf8');
  return {saved:true,backup:stamp+'.css',message:'Saved stylesheet. Previous version recorded for undo.'};
});
ipcMain.handle('visual:undo-stylesheet', async (_, project, rel) => {
  const dir=visualHistoryDir(project,rel); if(!fs.existsSync(dir))return {ok:false,message:'No visual edit history found.'};
  const backups=fs.readdirSync(dir).filter(x=>x.endsWith('.css')).sort(); if(!backups.length)return {ok:false,message:'No earlier stylesheet version available.'};
  const latest=backups.pop(), target=safePath(project,rel), current=fs.readFileSync(target,'utf8');
  fs.writeFileSync(path.join(dir,new Date().toISOString().replace(/[:.]/g,'-')+'.css'),current,'utf8');
  fs.copyFileSync(path.join(dir,latest),target); fs.rmSync(path.join(dir,latest),{force:true});
  return {ok:true,message:'Restored the previous saved stylesheet version.'};
});
ipcMain.handle('visual:components', async (_, project) => {
  const root=path.resolve(project), found=[]; const exts=/\.(tsx|jsx|vue|svelte)$/i;
  function walk(dir){for(const ent of fs.readdirSync(dir,{withFileTypes:true})){
    if(['node_modules','.git','dist','build','.next','.venv','venv'].includes(ent.name))continue;
    const full=path.join(dir,ent.name); if(ent.isDirectory())walk(full); else if(exts.test(ent.name)&&found.length<1000){
      let src='';try{src=fs.readFileSync(full,'utf8');}catch{}
      const names=new Set(); const patterns=[/(?:export\s+)?(?:default\s+)?function\s+([A-Z][A-Za-z0-9_]*)\s*\(/g,/(?:const|let|var)\s+([A-Z][A-Za-z0-9_]*)\s*=\s*(?:\([^)]*\)|[A-Za-z_$][\w$]*)\s*=>/g,/(?:export\s+)?class\s+([A-Z][A-Za-z0-9_]*)\s+extends\s+(?:React\.)?Component/g];
      for(const re of patterns){let m;while((m=re.exec(src))&&names.size<100)names.add(m[1]);}
      for(const name of names)found.push({name,file:path.relative(root,full).replace(/\\/g,'/'),kind:'Source declaration'});
    }
  }} walk(root); return {components:found.slice(0,500),note:'Static source scan only. This is not a live DOM/component tree and does not guarantee every framework component is detected.'};
});
function visualSourceHistoryDir(project, rel) {
  const key = Buffer.from(rel).toString('hex').slice(0, 80);
  return path.join(project, '.prometheus', 'visual-history', 'source', key);
}
ipcMain.handle('visual:framework-index', async (_, project) => {
  const root=path.resolve(project), entries=[], trees=[], files=[]; const exts=/\.(tsx|jsx|vue|svelte|html?)$/i;
  function walk(dir){for(const ent of fs.readdirSync(dir,{withFileTypes:true})){
    if(['node_modules','.git','dist','build','.next','.venv','venv','.prometheus'].includes(ent.name))continue;
    const full=path.join(dir,ent.name); if(ent.isDirectory()&&!ent.isSymbolicLink())walk(full);
    else if(ent.isFile()&&exts.test(ent.name)&&files.length<500){try{if(fs.statSync(full).size>2*1024*1024)continue;files.push({full,rel:path.relative(root,full).replace(/\\/g,'/')});}catch{}}
  }} walk(root);
  for(const f of files){try{
    const src=fs.readFileSync(f.full,'utf8'), indexed=visualTools.indexFrameworkElements(src,f.rel);
    if(indexed.ok){
      for(const item of indexed.elements){entries.push({...item,file:f.rel});if(entries.length>=3000)break;}
      if(indexed.tree?.length)trees.push({file:f.rel,framework:indexed.framework,parser:indexed.parser||'conservative-markup-scanner',diagnostics:indexed.diagnostics||[],nodes:indexed.tree,note:indexed.note||''});
    }
  }catch{}}
  const astFiles=trees.filter(x=>/AST/.test(x.parser||'')).length;
  const parseErrors=trees.reduce((n,x)=>n+(x.diagnostics?.length||0),0);
  return {entries,trees,filesScanned:files.length,summary:{elements:entries.length,editable:entries.filter(x=>x.editable).length,duplicates:entries.filter(x=>x.sourceMapping==='duplicate-id-blocked').length,astFiles,parseErrors},note:`React JSX/TSX use the TypeScript compiler AST; Vue and Svelte use their native compiler ASTs when dependencies are installed. HTML and compiler-unavailable Vue/Svelte projects use a labelled conservative fallback. Only unique literal IDs are direct attribute-edit candidates. ${astFiles} file(s) were parsed with a compiler AST.`};
});
ipcMain.handle('visual:find-source-text', async (_, project, text) => {
  if (typeof text !== 'string' || !text.trim() || text.length > 2000) return { matches: [], message: 'Select a short, non-empty text element first.' };
  const root = path.resolve(project), matches = [], exts = /\.(tsx?|jsx?|vue|svelte|html)$/i;
  function walk(dir) {
    for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
      if (['node_modules','.git','dist','build','.next','.venv','venv','.prometheus'].includes(ent.name)) continue;
      const full = path.join(dir, ent.name);
      if (ent.isDirectory() && !ent.isSymbolicLink()) walk(full);
      else if (ent.isFile() && exts.test(ent.name) && matches.length < 100) {
        try {
          if (fs.statSync(full).size > 1024 * 1024) continue;
          const source = fs.readFileSync(full, 'utf8');
          if (source.includes(text)) {
            const count = source.split(text).length - 1;
            matches.push({ file: path.relative(root, full).replace(/\\/g, '/'), occurrences: count, editable: count === 1 });
          }
        } catch {}
      }
    }
  }
  walk(root);
  return { matches, message: matches.length ? 'Choose a file with exactly one occurrence. Ambiguous files cannot be edited.' : 'Exact visible text was not found in supported source files. No files changed.' };
});
ipcMain.handle('visual:replace-source-text', async (_, project, rel, oldText, newText) => {
  const validation = visualTools.validateSourceTextEdit(rel, oldText, newText);
  if (!validation.ok) throw new Error(validation.message);
  const target = safePath(project, rel);
  if (!fs.existsSync(target) || !fs.statSync(target).isFile()) throw new Error('Source file no longer exists.');
  const current = fs.readFileSync(target, 'utf8');
  const changed = visualTools.replaceUniqueSourceText(current, oldText, newText);
  if (!changed.ok) throw new Error(changed.message);
  const dir = visualSourceHistoryDir(project, rel); fs.mkdirSync(dir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-') + '.bak';
  fs.writeFileSync(path.join(dir, stamp), current, 'utf8');
  const backups = fs.readdirSync(dir).filter(x => x.endsWith('.bak')).sort();
  while (backups.length > 30) fs.rmSync(path.join(dir, backups.shift()), { force: true });
  fs.writeFileSync(target, changed.content, 'utf8');
  return { saved: true, backup: stamp, message: `Saved exact text edit to ${rel}. Previous source version backed up.` };
});
ipcMain.handle('visual:undo-source-text', async (_, project, rel) => {
  if (!/\.(tsx?|jsx?|vue|svelte|html)$/i.test(rel)) throw new Error('Unsupported source file type.');
  const dir = visualSourceHistoryDir(project, rel);
  if (!fs.existsSync(dir)) return { ok: false, message: 'No source edit history found.' };
  const backups = fs.readdirSync(dir).filter(x => x.endsWith('.bak')).sort();
  if (!backups.length) return { ok: false, message: 'No earlier source version available.' };
  const target = safePath(project, rel), latest = backups.pop();
  const current = fs.readFileSync(target, 'utf8');
  fs.writeFileSync(path.join(dir, new Date().toISOString().replace(/[:.]/g, '-') + '.bak'), current, 'utf8');
  fs.copyFileSync(path.join(dir, latest), target); fs.rmSync(path.join(dir, latest), { force: true });
  return { ok: true, message: `Restored previous source version of ${rel}.` };
});
function sha256Text(value) { return crypto.createHash('sha256').update(value, 'utf8').digest('hex'); }
function walkConditionalSourceFiles(project, callback) {
  const ignored = new Set(['node_modules','.git','dist','build','.next','.venv','venv','.prometheus','coverage']);
  let scanned = 0;
  function walk(dir) {
    for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
      if (ignored.has(ent.name)) continue;
      const full = path.join(dir, ent.name);
      if (ent.isDirectory() && !ent.isSymbolicLink()) walk(full);
      else if (ent.isFile() && /\.(vue|svelte|jsx|tsx)$/i.test(ent.name) && scanned < 500) {
        scanned++;
        try {
          const stat = fs.statSync(full);
          if (stat.size > 2 * 1024 * 1024) continue;
          callback(full, path.relative(project, full).replace(/\\/g, '/'), fs.readFileSync(full, 'utf8'));
        } catch {}
      }
    }
  }
  walk(project);
  return scanned;
}
ipcMain.handle('visual:preview-conditional-branch-move', async (_, project, draggedId, targetId, after) => {
  const root = path.resolve(project || '');
  if (!project || !fs.existsSync(root) || !fs.statSync(root).isDirectory()) return { ok: false, message: 'Select a valid project folder first.' };
  const candidates = [], reasons = [];
  walkConditionalSourceFiles(root, (full, rel, source) => {
    const result = visualTools.previewConditionalBranchMove(source, draggedId, targetId, Boolean(after), full);
    if (result.ok) candidates.push({ full, rel, source, result });
    else if (reasons.length < 4 && /compiler|branch|unique|template/i.test(result.message || '')) reasons.push(result.message);
  });
  if (!candidates.length) return { ok: false, message: reasons[0] || 'No compiler-validated React/Vue/Svelte conditional branch move matches these IDs. No source was changed.' };
  if (candidates.length > 1) return { ok: false, message: 'More than one React/Vue/Svelte source file matches these IDs. Refusing to guess which file controls the preview.' };
  const item = candidates[0];
  return { ok: true, file: item.rel, sourceHash: sha256Text(item.source), framework: item.result.framework, parser: item.result.parser, fromContext: item.result.fromContext, toContext: item.result.toContext, block: item.result.block, movedSource: item.result.movedSource, beforePreview: item.result.beforePreview, afterPreview: item.result.afterPreview, warning: item.result.warning, message: item.result.message };
});
ipcMain.handle('visual:apply-conditional-branch-move', async (_, project, file, draggedId, targetId, after, sourceHash, approved) => {
  if (!project) return { saved: false, message: 'Select a project before applying a conditional branch move.' };
  if (approved !== true) return { saved: false, message: 'Explicit approval is required. No source was changed.' };
  const root = path.resolve(project || ''), target = safePath(root, file);
  if (!/\.(vue|svelte|jsx|tsx)$/i.test(String(file || '')) || !fs.existsSync(target) || !fs.statSync(target).isFile()) return { saved: false, message: 'The approved source file is missing or is not a supported React/Vue/Svelte file.' };
  const source = fs.readFileSync(target, 'utf8');
  if (sha256Text(source) !== sourceHash) return { saved: false, message: 'The source changed after preview. Generate a fresh preview and approve it again.' };
  const result = visualTools.previewConditionalBranchMove(source, draggedId, targetId, Boolean(after), target);
  if (!result.ok) return { saved: false, message: result.message };
  const dir = visualSourceHistoryDir(root, file); fs.mkdirSync(dir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-') + '.bak';
  fs.writeFileSync(path.join(dir, stamp), source, 'utf8');
  const backups = fs.readdirSync(dir).filter(x => x.endsWith('.bak')).sort();
  while (backups.length > 30) fs.rmSync(path.join(dir, backups.shift()), { force: true });
  fs.writeFileSync(target, result.content, 'utf8');
  return { saved: true, file, backup: stamp, message: `Approved conditional branch move saved to ${file}. Previous source backed up. Run the project formatter, tests and preview to check runtime behaviour.` };
});

ipcMain.handle('visual:persist-html-reorder', async (_, project, draggedId, targetId, after) => {
  const root = path.resolve(project), candidates = [];
  function walk(dir) {
    for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
      if (['node_modules','.git','dist','build','.next','.venv','venv','.prometheus'].includes(ent.name)) continue;
      const full = path.join(dir, ent.name);
      if (ent.isDirectory() && !ent.isSymbolicLink()) walk(full);
      else if (ent.isFile() && /\.(html?|tsx|jsx|vue|svelte)$/i.test(ent.name) && candidates.length < 500) {
        try {
          if (fs.statSync(full).size > 2 * 1024 * 1024) continue;
          const source = fs.readFileSync(full, 'utf8');
          const isJsx = /\.(tsx|jsx)$/i.test(ent.name);
          const result = isJsx ? visualTools.reorderJsxSiblingElements(source, draggedId, targetId, Boolean(after)) : /\.vue$/i.test(full) || /\.svelte$/i.test(full) ? visualTools.reorderVueSvelteElements(source, draggedId, targetId, Boolean(after), full) : visualTools.reorderHtmlSiblingElements(source, draggedId, targetId, Boolean(after));
          if (result.ok) candidates.push({ full, rel: path.relative(root, full).replace(/\\/g, '/'), source, content: result.content });
        } catch {}
      }
    }
  }
  walk(root);
  if (!candidates.length) return { saved: false, message: 'No safe matching HTML/JSX/TSX/Vue/Svelte source was found. Both elements need unique literal id attributes in one supported source file; unsafe source ranges, cycles, expressions and ambiguous mappings are blocked. The preview reorder was not persisted.' };
  if (candidates.length > 1) return { saved: false, message: 'More than one source file matches these element ids. Refusing to guess which file controls the preview.' };
  const item = candidates[0];
  const dir = visualSourceHistoryDir(project, item.rel); fs.mkdirSync(dir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-') + '.bak';
  fs.writeFileSync(path.join(dir, stamp), item.source, 'utf8');
  const backups = fs.readdirSync(dir).filter(x => x.endsWith('.bak')).sort();
  while (backups.length > 30) fs.rmSync(path.join(dir, backups.shift()), { force: true });
  fs.writeFileSync(item.full, item.content, 'utf8');
  return { saved: true, file: item.rel, backup: stamp, message: `Persisted layout reorder to ${item.rel}. Previous source backed up.` };
});
ipcMain.handle('visual:update-element-attribute', async (_, project, elementId, attributeName, value) => {
  const root = path.resolve(project), candidates = [];
  function walk(dir) {
    for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
      if (['node_modules','.git','dist','build','.next','.venv','venv','.prometheus'].includes(ent.name)) continue;
      const full = path.join(dir, ent.name);
      if (ent.isDirectory() && !ent.isSymbolicLink()) walk(full);
      else if (ent.isFile() && /\.(html?|tsx|jsx|vue|svelte)$/i.test(ent.name) && candidates.length < 500) {
        try {
          if (fs.statSync(full).size > 2 * 1024 * 1024) continue;
          const source = fs.readFileSync(full, 'utf8');
          const rel = path.relative(root, full).replace(/\\/g, '/');
          if (/\.(tsx|jsx)$/i.test(rel)) {
            const ast = visualTools.indexFrameworkElements(source, rel);
            const exact = (ast.elements || []).filter(x => x.id === elementId);
            if (!ast.ok || ast.diagnostics?.length || exact.length !== 1 || !exact[0].editable) continue;
          }
          const result = visualTools.updateUniqueElementAttribute(source, elementId, attributeName, value);
          if (result.matched) candidates.push({ full, rel, source, content: result.content, result });
        } catch {}
      }
    }
  }
  walk(root);
  if (!candidates.length) throw new Error('No safe source match was found. The element needs a unique literal id and an editable literal attribute; ambiguous or unsupported properties are blocked.');
  if (candidates.length > 1) throw new Error('More than one source file contains this element id. Refusing to guess.');
  const item = candidates[0];
  if (!item.result.ok) throw new Error(item.result.message);
  const dir = visualSourceHistoryDir(project, item.rel);
  fs.mkdirSync(dir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-') + '.bak';
  fs.writeFileSync(path.join(dir, stamp), item.source, 'utf8');
  const backups = fs.readdirSync(dir).filter(x => x.endsWith('.bak')).sort();
  while (backups.length > 30) fs.rmSync(path.join(dir, backups.shift()), { force: true });
  fs.writeFileSync(item.full, item.content, 'utf8');
  return { saved: true, file: item.rel, backup: stamp, message: `Saved ${attributeName} property to ${item.rel}. Previous source version backed up.` };
});

ipcMain.handle('visual:update-dynamic-element-attribute', async (_, project, elementId, attributeName, expression, framework='auto') => {
  const root=path.resolve(project), candidates=[];
  function walk(dir){
    for(const ent of fs.readdirSync(dir,{withFileTypes:true})){
      if(['node_modules','.git','dist','build','.next','.venv','venv','.prometheus'].includes(ent.name))continue;
      const full=path.join(dir,ent.name);
      if(ent.isDirectory()&&!ent.isSymbolicLink())walk(full);
      else if(ent.isFile()&&/\.(tsx|jsx|vue|svelte)$/i.test(ent.name)&&candidates.length<500){
        try{if(fs.statSync(full).size>2*1024*1024)continue;const source=fs.readFileSync(full,'utf8');const rel=path.relative(root,full).replace(/\\/g,'/');const result=visualTools.updateDynamicElementAttribute(source,elementId,attributeName,expression,/\.vue$/i.test(rel)?'Vue':'auto');if(result.matched)candidates.push({full,rel,source,result});}catch{}
      }
    }
  }
  walk(root);
  if(!candidates.length)throw new Error('No matching dynamic property was found. Select an element with a unique literal id and an existing expression-bound property.');
  if(candidates.length>1)throw new Error('More than one source file matches this element id. Refusing to guess.');
  const item=candidates[0];if(!item.result.ok)throw new Error(item.result.message);
  const dir=visualSourceHistoryDir(project,item.rel);fs.mkdirSync(dir,{recursive:true});
  const stamp=new Date().toISOString().replace(/[:.]/g,'-')+'.bak';fs.writeFileSync(path.join(dir,stamp),item.source,'utf8');
  const backups=fs.readdirSync(dir).filter(x=>x.endsWith('.bak')).sort();while(backups.length>30)fs.rmSync(path.join(dir,backups.shift()),{force:true});
  fs.writeFileSync(item.full,item.result.content,'utf8');
  return {saved:true,file:item.rel,backup:stamp,message:`Saved dynamic ${attributeName} expression to ${item.rel}. Previous source version backed up.`};
});

ipcMain.handle('visual:map-dom-source', async (_, project, descriptor) => {
  const root = path.resolve(project);
  if (descriptor?.id) { const exact=[]; const exts=/\.(tsx|jsx|vue|svelte|html?)$/i; function scan(dir){for(const ent of fs.readdirSync(dir,{withFileTypes:true})){if(['node_modules','.git','dist','build','.next','.venv','venv','.prometheus'].includes(ent.name))continue;const full=path.join(dir,ent.name);if(ent.isDirectory()&&!ent.isSymbolicLink())scan(full);else if(ent.isFile()&&exts.test(ent.name)){try{if(fs.statSync(full).size>2*1024*1024)continue;const src=fs.readFileSync(full,'utf8'),idx=visualTools.indexFrameworkElements(src,path.relative(root,full));for(const e of idx.elements)if(e.id===descriptor.id)exact.push({file:path.relative(root,full).replace(/\\/g,'/'),line:e.line,snippet:src.split(/\r?\n/)[e.line-1]?.trim().slice(0,240),tag:e.tag,component:e.component,exactMapping:e.editable,sourceMapping:e.sourceMapping});}catch{}}}}scan(root); if(exact.length===1&&exact[0].exactMapping)return {matches:exact,note:'Exact source mapping: one unique literal id matched this element in one source file.'}; if(exact.length>0)return {matches:exact,note:'Literal id matches are duplicated or ambiguous. Confirm the correct source file; automatic source editing is blocked.'}; }
  const tokens = [descriptor?.id, ...(descriptor?.classes || '').split(/\s+/), descriptor?.tag].filter(Boolean).map(String);
  const matches = []; const exts = /\.(tsx|jsx|ts|js|vue|svelte|html)$/i;
  function walk(dir) { for (const ent of fs.readdirSync(dir, { withFileTypes: true })) { if (['node_modules','.git','dist','build','.next','.venv','venv'].includes(ent.name)) continue; const full=path.join(dir,ent.name); if(ent.isDirectory()) walk(full); else if(exts.test(ent.name) && matches.length<30) { let lines=[]; try { lines=fs.readFileSync(full,'utf8').split(/\r?\n/); } catch {} lines.forEach((line,i)=>{ if(tokens.some(t=>t.length>1 && (line.includes('\"'+t+'\"') || line.includes("'"+t+"'") || line.includes('\\'+t)))) matches.push({file:path.relative(root,full).replace(/\\/g,'/'),line:i+1,snippet:line.trim().slice(0,240)}); }); } } }
  walk(root); return { matches: matches.slice(0,30), note: 'Heuristic source-location candidates based on DOM id/classes/tag. This is not compiler-generated source mapping; confirm before editing.' };
});
