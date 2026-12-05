'use strict';

const fs = require('fs');
const path = require('path');
const { EventEmitter } = require('events');
const { id, normalizeTask, normalizeResult, TASK_STATES } = require('./agent-contract.cjs');

class IntelligenceEngine extends EventEmitter {
  constructor({ file, modelManager } = {}) {
    super();
    this.file = file;
    this.modelManager = modelManager;
    this.data = { tasks: [], events: [], activeTaskId: null };
    this.load();
  }

  load() {
    if (!this.file) return;
    try {
      const parsed = JSON.parse(fs.readFileSync(this.file, 'utf8'));
      this.data = {
        tasks: Array.isArray(parsed.tasks) ? parsed.tasks.slice(-200) : [],
        events: Array.isArray(parsed.events) ? parsed.events.slice(-500) : [],
        activeTaskId: parsed.activeTaskId || null
      };
    } catch {}
  }

  save() {
    if (!this.file) return;
    fs.mkdirSync(path.dirname(this.file), { recursive: true });
    const temp = `${this.file}.tmp`;
    fs.writeFileSync(temp, JSON.stringify(this.data, null, 2), 'utf8');
    fs.renameSync(temp, this.file);
  }

  emitEvent(type, payload = {}) {
    const event = { eventId: id('event'), type, createdAt: new Date().toISOString(), ...payload };
    this.data.events.push(event);
    this.data.events = this.data.events.slice(-500);
    this.save();
    this.emit('event', event);
    return event;
  }

  createTask(input = {}) {
    const task = normalizeTask(input);
    if (!task.description) throw new Error('A task description is required.');
    this.data.tasks.push(task);
    this.data.tasks = this.data.tasks.slice(-200);
    if (!this.data.activeTaskId) this.data.activeTaskId = task.taskId;
    this.save();
    this.emitEvent('task.created', { taskId: task.taskId, state: task.state, role: task.role });
    return task;
  }

  getTask(taskId) { return this.data.tasks.find(task => task.taskId === taskId) || null; }

  transition(taskId, state, patch = {}) {
    if (!TASK_STATES.includes(state)) throw new Error(`Unknown task state: ${state}`);
    const task = this.getTask(taskId);
    if (!task) throw new Error(`Unknown task: ${taskId}`);
    Object.assign(task, patch, { state, updatedAt: new Date().toISOString() });
    if (['completed', 'failed', 'cancelled'].includes(state) && this.data.activeTaskId === taskId) this.data.activeTaskId = null;
    else this.data.activeTaskId = taskId;
    this.save();
    this.emitEvent('task.transitioned', { taskId, state, patch });
    return task;
  }

  recordResult(resultInput = {}) {
    const result = normalizeResult(resultInput);
    const task = result.taskId ? this.getTask(result.taskId) : null;
    if (task) this.transition(task.taskId, result.ok ? 'completed' : 'failed', { result });
    this.emitEvent('agent.result', { taskId: result.taskId, agentId: result.agentId, status: result.status, result });
    return result;
  }

  snapshot() {
    const active = this.data.tasks.filter(task => !['completed', 'failed', 'cancelled'].includes(task.state));
    return {
      activeTaskId: this.data.activeTaskId,
      activeTasks: active.length,
      queuedTasks: this.data.tasks.filter(task => task.state === 'queued').length,
      completedTasks: this.data.tasks.filter(task => task.state === 'completed').length,
      failedTasks: this.data.tasks.filter(task => task.state === 'failed').length,
      pendingApprovals: this.data.tasks.filter(task => task.state === 'awaiting-approval').length,
      currentStage: active[0]?.state || 'idle',
      tasks: this.data.tasks.slice(-50),
      recentEvents: this.data.events.slice(-100),
      models: this.modelManager?.snapshot?.() || null
    };
  }
}

module.exports = { IntelligenceEngine };
