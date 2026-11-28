import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from '@testing-library/react';

const { createTokens } = vi.hoisted(() => ({ createTokens: vi.fn(() => undefined) }));

vi.mock('../utils', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../utils')>()),
  createTokens,
}));

vi.mock('@/hooks/useRefractorLanguage', () => ({ useRefractorLanguage: () => true }));

import { UDiffViewer } from '../UDiffViewer';

const udiff = (added: string) => `diff --git a/x b/x\n--- a/x\n+++ b/x\n@@ -1,2 +1,2 @@\n-a\n+${added}\n b\n`;

describe('UDiffViewer tokenization', () => {
  beforeEach(() => createTokens.mockClear());

  it('tokenizes a settled diff once and reuses the tokens across re-renders', () => {
    const { rerender } = render(<UDiffViewer udiff={udiff('b')} language="typescript" />);
    expect(createTokens).toHaveBeenCalledTimes(1);

    rerender(<UDiffViewer udiff={udiff('b')} language="typescript" activeLineKey="I1" />);
    expect(createTokens).toHaveBeenCalledTimes(1);
  });

  it('does not re-tokenize while the diff is still streaming', () => {
    const { rerender } = render(<UDiffViewer udiff={udiff('b')} language="typescript" />);
    expect(createTokens).toHaveBeenCalledTimes(1);

    rerender(<UDiffViewer udiff={udiff('bb')} language="typescript" />);
    rerender(<UDiffViewer udiff={udiff('bbb')} language="typescript" />);

    expect(createTokens).toHaveBeenCalledTimes(1);
  });
});
