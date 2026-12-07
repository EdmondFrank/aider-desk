import { describe, expect, it } from 'vitest';

import { DEFAULT_AGENT_PROFILE, DEFAULT_AGENT_PROFILES, isSubagentEnabled } from '../agent';
import { AgentProfile, InvocationMode, ToolApprovalState } from '../types';

const getProfile = (id: string): AgentProfile => {
  const profile = DEFAULT_AGENT_PROFILES.find((profile) => profile.id === id);
  if (!profile) {
    throw new Error(`Missing default profile: ${id}`);
  }
  return profile;
};

const expectToolAvailable = (profile: AgentProfile, toolId: string) => {
  expect(profile.toolApprovals[toolId]).not.toBe(ToolApprovalState.Never);
};

const expectToolDisabled = (profile: AgentProfile, toolId: string) => {
  expect(profile.toolApprovals[toolId]).toBe(ToolApprovalState.Never);
};

describe('default agent profiles', () => {
  it('ships four distinct roles while retaining the main profile IDs', () => {
    expect(DEFAULT_AGENT_PROFILES.map(({ id, name }) => ({ id, name }))).toEqual([
      { id: 'default', name: 'Coder' },
      { id: 'aider', name: 'Aider' },
      { id: 'explorer', name: 'Explorer' },
      { id: 'reviewer', name: 'Reviewer' },
    ]);
  });

  it('keeps Coder as a general-purpose direct-editing agent', () => {
    const coder = getProfile('default');

    expect(coder.usePowerTools).toBe(true);
    expect(coder.useAiderTools).toBe(false);
    expect(coder.systemPrompt).toBeUndefined();
    expect(coder.subagent.enabled).toBe(false);
    for (const toolId of ['power---file_read', 'power---file_edit', 'power---file_write', 'power---bash', 'power---grep']) {
      expectToolAvailable(coder, toolId);
    }
  });

  it('gives Aider investigation and verification tools while reserving direct edits for Aider', () => {
    const aider = getProfile('aider');

    expect(aider.useAiderTools).toBe(true);
    expect(aider.usePowerTools).toBe(true);
    expect(aider.includeRepoMap).toBe(true);
    expect(aider.systemPrompt).toBeUndefined();
    expect(aider.customInstructions).toContain('Use Aider tools for code modifications');
    expectToolAvailable(aider, 'aider---run_prompt');
    for (const toolId of ['power---file_read', 'power---glob', 'power---grep', 'power---semantic_search', 'power---fetch', 'power---bash']) {
      expectToolAvailable(aider, toolId);
    }
    expectToolDisabled(aider, 'power---file_edit');
    expectToolDisabled(aider, 'power---file_write');
  });

  it.each([DEFAULT_AGENT_PROFILE, getProfile('default'), getProfile('aider')])('enables tasks but disables todos and subagent use for $name', (profile) => {
    expect(profile.useTaskTools).toBe(true);
    expect(profile.useTodoTools).toBe(false);
    expect(profile.useSubagents).toBe(false);
  });

  it.each(['default', 'aider'])('enables task tools instead of subagent use by default for %s', (id) => {
    const main = getProfile(id);

    expect(main.useSubagents).toBe(false);
    expect(main.useTaskTools).toBe(true);
    expect(main.useSkillsTools).toBe(true);
    expect(main.useMemoryTools).toBe(true);
    expect(main.useExtensionTools).toBe(true);
    expect(DEFAULT_AGENT_PROFILES.filter((profile) => isSubagentEnabled(profile, main)).map((profile) => profile.id)).toEqual(['explorer', 'reviewer']);
  });

  it.each(['explorer', 'reviewer'])('configures %s for focused automatic delegation without editing or further delegation', (id) => {
    const profile = getProfile(id);

    expect(profile.subagent.enabled).toBe(true);
    expect(profile.subagent.invocationMode).toBe(InvocationMode.Automatic);
    expect(profile.subagent.description).not.toBe('');
    expect(profile.subagent.systemPrompt).not.toBe('');
    expect(profile.systemPrompt).toBe(profile.subagent.systemPrompt);
    expect(profile.systemPrompt).toContain('{{taskDir}}');
    expect(profile.systemPrompt).toContain('{{projectGitRootDirectory}}');
    expect(profile.systemPrompt).toContain('{{osName}}');
    expect(profile.systemPrompt).toContain('{{currentDate}}');
    expect(profile.usePowerTools).toBe(true);
    expect(profile.useAiderTools).toBe(false);
    expect(profile.useTaskTools).toBe(false);
    expect(profile.useTodoTools).toBe(false);
    expect(profile.useSubagents).toBe(false);
    expect(profile.enabledSubagentIds).toEqual([]);
    expect(profile.useExtensionTools).toBe(true);
    expect(profile.disabledExtensionTools).toEqual([]);
    expect(profile.enabledServers).toEqual([]);
    expect(DEFAULT_AGENT_PROFILES.filter((candidate) => isSubagentEnabled(candidate, profile))).toEqual([]);

    for (const toolId of ['power---file_edit', 'power---file_write', 'memory---store_memory', 'memory---update_memory', 'memory---delete_memory']) {
      expectToolDisabled(profile, toolId);
    }
    for (const toolId of ['power---file_read', 'power---glob', 'power---grep', 'power---semantic_search', 'power---fetch', 'memory---retrieve_memory']) {
      expectToolAvailable(profile, toolId);
    }
  });

  it('disables shell execution for Explorer but lets Reviewer request verification commands', () => {
    expectToolDisabled(getProfile('explorer'), 'power---bash');
    expect(getProfile('reviewer').toolApprovals['power---bash']).toBe(ToolApprovalState.Ask);
    expect(getProfile('reviewer').toolSettings['power---bash']).toEqual({
      ...DEFAULT_AGENT_PROFILE.toolSettings['power---bash'],
      allowedPattern: '',
    });
  });

  it.each([DEFAULT_AGENT_PROFILE, getProfile('default'), getProfile('aider')])('allows all memory operations by default for $name', (profile) => {
    for (const operation of ['store_memory', 'retrieve_memory', 'list_memories', 'update_memory', 'delete_memory']) {
      expect(profile.toolApprovals[`memory---${operation}`]).toBe(ToolApprovalState.Always);
    }
  });

  it.each(DEFAULT_AGENT_PROFILES)('uses the current shared model defaults for $name', (profile) => {
    expect(profile.provider).toBe(DEFAULT_AGENT_PROFILE.provider);
    expect(profile.model).toBe(DEFAULT_AGENT_PROFILE.model);
  });
});
