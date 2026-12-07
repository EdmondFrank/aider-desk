import { describe, expect, it } from 'vitest';

import { appendContextUsageNote, ContextUsageLevel, getContextUsage } from '../context-usage';

import type { ModelMessage } from 'ai';
import type { UsageReportData } from '@common/types';

import { prepareMessagesForModel } from '@/agent/message-preparation';

const usageReport: UsageReportData = {
  model: 'openai/gpt-5',
  sentTokens: 90000,
  receivedTokens: 1000,
  cacheReadTokens: 500,
  messageCost: 0.1,
};

// Shaped like the history the agent loop hands to `prepareMessagesForModel`: the usage report is
// attached to the message the model call produced, and tool results are appended after it.
const history = [
  { role: 'user', content: 'read the config' },
  { role: 'assistant', content: 'done', usageReport },
  { role: 'tool', content: [{ type: 'tool-result', toolCallId: '1', toolName: 'read', output: { type: 'text', value: 'ok' } }] },
] as unknown as ModelMessage[];

const REPORTED_TOKENS = usageReport.sentTokens + usageReport.receivedTokens + (usageReport.cacheReadTokens ?? 0);

describe('context usage note', () => {
  it('keeps the usage report through message preparation so the note can be built', async () => {
    const prepared = await prepareMessagesForModel(history);

    expect((prepared[1] as { usageReport?: UsageReportData }).usageReport).toEqual(usageReport);

    const usage = getContextUsage(prepared, 128000);
    expect(usage?.tokens).toBeGreaterThanOrEqual(REPORTED_TOKENS);
    expect(usage?.level).toBe(ContextUsageLevel.Tight);
  });

  it('appends the note as a user message when the call ends with tool results', async () => {
    const prepared = await prepareMessagesForModel(history);
    const usage = getContextUsage(prepared, 128000);

    const withNote = appendContextUsageNote(prepared, usage);

    expect(withNote).toHaveLength(prepared.length + 1);
    expect(withNote.at(-1)?.role).toBe('user');
    expect(withNote.at(-1)?.content).toContain(`<ContextUsage used="${Math.round(usage!.tokens)}" max="128000"`);
    // The tool result itself is untouched, so the cached prefix stays intact.
    expect(withNote[2]).toEqual(prepared[2]);
  });

  it('merges the note into the trailing user message of the first call', async () => {
    const prepared = await prepareMessagesForModel([{ role: 'user', content: 'hi' }] as ModelMessage[]);

    const withNote = appendContextUsageNote(prepared, { tokens: 1000, maxTokens: 128000, percent: 1, level: ContextUsageLevel.Healthy });

    expect(withNote).toHaveLength(1);
    expect(withNote[0].content).toBe('hi\n\n<ContextUsage used="1000" max="128000" percent="1" level="healthy" />');
  });
});
