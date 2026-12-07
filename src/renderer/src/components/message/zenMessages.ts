import {
  POWER_TOOL_BASH,
  POWER_TOOL_FETCH,
  POWER_TOOL_FILE_EDIT,
  POWER_TOOL_FILE_READ,
  POWER_TOOL_FILE_WRITE,
  POWER_TOOL_GLOB,
  POWER_TOOL_GREP,
  POWER_TOOL_GROUP_NAME,
  POWER_TOOL_SEMANTIC_SEARCH,
} from '@common/tools';
import { isGroupMessage, isLogMessage, isResponseMessage, isToolMessage, Message, ResponseMessage, ToolMessage, ZenGroupMessage } from '@common/types';

import { formatName, parseToolContent } from './utils';

export type ZenActivitySummary = {
  steps: number;
  editedFiles: number;
  editedPaths: string[];
  activeToolName?: string;
};

export type ZenCurrentActivity =
  | { kind: 'thinking' }
  | { kind: 'reading'; target: string }
  | { kind: 'editing'; target: string }
  | { kind: 'writing'; target: string }
  | { kind: 'running'; target: string }
  | { kind: 'command'; target: string }
  | { kind: 'searching'; target: string }
  | { kind: 'finding'; target: string }
  | { kind: 'fetching'; target: string }
  | { kind: 'tool'; target: string };

const baseName = (value: unknown): string | undefined => {
  if (typeof value !== 'string' || !value) {
    return undefined;
  }
  return value.split(/[/\\]/).pop() || value;
};

const describeZenTool = (message: ToolMessage): ZenCurrentActivity => {
  if (message.serverName === POWER_TOOL_GROUP_NAME) {
    switch (message.toolName) {
      case POWER_TOOL_FILE_READ: {
        const target = baseName(message.args?.filePath);
        if (target) {
          return { kind: 'reading', target };
        }
        break;
      }
      case POWER_TOOL_FILE_EDIT: {
        const target = baseName(message.args?.filePath);
        if (target) {
          return { kind: 'editing', target };
        }
        break;
      }
      case POWER_TOOL_FILE_WRITE: {
        const target = baseName(message.args?.filePath);
        if (target) {
          return { kind: 'writing', target };
        }
        break;
      }
      case POWER_TOOL_BASH: {
        const description = typeof message.args?.description === 'string' ? message.args.description.trim() : '';
        if (description) {
          return { kind: 'command', target: description };
        }
        const command = typeof message.args?.command === 'string' ? message.args.command.split('\n')[0].trim() : '';
        if (command) {
          return { kind: 'running', target: command };
        }
        break;
      }
      case POWER_TOOL_GREP: {
        const target = typeof message.args?.searchTerm === 'string' ? message.args.searchTerm : '';
        if (target) {
          return { kind: 'searching', target };
        }
        break;
      }
      case POWER_TOOL_SEMANTIC_SEARCH: {
        const target =
          (typeof message.args?.query === 'string' && message.args.query) || (typeof message.args?.searchQuery === 'string' && message.args.searchQuery) || '';
        if (target) {
          return { kind: 'searching', target };
        }
        break;
      }
      case POWER_TOOL_GLOB: {
        const target = typeof message.args?.pattern === 'string' ? message.args.pattern : '';
        if (target) {
          return { kind: 'finding', target };
        }
        break;
      }
      case POWER_TOOL_FETCH: {
        const target = typeof message.args?.url === 'string' ? message.args.url : '';
        if (target) {
          return { kind: 'fetching', target };
        }
        break;
      }
      default:
        break;
    }
  }
  return { kind: 'tool', target: formatName(message.toolName) };
};

