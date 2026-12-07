/**
 * Upgrades single-dollar inline math (`$...$`) to double-dollar form (`$$...$$`)
 * so remark-math renders it while ordinary currency amounts (e.g. "$500 at $1k")
 * stay literal. A span is treated as math only when its content unmistakably
 * looks like LaTeX (a backslash command, `^` or `_`) and has no leading/trailing
 * whitespace, matching remark-math's own inline math rules. Code fences and
 * inline code spans are left untouched.
 */

const MATH_HINT_REGEX = /\\[a-zA-Z]|[_^]/;
const FENCE_REGEX = /^\s{0,3}(`{3,}|~{3,})/;

export const upgradeInlineMath = (text: string): string => {
  const lines = text.split('\n');
  let inFence = false;
  let fenceMarker = '';

  for (let lineIndex = 0; lineIndex < lines.length; lineIndex++) {
    const line = lines[lineIndex];
    const fenceMatch = line.match(FENCE_REGEX);
    if (fenceMatch) {
      if (!inFence) {
        inFence = true;
        fenceMarker = fenceMatch[1][0];
      } else if (fenceMatch[1][0] === fenceMarker) {
        inFence = false;
        fenceMarker = '';
      }
      continue;
    }
    if (!inFence) {
      lines[lineIndex] = upgradeLine(line);
    }
  }
  return lines.join('\n');
};

const upgradeLine = (line: string): string => {
  const segments = line.split(/(`[^`]*`)/);
  for (let segmentIndex = 0; segmentIndex < segments.length; segmentIndex += 2) {
    segments[segmentIndex] = upgradeSegment(segments[segmentIndex]);
  }
  return segments.join('');
};

const upgradeSegment = (text: string): string => {
  let result = '';
  let index = 0;
  while (index < text.length) {
    const char = text[index];
    if (char === '\\') {
      result += text.slice(index, index + 2);
      index += 2;
      continue;
    }
    if (char !== '$') {
      result += char;
      index += 1;
      continue;
    }
    if (text[index + 1] === '$') {
      result += '$$';
      index += 2;
      continue;
    }
    const closeIndex = findClosingDollar(text, index + 1);
    if (closeIndex !== -1 && looksLikeMath(text.slice(index + 1, closeIndex))) {
      result += `$$${text.slice(index + 1, closeIndex)}$$`;
      index = closeIndex + 1;
      continue;
    }
    result += '$';
    index += 1;
  }
  return result;
};

const findClosingDollar = (text: string, from: number): number => {
  for (let index = from; index < text.length; index++) {
    if (text[index] === '\\') {
      index += 1;
      continue;
    }
    if (text[index] !== '$') {
      continue;
    }
    return text[index + 1] === '$' ? -1 : index;
  }
  return -1;
};

const looksLikeMath = (inner: string): boolean => {
  if (!inner || inner !== inner.trim()) {
    return false;
  }
  return MATH_HINT_REGEX.test(inner);
};
