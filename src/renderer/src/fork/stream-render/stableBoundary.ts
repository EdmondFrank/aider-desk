const FENCE_PAIRS = [
  ['````', '````'],
  ['```', '```'],
  ['<source>', '</source>'],
  ['<code>', '</code>'],
  ['<pre>', '</pre>'],
  ['<codeblock>', '</codeblock>'],
  ['<sourcecode>', '</sourcecode>'],
] as const;

const SPECIAL_BLOCKS = [
  ['<custom-command-bash>', '</custom-command-bash>'],
  ['<compacted-edits>', '</compacted-edits>'],
] as const;

const LEGACY_THINKING_FORMAT = /►\s*\*\*(?:THINKING|ANSWER)\*\*/i;
const STRUCTURED_LINE = /^(?:[-*+]|\d+[.)]|>|\|)/;
const INDENTED_LINE = /^\s/;

/** Minimum size of a memoized slice, so the live tail stays small. */
export const MIN_ADVANCE = 1024;

export const isLegacyThinkingFormat = (content: string): boolean => LEGACY_THINKING_FORMAT.test(content);

export type Slice = {
  start: number;
  text: string;
};

const isSafeBoundary = (previousLine: string, nextLine: string): boolean => {
  const previous = previousLine.trimEnd();
  const next = nextLine.trim();

  if (!previous || !next) {
    return false;
  }
  // list items, quotes and table rows can continue across blank lines
  if (STRUCTURED_LINE.test(previous) || INDENTED_LINE.test(previousLine)) {
    return false;
  }
  if (previous.endsWith('|')) {
    return false;
  }
  // a table continuation, an indented continuation or an HTML block starts on the next line
  if (INDENTED_LINE.test(nextLine) || next.startsWith('|') || next.startsWith('<')) {
    return false;
  }

  return true;
};

const findNextNonBlank = (lines: string[], from: number): number => {
  for (let i = from + 1; i < lines.length; i++) {
    if (lines[i].trim()) {
      return i;
    }
  }
  return -1;
};

/**
 * Returns every offset that is safe to split the content at, ascending.
 *
 * A split is only accepted at a blank line that is not inside a fenced/HTML-special block,
 * a list, a blockquote, a table or an indented continuation, so rendering the slices
 * separately produces the same markup as rendering the whole message at once.
 */
export const findStableBoundaries = (content: string): number[] => {
  if (!content.includes('\n')) {
    return [];
  }

  const lines = content.split('\n');
  const lineStarts: number[] = [];
  let offset = 0;
  for (const line of lines) {
    lineStarts.push(offset);
    offset += line.length + 1;
  }

  const boundaries: number[] = [];
  let fenceEnd: string | null = null;
  let specialEnd: string | null = null;
  let previousNonBlank = -1;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const trimmed = line.trim();

    if (fenceEnd || specialEnd) {
      const end = fenceEnd ?? specialEnd;
      if (trimmed === end) {
        fenceEnd = null;
        specialEnd = null;
      }
      if (trimmed) {
        previousNonBlank = i;
      }
      continue;
    }

    if (!trimmed) {
      const next = findNextNonBlank(lines, i);
      const previous = previousNonBlank === -1 ? '' : lines[previousNonBlank];
      if (next !== -1 && isSafeBoundary(previous, lines[next])) {
        boundaries.push(lineStarts[i] + line.length + 1);
      }
      continue;
    }

    const fence = FENCE_PAIRS.find(([start]) => trimmed.startsWith(start));
    if (fence) {
      fenceEnd = fence[1];
      previousNonBlank = i;
      continue;
    }

    const special = SPECIAL_BLOCKS.find(([open]) => trimmed === open);
    if (special) {
      specialEnd = special[1];
      previousNonBlank = i;
      continue;
    }

    previousNonBlank = i;
  }

  return boundaries.filter((boundary) => boundary > 0 && boundary <= content.length);
};

/** Returns the last safe split offset, or 0 when the whole content has to be parsed at once. */
export const findStableBoundary = (content: string): number => {
  const boundaries = findStableBoundaries(content);
  return boundaries.length ? boundaries[boundaries.length - 1] : 0;
};

/**
 * Splits the content into slices of at least `MIN_ADVANCE` bytes at safe boundaries, plus the
 * trailing live slice. Every slice but the last is stable between streaming frames.
 */
export const splitSlices = (content: string): Slice[] => {
  const slices: Slice[] = [];
  let start = 0;

  for (const boundary of findStableBoundaries(content)) {
    if (boundary - start < MIN_ADVANCE) {
      continue;
    }
    slices.push({ start, text: content.slice(start, boundary) });
    start = boundary;
  }

  if (start < content.length) {
    slices.push({ start, text: content.slice(start) });
  }

  return slices;
};
