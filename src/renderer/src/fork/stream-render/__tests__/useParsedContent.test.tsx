import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';

const parsed = vi.hoisted(() => ({ lengths: [] as number[] }));

vi.mock('@/components/message/utils', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/components/message/utils')>();
  return {
    ...actual,
    parseMessageContent: (...args: Parameters<typeof actual.parseMessageContent>) => {
      parsed.lengths.push((args[1] ?? '').length);
      return actual.parseMessageContent(...args);
    },
  };
});

// jsdom has no requestIdleCallback; upstream CodeBlock defers highlighting behind it
beforeAll(() => {
  globalThis.requestIdleCallback = ((callback: IdleRequestCallback) =>
    setTimeout(() => callback({ didTimeout: false, timeRemaining: () => 0 }), 0)) as unknown as typeof requestIdleCallback;
  globalThis.cancelIdleCallback = ((handle: number) => clearTimeout(handle)) as unknown as typeof cancelIdleCallback;
});

import { useParsedContent } from '../useParsedContent';

import type { ReactNode } from 'react';

import { parseMessageContent } from '@/components/message/utils';
import { createMockApi } from '@/__tests__/mocks/api';
import { ApiContext } from '@/contexts/ApiContext';

const api = createMockApi();
const withApi = (node: ReactNode) => <ApiContext.Provider value={api}>{node}</ApiContext.Provider>;

type Props = {
  content: string;
};

const Harness = ({ content }: Props) => {
  const node = useParsedContent('/project', content, [], true, true, undefined, undefined);
  return <div data-testid="out">{node}</div>;
};

const paragraph = (index: number) => `Paragraph ${index}: ${'lorem ipsum dolor sit amet consectetur adipiscing elit sed do eiusmod tempor. '.repeat(3)}\n\n`;
const streamContent = (count: number) => Array.from({ length: count }, (_, index) => paragraph(index)).join('');

describe('fork useParsedContent', () => {
  beforeEach(() => {
    parsed.lengths = [];
  });

  it('parses far fewer bytes than re-parsing the whole message every frame', () => {
    const chunks = 40;
    const { rerender } = render(withApi(<Harness content={paragraph(0)} />));

    let naiveBytes = paragraph(0).length;
    for (let i = 1; i < chunks; i++) {
      const content = streamContent(i + 1);
      naiveBytes += content.length;
      rerender(withApi(<Harness content={content} />));
    }

    const actualBytes = parsed.lengths.reduce((sum, length) => sum + length, 0);
    expect(streamContent(chunks).length).toBeGreaterThan(8000);
    expect(actualBytes).toBeLessThan(naiveBytes * 0.35);
  });

  it('keeps every per-frame parse small', () => {
    const { rerender } = render(withApi(<Harness content={streamContent(2)} />));

    for (let i = 2; i < 30; i++) {
      parsed.lengths = [];
      rerender(withApi(<Harness content={streamContent(i + 1)} />));
      expect(Math.max(...parsed.lengths)).toBeLessThan(3000);
    }
  });

  it('renders the same markup as a single upstream pass', () => {
    const content = 'First paragraph with **bold** text.\n\n- item one\n- item two\n\n```ts\nconst a = 1;\n```\n\n| a | b |\n|---|---|\n| 1 | 2 |\n';

    const { container } = render(withApi(<Harness content={content} />));
    const { container: upstreamContainer } = render(withApi(<div>{parseMessageContent('/project', content, [], true, true, undefined, undefined)}</div>));

    // splitting can only change whitespace *between* blocks; the element structure and the text
    // must stay identical to a single upstream pass
    const normalize = (html: string | undefined) => (html ?? '').replace(/>\s+</g, '><').replace(/\s+/g, ' ');
    expect(normalize(container.firstElementChild?.innerHTML)).toBe(normalize(upstreamContainer.firstElementChild?.innerHTML));
    expect(screen.getByTestId('out').textContent).toContain('item one');
  });
});
