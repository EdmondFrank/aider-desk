import { v4 as uuidv4 } from 'uuid';
import { TODO_TOOL_GROUP_NAME } from '@common/tools';
import {
  isResponseMessage,
  isToolMessage,
  LogData,
  LogMessage,
  Message,
  ReflectedMessage,
  ResponseCompletedData,
  ResponseMessage,
  TaskStateData,
  ToolData,
  ToolMessage,
  UserMessage,
  UserMessageData,
} from '@common/types';

const convertUserMessage = (data: UserMessageData): UserMessage => ({
  id: data.id,
  type: 'user',
  content: data.content,
  images: data.images,
  promptContext: data.promptContext,
  timestamp: data.timestamp,
});

const convertResponse = (data: ResponseCompletedData): Message[] => {
  const messages: Message[] = [];
  if (data.reflectedMessage) {
    const reflected: ReflectedMessage = {
      id: uuidv4(),
      type: 'reflected-message',
      content: data.reflectedMessage,
      responseMessageId: data.messageId,
      promptContext: data.promptContext,
      timestamp: data.timestamp,
    };
    messages.push(reflected);
  }

  const response: ResponseMessage = {
    id: data.messageId,
    type: 'response',
    content: data.content,
    reasoning: data.reasoning,
    usageReport: data.usageReport,
    promptContext: data.promptContext,
    finished: true,
    timestamp: data.timestamp,
  };
  messages.push(response);
  return messages;
};

const convertLog = (data: LogData): LogMessage => ({
  id: data.id ?? uuidv4(),
  type: 'log',
  level: data.level as 'info' | 'warning' | 'error',
  content: data.message ?? '',
  promptContext: data.promptContext,
  actions: data.actions,
  timestamp: data.timestamp,
  persistent: data.persistent,
});

const convertTool = (data: ToolData): ToolMessage => ({
  id: data.id,
  type: 'tool',
  serverName: data.serverName,
  toolName: data.toolName,
  args: (data.args as Record<string, unknown> | undefined) ?? {},
  content: data.response ?? '',
  usageReport: data.usageReport,
  promptContext: data.promptContext,
  finished: data.finished,
  timestamp: data.timestamp,
});

export const convertTaskStateMessages = (messages: TaskStateData['messages']): Message[] => {
  return messages.flatMap((message) => {
    if ('level' in message) {
      return [convertLog(message)];
    }
    if (message.type === 'user') {
      return [convertUserMessage(message)];
    }
    if (message.type === 'response-completed') {
      return convertResponse(message);
    }
    if (message.serverName === TODO_TOOL_GROUP_NAME) {
      return [];
    }
    return [convertTool(message)];
  });
};

export const mergeTaskMessages = (snapshot: Message[], live: Message[]): Message[] => {
  const snapshotIds = new Set(snapshot.map((message) => message.id));
  return [...snapshot, ...live.filter((message) => !snapshotIds.has(message.id))];
};

/**
 * Number of latest messages the renderer puts into the store for the initial
 * render of a loaded task. The remaining older messages are merged in the
 * background right after the first paint.
 */
export const TASK_LOAD_MESSAGES_WINDOW = 10;

export type SplitTaskMessagesResult = {
  initialMessages: Message[];
  olderMessages: Message[];
};

/**
 * Splits the loaded message history into an initial render window and the
 * older rest. The window boundary is moved so that it never splits a
 * prompt-context group or a response + tool run: without this the message
 * grouping would produce different group ids/children before and after the
 * older messages are prepended, forcing blocks to unmount and remount.
 */
export const splitTaskMessagesForInitialRender = (messages: Message[], windowSize: number = TASK_LOAD_MESSAGES_WINDOW): SplitTaskMessagesResult => {
  if (messages.length <= windowSize) {
    return { initialMessages: messages, olderMessages: [] };
  }

  let boundary = Math.max(0, messages.length - windowSize);
  if (boundary >= messages.length) {
    return { initialMessages: [], olderMessages: messages };
  }

  const firstIndexByGroupId = new Map<string, number>();
  for (let index = 0; index < messages.length; index++) {
    const groupId = messages[index].promptContext?.group?.id;
    if (groupId && !firstIndexByGroupId.has(groupId)) {
      firstIndexByGroupId.set(groupId, index);
    }
  }

  // The backward walk over a tool run can land inside a prompt-context group,
  // and expanding to a group's first message can reveal another tool run to
  // walk over - repeat both steps until the boundary is stable.
  let changed = true;
  while (changed) {
    changed = false;

    for (let index = boundary; index < messages.length; index++) {
      const groupId = messages[index].promptContext?.group?.id;
      const firstIndex = groupId ? firstIndexByGroupId.get(groupId) : undefined;
      if (firstIndex !== undefined && firstIndex < boundary) {
        boundary = firstIndex;
        changed = true;
      }
    }

    while (boundary > 0) {
      const current = messages[boundary];
      const previous = messages[boundary - 1];
      if (isToolMessage(current) && (isToolMessage(previous) || isResponseMessage(previous))) {
        boundary--;
        changed = true;
      } else {
        break;
      }
    }
  }

  return {
    initialMessages: messages.slice(boundary),
    olderMessages: messages.slice(0, boundary),
  };
};

export const prependOlderMessages = (older: Message[], current: Message[]): Message[] => {
  if (older.length === 0) {
    return current;
  }
  const currentIds = new Set(current.map((message) => message.id));
  const olderUnique: Message[] = [];
  const seen = new Set<string>();
  for (const message of older) {
    if (seen.has(message.id) || currentIds.has(message.id)) {
      continue;
    }
    seen.add(message.id);
    olderUnique.push(message);
  }
  return [...olderUnique, ...current];
};
