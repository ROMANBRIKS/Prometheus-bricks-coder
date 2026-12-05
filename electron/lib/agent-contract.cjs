'use strict';

const crypto = require('crypto');

const TASK_STATES = Object.freeze([
  'queued', 'planning', 'awaiting-approval', 'assigned', 'running',
  'verifying', 'repairing', 'reviewing', 'completed', 'failed', 'cancelled'
]);

function id(prefix = 'task') {
  return `${prefix}-${Date.now()}-${crypto.randomBytes(5).toString('hex')}`;
}

function text(value, fallback = '') {
  return String(value ?? fallback).trim();
}

function normalizeTask(input = {}) {
  const state = text(input.state, 'queued');
  if (!TASK_STATES.includes(state)) throw new Error(`Unknown task state: ${state}`);
  return {
    taskId: text(input.taskId) || id('task'),
    parentTaskId: text(input.parentTaskId) || null,
    projectId: text(input.projectId) || null,
    workspace: text(input.workspace) || null,
    description: text(input.description),
    role: text(input.role, 'chief_coordinator'),
    backend: text(input.backend, 'prometheus'),
    modelProfileId: text(input.modelProfileId) || null,
    permissions: Array.isArray(input.permissions) ? input.permissions.map(String) : [],
    protectedPaths: Array.isArray(input.protectedPaths) ? input.protectedPaths.map(String) : [],
    ownedPaths: Array.isArray(input.ownedPaths) ? input.ownedPaths.map(String) : [],
    expectedOutput: input.expectedOutput && typeof input.expectedOutput === 'object' ? input.expectedOutput : {},
    completionCriteria: Array.isArray(input.completionCriteria) ? input.completionCriteria.map(String) : [],
    state,
    createdAt: input.createdAt || new Date().toISOString(),
    updatedAt: new Date().toISOString()
  };
}

function normalizeResult(input = {}) {
  const status = text(input.status, input.ok === true ? 'completed' : input.ok === false ? 'failed' : 'unknown');
  return {
    taskId: text(input.taskId) || null,
    agentId: text(input.agentId) || null,
    status,
    ok: input.ok === true,
    filesCreated: Array.isArray(input.filesCreated) ? input.filesCreated.map(String) : [],
    filesModified: Array.isArray(input.filesModified) ? input.filesModified.map(String) : [],
    filesDeleted: Array.isArray(input.filesDeleted) ? input.filesDeleted.map(String) : [],
    findings: Array.isArray(input.findings) ? input.findings : [],
    errors: Array.isArray(input.errors) ? input.errors : [],
    tests: Array.isArray(input.tests) ? input.tests : [],
    recommendations: Array.isArray(input.recommendations) ? input.recommendations : [],
    output: text(input.output),
    startedAt: input.startedAt || null,
    finishedAt: input.finishedAt || new Date().toISOString(),
    limitations: Array.isArray(input.limitations) ? input.limitations.map(String) : []
  };
}

module.exports = { TASK_STATES, id, normalizeTask, normalizeResult };
