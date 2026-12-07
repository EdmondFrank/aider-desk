import { autocompletion, startCompletion } from '@codemirror/autocomplete';
import { EditorState } from '@codemirror/state';
import { EditorView, tooltips } from '@codemirror/view';
import { waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { wordCompletions } from '../wordCompletions';

const path = 'packages/extensions/extensions/programmatic-tool-calls/index.ts';
let view: EditorView | undefined;
let host: HTMLDivElement | undefined;

afterEach(() => {
  view?.destroy();
  view = undefined;
  host?.remove();
  host = undefined;
});

describe('completion tooltip layering', () => {
  it('mounts the tooltip outside the scrollable editor wrapper so it cannot be clipped', async () => {
    host = document.createElement('div');
    host.style.overflowY = 'auto';
    host.style.maxHeight = '40vh';
    document.body.appendChild(host);

    const source = vi.fn(async () => wordCompletions(1, [], [path]));
    const editor = new EditorView({
      state: EditorState.create({
        doc: 'p',
        selection: { anchor: 1 },
        extensions: [tooltips({ parent: document.body }), autocompletion({ override: [source], selectOnOpen: false })],
      }),
      parent: host,
    });
    view = editor;

    startCompletion(editor);
    await waitFor(() => expect(document.querySelector('.cm-tooltip-autocomplete')).not.toBeNull());

    const tooltip = document.querySelector('.cm-tooltip-autocomplete') as HTMLElement;
    expect(host.contains(tooltip)).toBe(false);
    expect(editor.dom.contains(tooltip)).toBe(false);
  });
});
