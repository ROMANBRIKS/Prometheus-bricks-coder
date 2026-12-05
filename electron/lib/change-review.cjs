const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const SKIP = new Set(['.git', 'node_modules', 'dist', 'build', '.next', '.venv', 'venv', 'coverage', '.cache', 'release']);
const SECRET = /(^|\/)(\.env(?!\.example$|\.sample$)|[^/]+\.(pem|key|p12|pfx|keystore)|credentials\.json|service-account[^/]*\.json)$/i;
const MAX_FILES = 80;
const MAX_FILE_CHARS = 12000;
const MAX_TOTAL_CHARS = 70000;

function inventory(root) {
  const found = new Map();
  function walk(dir, prefix = '') {
    if (!fs.existsSync(dir)) return;
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const rel = path.posix.join(prefix, entry.name).replace(/\\/g, '/');
      if (entry.isSymbolicLink() || (entry.isDirectory() && SKIP.has(entry.name)) || SECRET.test(rel) || rel === '.prometheus-workspace.json') continue;
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full, rel);
      else if (entry.isFile()) {
        const stat = fs.statSync(full);
        if (stat.size <= 1024 * 1024) {
          const data = fs.readFileSync(full);
          found.set(rel, { hash: crypto.createHash('sha256').update(data).digest('hex'), data });
        }
      }
    }
  }
  walk(root);
  return found;
}

function collectChanges(originalRoot, workspaceRoot) {
  const before = inventory(originalRoot);
  const after = inventory(workspaceRoot);
  const changes = [];
  let total = 0;
  for (const [file, current] of after) {
    const previous = before.get(file);
    if (previous && previous.hash === current.hash) continue;
    const kind = previous ? 'modified' : 'added';
    const content = current.data.toString('utf8');
    if (content.includes('\u0000')) continue;
    const excerpt = content.slice(0, MAX_FILE_CHARS);
    if (total + excerpt.length > MAX_TOTAL_CHARS) break;
    changes.push({ file, kind, content: excerpt, truncated: content.length > excerpt.length });
    total += excerpt.length;
    if (changes.length >= MAX_FILES) break;
  }
  for (const file of before.keys()) {
    if (!after.has(file) && changes.length < MAX_FILES) changes.push({ file, kind: 'deleted', content: '[File deleted in agent workspace]' });
  }
  return { changes, truncated: changes.length >= MAX_FILES || total >= MAX_TOTAL_CHARS, changedFileCount: changes.length };
}

function buildReviewMessages(task, approvedPlan, changes, role) {
  const security = role === 'security';
  const system = security
    ? 'You are an independent application security reviewer. Inspect only the supplied code changes. Report concrete exploitable or material risks, severity (critical/high/medium/low), affected file and evidence. Do not invent findings. If none, say no material security issue found in the supplied changes. Do not claim tests were run.'
    : 'You are an independent senior code reviewer. Inspect only the supplied code changes against the user task and approved plan. Find correctness bugs, regressions, missing requirements and maintainability problems. Report severity (blocker/high/medium/low), affected file, evidence and a specific fix. Do not invent findings. If none, say no material issue found. Do not claim tests were run.';
  const user = `USER TASK:\n${task}\n\nAPPROVED PLAN:\n${approvedPlan}\n\nCHANGED FILES (bounded excerpts):\n${changes.map(c => `--- ${c.kind.toUpperCase()}: ${c.file}${c.truncated ? ' [excerpt truncated]' : ''} ---\n${c.content}`).join('\n\n') || 'No textual changes detected.'}\n\nReturn concise findings. Separate confirmed issues from uncertainty.`;
  return [{ role: 'system', content: system }, { role: 'user', content: user }];
}

module.exports = { collectChanges, buildReviewMessages, MAX_FILES, MAX_FILE_CHARS, MAX_TOTAL_CHARS };
