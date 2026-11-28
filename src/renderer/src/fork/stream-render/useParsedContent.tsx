import { memo } from 'react';

import { isLegacyThinkingFormat, splitSlices } from './stableBoundary';

import type { ReactNode } from 'react';

import { ThinkingAnswerBlock } from '@/components/message/ThinkingAnswerBlock';
import { parseMessageContent } from '@/components/message/utils';

type SliceProps = {
  baseDir: string;
  source: string;
  files: string[];
  filesKey: string;
  taskId?: string;
};

// `files` is only consulted when a fence opens; comparing `filesKey` instead of the array keeps
// the memo stable when a parent re-creates the array on every render.
const areSlicePropsEqual = (previous: SliceProps, next: SliceProps): boolean =>
  previous.source === next.source && previous.baseDir === next.baseDir && previous.taskId === next.taskId && previous.filesKey === next.filesKey;

const MarkdownSlice = memo(({ baseDir, source, files, taskId }: SliceProps) => {
  return <>{parseMessageContent(baseDir, source, files, true, true, undefined, taskId)}</>;
}, areSlicePropsEqual);

MarkdownSlice.displayName = 'MarkdownSlice';

/**
 * fork: see docs/lite-fork.md.
 *
 * Drop-in replacement for the upstream `useParsedContent`, with the same signature. Markup is
 * still produced by the upstream `parseMessageContent` (so components, plugins and every
 * legacy/special block behave exactly as upstream); this hook only splits a streaming message
 * at safe boundaries and memoizes the slices, so the growing message is no longer re-parsed in
 * full on every animation frame.
 */
export const useParsedContent = (
  baseDir: string,
  content: string | null | undefined,
  allFiles: string[],
  renderMarkdown = false,
  renderThinking = true,
  reasoning?: string | null,
  taskId?: string,
): ReactNode => {
  const text = content ?? '';

  if (!text && !reasoning) {
    return null;
  }

  if (reasoning) {
    return renderThinking ? (
      <ThinkingAnswerBlock thinking={reasoning} answer={text} baseDir={baseDir} allFiles={allFiles} renderMarkdown={renderMarkdown} taskId={taskId} />
    ) : (
      parseMessageContent(baseDir, text || reasoning, allFiles, renderMarkdown, renderThinking, undefined, taskId)
    );
  }

  if (!renderMarkdown || isLegacyThinkingFormat(text)) {
    return parseMessageContent(baseDir, text, allFiles, renderMarkdown, renderThinking, undefined, taskId);
  }

  const slices = splitSlices(text);
  if (slices.length < 2) {
    return parseMessageContent(baseDir, text, allFiles, true, renderThinking, undefined, taskId);
  }

  const filesKey = allFiles.join('\n');

  return (
    <>
      {slices.map((slice) => (
        <MarkdownSlice key={slice.start} baseDir={baseDir} source={slice.text} files={allFiles} filesKey={filesKey} taskId={taskId} />
      ))}
    </>
  );
};
