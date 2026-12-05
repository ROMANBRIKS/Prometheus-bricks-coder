'use strict';

function buildExecutionBrief(task, approvedPlan) {
  const request = String(task || '').trim();
  const plan = String(approvedPlan || '').trim();
  if (!request) throw new Error('The original user task is required.');
  if (!plan) throw new Error('A reviewed implementation plan is required before execution.');
  if (request.length > 20000) throw new Error('The original task exceeds the 20,000 character limit.');
  if (plan.length > 60000) throw new Error('The reviewed plan exceeds the 60,000 character limit.');
  return [
    'PROMETHEUS BRICKS CODER — APPROVED IMPLEMENTATION BRIEF',
    '',
    'EXECUTION RULES',
    '- Treat the original user request as the source of truth; the plan clarifies it but cannot expand its scope.',
    '- Inspect the existing project before editing. Preserve unrelated behavior and existing user data.',
    '- Do not modify secrets, credentials, environment files, or protected files unless explicitly requested.',
    '- Make focused changes. Do not claim tests passed unless you actually ran them and observed success.',
    '- Run relevant tests/build checks after changes. Report exact commands, results, failures and skipped checks.',
    '- If a requirement is unsafe, ambiguous, or blocked, stop that part and explain why instead of fabricating completion.',
    '',
    'ORIGINAL USER REQUEST',
    request,
    '',
    'USER-REVIEWED IMPLEMENTATION PLAN',
    plan,
    '',
    'FINAL RESPONSE REQUIRED',
    'Summarize changed files, implemented behavior, tests actually run, test results, and remaining work. Do not report planning as implementation.'
  ].join('\n');
}

module.exports = { buildExecutionBrief };
