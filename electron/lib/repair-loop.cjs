const MAX_REPAIRS = 2;
const MAX_FAILURE_OUTPUT = 12000;

function failedChecks(verification) {
  return (verification?.results || []).filter(result =>
    result.status === 'failed' || result.status === 'error' || result.status === 'timeout' || result.ok === false
  );
}

function buildRepairPrompt(originalPrompt, verification, repairNumber) {
  const failures = failedChecks(verification);
  const details = failures.map((item, index) => {
    const output = String(item.output || item.reason || 'No diagnostic output was provided.').slice(-MAX_FAILURE_OUTPUT);
    return `${index + 1}. Check: ${item.label || item.id || 'Unknown check'}\nStatus: ${item.status || 'failed'}\nExit code: ${item.code ?? 'not available'}\nOutput:\n${output}`;
  }).join('\n\n');
  return [
    'PROMETHEUS AUTOMATIC REPAIR ATTEMPT',
    `Repair attempt ${repairNumber} of ${MAX_REPAIRS}.`,
    'The previous coding attempt has finished, but project verification found failures.',
    'Fix only the issues shown below. Preserve the original user requirements and approved plan.',
    'Do not remove tests, weaken assertions, disable lint/type checks, or hide errors merely to make checks pass.',
    'Make the smallest appropriate changes, then stop. Prometheus will run the checks again.',
    '',
    'ORIGINAL APPROVED TASK AND PLAN:',
    originalPrompt,
    '',
    'FAILED VERIFICATION CHECKS:',
    details || 'Verification failed, but no detailed check output was returned.'
  ].join('\n');
}

async function runRepairLoop({ engine, initialPrompt, cwd, runAgent, verify, maxRepairs = MAX_REPAIRS }) {
  if (typeof runAgent !== 'function' || typeof verify !== 'function') throw new Error('Repair loop requires agent and verification functions.');
  const repairLimit = Math.max(0, Math.min(MAX_REPAIRS, Number.isInteger(maxRepairs) ? maxRepairs : MAX_REPAIRS));
  const attempts = [];
  let prompt = initialPrompt;
  let verification = null;
  let agent = null;

  for (let attempt = 0; attempt <= repairLimit; attempt++) {
    agent = await runAgent(engine, prompt, cwd, attempt);
    verification = await verify(cwd);
    attempts.push({ number: attempt + 1, type: attempt === 0 ? 'initial' : 'repair', agentOk: !!agent?.ok, agentCode: agent?.code ?? null, verification });

    const failures = failedChecks(verification);
    if (!failures.length) break;
    if (attempt >= repairLimit || !agent?.ok) break;
    prompt = buildRepairPrompt(initialPrompt, verification, attempt + 1);
  }

  const finalFailures = failedChecks(verification);
  return {
    ok: !!agent?.ok && finalFailures.length === 0 && verification?.overall === 'passed',
    agent,
    verification,
    attempts,
    repairsUsed: Math.max(0, attempts.length - 1),
    repairLimit,
    repairStatus: finalFailures.length ? 'unresolved' : verification?.overall === 'passed' ? 'verified' : 'not-verified'
  };
}

module.exports = { MAX_REPAIRS, failedChecks, buildRepairPrompt, runRepairLoop };
