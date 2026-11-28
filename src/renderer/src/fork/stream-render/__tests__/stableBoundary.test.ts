import { describe, expect, it } from 'vitest';

import { findStableBoundary, isLegacyThinkingFormat } from '../stableBoundary';

const split = (content: string) => {
  const boundary = findStableBoundary(content);
  return { prefix: content.slice(0, boundary), tail: content.slice(boundary), boundary };
};

describe('findStableBoundary', () => {
  it('returns 0 without a blank line', () => {
    expect(findStableBoundary('one line')).toBe(0);
    expect(findStableBoundary('line one\nline two\n')).toBe(0);
  });

  it('splits after a blank line between paragraphs', () => {
    const content = 'first paragraph\n\nsecond paragraph\n';
    const { prefix, tail } = split(content);
    expect(prefix).toBe('first paragraph\n\n');
    expect(tail).toBe('second paragraph\n');
  });

  it('keeps the split before an open code fence', () => {
    const content = 'intro\n\n```ts\nconst a = 1;\n';
    expect(split(content).prefix).toBe('intro\n\n');
  });

  it('splits before a closed code fence is followed by prose', () => {
    const content = 'intro\n\n```ts\nconst a = 1;\n```\n\nafter\n';
    const { prefix, tail } = split(content);
    expect(prefix).toBe('intro\n\n```ts\nconst a = 1;\n```\n\n');
    expect(tail).toBe('after\n');
  });

  it('does not split between list items or before indented content', () => {
    expect(findStableBoundary('- one\n\n- two\n')).toBe(0);
    expect(findStableBoundary('para\n\n    indented code\n')).toBe(0);
    expect(findStableBoundary('| a |\n\n| b |\n')).toBe(0);
  });

  it('splits before a block that starts on the next line', () => {
    expect(split('para\n\n> quote\n').prefix).toBe('para\n\n');
    expect(split('para\n\n```js\nx\n```\n\nafter\n').prefix).toBe('para\n\n```js\nx\n```\n\n');
  });

  it('does not split inside special tag blocks', () => {
    expect(findStableBoundary('intro\n\n<compacted-edits>\n\n</compacted-edits>\n\nafter\n')).toBe(
      'intro\n\n<compacted-edits>\n\n</compacted-edits>\n\n'.length,
    );
    expect(findStableBoundary('<custom-command-bash>\n\nls\n')).toBe(0);
  });

  it('keeps prefix + tail equal to the content', () => {
    const content = 'a\n\nb\n\n```js\nx\n```\n\nc\n';
    const { prefix, tail } = split(content);
    expect(prefix + tail).toBe(content);
    expect(prefix).toBe('a\n\nb\n\n```js\nx\n```\n\n');
  });

  it('detects the legacy thinking/answer format', () => {
    expect(isLegacyThinkingFormat('---\n► **THINKING**\nfoo')).toBe(true);
    expect(isLegacyThinkingFormat('---\n► **ANSWER**\nfoo')).toBe(true);
    expect(isLegacyThinkingFormat('plain markdown')).toBe(false);
  });
});
