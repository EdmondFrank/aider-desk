// fork: see docs/lite-fork.md — the implementation lives in
// src/renderer/src/fork/stream-render/useParsedContent.tsx so this upstream file stays a stub.
import type { ReactNode } from 'react';

import { useParsedContent as useParsedContentIncremental } from '@/fork/stream-render/useParsedContent';

export const useParsedContent = (
  baseDir: string,
  content: string | null | undefined,
  allFiles: string[],
  renderMarkdown = false,
  renderThinking = true,
  reasoning?: string | null,
  taskId?: string,
): ReactNode => useParsedContentIncremental(baseDir, content, allFiles, renderMarkdown, renderThinking, reasoning, taskId);
