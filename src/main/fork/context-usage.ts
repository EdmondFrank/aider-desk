import type { ModelMessage } from 'ai';
import type { ContextMessage, UsageReportData } from '@common/types';

import { estimateContextMessageTokens } from '@/agent/compaction';
import logger from '@/logger';

export enum ContextUsageLevel {
  Healthy = 'healthy',
  Moderate = 'moderate',
  Tight = 'tight',
  Critical = 'critical',
}

export type ContextUsage = {
  tokens: number;
  maxTokens: number;
  percent: number;
  level: ContextUsageLevel;
};

const MODERATE_PERCENT = 50;
const TIGHT_PERCENT = 70;
const CRITICAL_PERCENT = 85;

const DIRECTIVES: Record<ContextUsageLevel, string> = {
  [ContextUsageLevel.Healthy]: '',
  [ContextUsageLevel.Moderate]:
    'Context is moderately full. Prefer targeted reads and searches over dumping whole files, and do not re-read files already in context.',
  [ContextUsageLevel.Tight]:
    'Context is tight. Consolidate findings, avoid large file dumps, record progress in the TODO list, and consider calling the `compact` tool with a `focus` prompt describing what to keep before a large sub-task.',
  [ContextUsageLevel.Critical]:
    'Context is nearly full. Finish the current sub-task, then call the `compact` tool with a `focus` prompt describing what to keep, or expect automatic compaction before continuing.',
};

// History messages carry the usage report of the model call that produced them; prepared
// ModelMessages are passed through untouched, so the same fields are readable there.
type UsageCarrier = { usageReport?: UsageReportData };

/** History (ContextMessage[]) as the agent loop holds it, or the prepared ModelMessage[] of a call. */
export type ContextUsageInput = readonly (ContextMessage | ModelMessage)[];

export const getContextUsageLevel = (percent: number): ContextUsageLevel => {
  if (percent >= CRITICAL_PERCENT) {
    return ContextUsageLevel.Critical;
  }
  if (percent >= TIGHT_PERCENT) {
    return ContextUsageLevel.Tight;
  }
  if (percent >= MODERATE_PERCENT) {
    return ContextUsageLevel.Moderate;
  }
  return ContextUsageLevel.Healthy;
};

const findLastUsageReportIndex = (messages: ContextUsageInput): number => {
  for (let index = messages.length - 1; index >= 0; index -= 1) {
    if ((messages[index] as UsageCarrier).usageReport) {
      return index;
    }
  }
  return -1;
};

/**
 * Size of the next prompt: the tokens of the last model call (sent + received + cache reads) plus
 * an estimate of the messages appended after it, which that report does not cover.
 *
 * The history is measured with the compaction estimator, so this number and the auto-compaction
 * threshold (`Agent.shouldCompact`) can never disagree about the same conversation.
 */
export const getContextTokens = (messages: ContextUsageInput): number | undefined => {
  const reportIndex = findLastUsageReportIndex(messages);
  if (reportIndex < 0) {
    return undefined;
  }

  const report = (messages[reportIndex] as UsageCarrier).usageReport as UsageReportData;
  const trailingTokens = estimateContextMessageTokens(messages.slice(reportIndex + 1) as ContextMessage[]);
  const tokens = report.sentTokens + report.receivedTokens + (report.cacheReadTokens ?? 0) + trailingTokens;

  if (trailingTokens > 0) {
    logger.debug('Added trailing (post-usage-report) tokens to context total', { trailingTokens, totalTokens: tokens });
  }

  return tokens;
};

export const getContextUsage = (messages: ContextUsageInput, maxInputTokens?: number): ContextUsage | undefined => {
  if (!maxInputTokens || maxInputTokens <= 0) {
    return undefined;
  }

  const tokens = getContextTokens(messages);
  if (tokens === undefined) {
    return undefined;
  }

  const percent = Math.min((tokens / maxInputTokens) * 100, 100);

  return { tokens, maxTokens: maxInputTokens, percent, level: getContextUsageLevel(percent) };
};

export const buildContextUsageNote = (usage: ContextUsage): string => {
  const attributes = `used="${Math.round(usage.tokens)}" max="${usage.maxTokens}" percent="${Math.round(usage.percent)}" level="${usage.level}"`;
  const directive = DIRECTIVES[usage.level];

  return directive ? `<ContextUsage ${attributes}>\n${directive}\n</ContextUsage>` : `<ContextUsage ${attributes} />`;
};

/**
 * Appends the note to the messages of a model call. A trailing user message absorbs it (the note
 * describes the prompt that message starts), otherwise it becomes its own user message so the
 * cached prompt prefix and any tool results stay byte-identical.
 */
export const appendContextUsageNote = (messages: ModelMessage[], usage?: ContextUsage): ModelMessage[] => {
  if (!usage) {
    return messages;
  }

  const note = buildContextUsageNote(usage);
  const lastMessage = messages.at(-1);
  if (!lastMessage) {
    return messages;
  }

  if (lastMessage.role === 'user') {
    const userMessage = lastMessage as Extract<ModelMessage, { role: 'user' }>;
    const content =
      typeof userMessage.content === 'string' ? `${userMessage.content}\n\n${note}` : [...userMessage.content, { type: 'text' as const, text: `\n\n${note}` }];

    return [...messages.slice(0, -1), { ...userMessage, content }];
  }

  return [...messages, { role: 'user', content: note }];
};
