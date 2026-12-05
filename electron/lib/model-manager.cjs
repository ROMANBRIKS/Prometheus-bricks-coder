'use strict';

const fs = require('fs');
const path = require('path');
const { id } = require('./agent-contract.cjs');

const DEFAULT_ROLES = Object.freeze(['chief_coordinator', 'planner', 'architect', 'researcher', 'developer', 'debugger', 'tester', 'security', 'integrator', 'release_reviewer']);

function cleanProfile(profile = {}) {
  return {
    id: String(profile.id || id('model')).trim(),
    name: String(profile.name || profile.id || 'Unnamed model').trim(),
    provider: String(profile.provider || 'openai-compatible').trim(),
    baseUrl: String(profile.baseUrl || '').trim(),
    model: String(profile.model || '').trim(),
    capabilities: Array.isArray(profile.capabilities) ? profile.capabilities.map(String) : ['chat'],
    enabled: profile.enabled !== false,
    local: profile.local === true,
    lastStatus: profile.lastStatus || 'unknown',
    lastError: profile.lastError || null,
    checkedAt: profile.checkedAt || null,
    createdAt: profile.createdAt || new Date().toISOString(),
    updatedAt: new Date().toISOString()
  };
}

class ModelManager {
  constructor({ file, secretStore } = {}) {
    this.file = file;
    this.secretStore = secretStore || null;
    this.data = { profiles: [], assignments: {}, defaultProfileId: null };
    this.load();
  }

  load() {
    if (!this.file) return;
    try {
      const parsed = JSON.parse(fs.readFileSync(this.file, 'utf8'));
      this.data = {
        profiles: Array.isArray(parsed.profiles) ? parsed.profiles.map(cleanProfile) : [],
        assignments: parsed.assignments && typeof parsed.assignments === 'object' ? parsed.assignments : {},
        defaultProfileId: parsed.defaultProfileId || null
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

  list() { return this.data.profiles.map(profile => ({ ...profile, hasCredential: Boolean(this.secretStore?.has?.(profile.id)) })); }
  get(profileId) { return this.data.profiles.find(profile => profile.id === profileId) || null; }

  upsert(profile, apiKey) {
    const next = cleanProfile(profile);
    const index = this.data.profiles.findIndex(item => item.id === next.id);
    if (index >= 0) this.data.profiles[index] = { ...this.data.profiles[index], ...next };
    else this.data.profiles.push(next);
    if (apiKey !== undefined && this.secretStore?.set) this.secretStore.set(next.id, String(apiKey));
    if (!this.data.defaultProfileId) this.data.defaultProfileId = next.id;
    this.save();
    return { ...next, hasCredential: Boolean(this.secretStore?.has?.(next.id)) };
  }

  remove(profileId) {
    this.data.profiles = this.data.profiles.filter(profile => profile.id !== profileId);
    for (const role of Object.keys(this.data.assignments)) if (this.data.assignments[role] === profileId) delete this.data.assignments[role];
    if (this.data.defaultProfileId === profileId) this.data.defaultProfileId = this.data.profiles[0]?.id || null;
    this.secretStore?.delete?.(profileId);
    this.save();
    return this.snapshot();
  }

  assign(role, profileId) {
    if (!DEFAULT_ROLES.includes(role)) throw new Error(`Unknown agent role: ${role}`);
    if (profileId !== null && !this.get(profileId)) throw new Error(`Unknown model profile: ${profileId}`);
    this.data.assignments[role] = profileId;
    this.save();
    return { role, profileId };
  }

  credential(profileId) { return this.secretStore?.get?.(profileId) || ''; }
  snapshot() { return { profiles: this.list(), assignments: { ...this.data.assignments }, defaultProfileId: this.data.defaultProfileId, roles: DEFAULT_ROLES }; }
}

module.exports = { ModelManager, DEFAULT_ROLES, cleanProfile };