// Describes the step currently being worked on so the collapsed Zen activity bar can explain itself
// (e.g. "Reading file.ts…", "Thinking…"). Returns undefined when nothing is actively running.
export const getZenCurrentActivity = (messages: Message[], inProgress: boolean): ZenCurrentActivity | undefined => {
  const last = messages[messages.length - 1];
  if (!last) {
    return undefined;
  }
  if (isGroupMessage(last)) {
    if (last.group.finished) {
      return undefined;
    }
    return getZenCurrentActivity(last.children, inProgress) ?? { kind: 'tool', target: '' };
  }
  if (isToolMessage(last)) {
    return isZenActivityRunning(last) ? describeZenTool(last) : undefined;
  }
  if (isResponseMessage(last)) {
    if (!inProgress || last.finished === true) {
      return undefined;
    }
    const { content, reasoning } = splitZenResponse(last);
    if (reasoning.trim() && !content.trim()) {
      return { kind: 'thinking' };
    }
    return undefined;
  }
  return undefined;
};

export const summarizeZenActivity = (activity: Message[]): ZenActivitySummary => {
  const editedPaths = new Set<string>();
  let activeToolName: string | undefined;

  for (const item of activity) {
    if (isToolMessage(item)) {
      if (item.toolName === POWER_TOOL_FILE_EDIT || item.toolName === POWER_TOOL_FILE_WRITE) {
        const filePath = typeof item.args?.filePath === 'string' ? item.args.filePath : typeof item.args?.path === 'string' ? item.args.path : undefined;
        if (filePath) {
          editedPaths.add(filePath);
        }
      }
      if (isZenActivityRunning(item)) {
        activeToolName = formatName(item.toolName);
      }
    }
  }

  return {
    steps: activity.length,
    editedFiles: editedPaths.size,
    editedPaths: Array.from(editedPaths),
    activeToolName,
  };
};

export const groupZenMessages = (messages: Message[]): Message[] => {
  const result: Message[] = [];
  const usedIds = new Set(messages.map((message) => message.id));
  let current: ZenGroupMessage | undefined;

  for (const message of messages) {
    if (isResponseMessage(message) || isToolMessage(message) || (isGroupMessage(message) && !hasZenActivityError(message))) {
      if (!current) {
        let id = `zen-${message.id}`;
        while (usedIds.has(id)) {
          id = `zen-${id}`;
        }
        usedIds.add(id);
        current = { id, type: 'zen-group', content: '', children: [] };
        result.push(current);
      }
      current.children.push(message);
    } else {
      current = undefined;
      result.push(message);
    }
  }

  return result;
};

export const splitZenResponse = (message: ResponseMessage): { content: string; reasoning: string } => {
  const thinkingMatch = message.content.match(/[-]{3,}\s*\n\s*►\s*\*\*THINKING\*\*\s*\n\s*([\s\S]*?)(?:\s*[-]{3,}\s*\n\s*►\s*\*\*ANSWER\*\*|$)/i);
  if (thinkingMatch) {
    const answerMatch = message.content.match(/[-]{3,}\s*\n\s*►\s*\*\*ANSWER\*\*\s*\n\s*([\s\S]*)/i);
    return { content: answerMatch?.[1].trim() ?? '', reasoning: message.reasoning || thinkingMatch[1].trim() };
  }
  return { content: message.content, reasoning: message.reasoning ?? '' };
};

export const isZenActivityRunning = (message: Message): boolean => {
  if (isGroupMessage(message)) {
    return !message.group.finished;
  }
  if (isToolMessage(message)) {
    return message.isStreaming === true || message.content === '' || message.finished === false;
  }
  return isResponseMessage(message) && message.finished === false;
};

export const hasZenActivityError = (message: Message): boolean => {
  if (isGroupMessage(message)) {
    return message.children.some(hasZenActivityError);
  }
  if (isLogMessage(message)) {
    return message.level !== 'info' || !!message.actions?.length;
  }
  if (isToolMessage(message) && message.content) {
    const parsed = parseToolContent(message.content);
    return (
      parsed.isError === true ||
      (parsed.json !== null &&
        (('exitCode' in parsed.json && typeof parsed.json.exitCode === 'number' && parsed.json.exitCode !== 0) ||
          ('error' in parsed.json && !!parsed.json.error)))
    );
  }
  return false;
};
