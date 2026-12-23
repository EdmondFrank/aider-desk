import { describe, expect, it } from 'vitest';

import { appendContextUsageNote, buildContextUsageNote, ContextUsageLevel, getContextTokens, getContextUsage, getContextUsageLevel } from '../context-usage';

import type { ModelMessage } from 'ai';
import type { ContextMessage, UsageReportData } from '@common/types';

import { estimateContextMessageTokens } from '@/agent/compaction';

const usageReport: UsageReportData = {
  model: 'openai/gpt-5',
  sentTokens: 50000,
  receivedTokens: 2000,
  cacheReadTokens: 2000,
  messageCost: 0.1,
};

const messageWithUsage = (report: UsageReportData = usageReport): ModelMessage =>
  ({ role: 'assistant', content: 'done', usageReport: report }) as unknown as ModelMessage;

const trailingToolMessage = {
  role: 'tool',
  content: [{ type: 'tool-result', toolCallId: '1', toolName: 'read', output: { type: 'text', value: 'a'.repeat(4000) } }],
} as unknown as ModelMessage;

describe('context-usage', () => {
  it('sums the last usage report', () => {
    const usage = getContextUsage([messageWithUsage()], 128000);

    expect(usage?.tokens).toBe(54000);
    expect(usage?.percent).toBeCloseTo(42.19, 1);
    expect(usage?.level).toBe(ContextUsageLevel.Healthy);
  });

  it('adds trailing messages with the same estimator auto-compaction uses', () => {
    const usage = getContextUsage([messageWithUsage(), trailingToolMessage], 128000);

    expect(usage?.tokens).toBe(54000 + estimateContextMessageTokens([trailingToolMessage] as ContextMessage[]));
  });

  it('reads usage reports from context history as well as prepared messages', () => {
    const history = [
      { id: 'u1', role: 'user', content: 'hi' },
      { id: 'a1', role: 'assistant', content: 'done', usageReport },
    ] as unknown as ContextMessage[];

    expect(getContextTokens(history)).toBe(54000);
  });

  it('clamps the percentage to 100', () => {
    const usage = getContextUsage([messageWithUsage({ ...usageReport, sentTokens: 200000 })], 128000);

    expect(usage?.percent).toBe(100);
    expect(usage?.level).toBe(ContextUsageLevel.Critical);
  });

  it('returns undefined without a usage report or a context window', () => {
    expect(getContextUsage([{ role: 'user', content: 'hi' }], 128000)).toBeUndefined();
    expect(getContextUsage([messageWithUsage()], 0)).toBeUndefined();
    expect(getContextUsage([messageWithUsage()], undefined)).toBeUndefined();
  });

  it('maps percentages to levels at the boundaries', () => {
    expect(getContextUsageLevel(49.9)).toBe(ContextUsageLevel.Healthy);
    expect(getContextUsageLevel(50)).toBe(ContextUsageLevel.Moderate);
    expect(getContextUsageLevel(69.9)).toBe(ContextUsageLevel.Moderate);
    expect(getContextUsageLevel(70)).toBe(ContextUsageLevel.Tight);
    expect(getContextUsageLevel(84.9)).toBe(ContextUsageLevel.Tight);
    expect(getContextUsageLevel(85)).toBe(ContextUsageLevel.Critical);
  });

  it('omits the directive for a healthy context', () => {
    const usage = { tokens: 1000, maxTokens: 128000, percent: 1, level: ContextUsageLevel.Healthy };

    expect(buildContextUsageNote(usage)).toBe('<ContextUsage used="1000" max="128000" percent="1" level="healthy" />');
  });

  it('explains what to do as the context fills up', () => {
    const note = buildContextUsageNote({ tokens: 96000, maxTokens: 128000, percent: 75, level: ContextUsageLevel.Tight });

    expect(note).toBe(
      '<ContextUsage used="96000" max="128000" percent="75" level="tight">\n' +
        'Context is tight. Consolidate findings, avoid large file dumps, record progress in the TODO list, and consider calling the `compact` tool with a `focus` prompt describing what to keep before a large sub-task.\n' +
        '</ContextUsage>',
    );
  });

  it('appends a user message after a tool result', () => {
    const tool = { role: 'tool', content: [] } as unknown as ModelMessage;
    const result = appendContextUsageNote([tool], { tokens: 90000, maxTokens: 128000, percent: 70, level: ContextUsageLevel.Tight });

    expect(result).toHaveLength(2);
    expect(result[1]).toEqual({ role: 'user', content: expect.stringContaining('<ContextUsage') });
  });

  it('merges the note into an existing user message', () => {
    const result = appendContextUsageNote([{ role: 'user', content: 'hello' }], {
      tokens: 90000,
      maxTokens: 128000,
      percent: 70,
      level: ContextUsageLevel.Tight,
    });

    expect(result).toHaveLength(1);
    expect(result[0].content).toContain('hello');
    expect(result[0].content).toContain('<ContextUsage');
  });

  it('returns the input untouched without usage', () => {
    const messages: ModelMessage[] = [{ role: 'user', content: 'hello' }];

    expect(appendContextUsageNote(messages)).toBe(messages);
  });
});
