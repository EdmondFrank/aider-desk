import { renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const loadInlineReactIcons = vi.fn();

vi.mock('../extension-icons-inline', () => ({
  loadInlineReactIcons,
}));

const packs: Record<string, Record<string, unknown>> = {
  Fi: { FiActivity: () => null },
  Md: { MdAbc: () => null },
};

const importModule = async () => {
  vi.resetModules();
  return import('../extension-icons');
};

describe('extension-icons', () => {
  beforeEach(() => {
    loadInlineReactIcons.mockReset();
    loadInlineReactIcons.mockResolvedValue(packs);
  });

  it('does not load the packs when the hook is disabled', async () => {
    const { useReactIcons } = await importModule();

    const { result } = renderHook(() => useReactIcons(false));

    expect(result.current).toBeNull();
    expect(loadInlineReactIcons).not.toHaveBeenCalled();
  });

  it('loads the packs when enabled and shares them with every mounted hook', async () => {
    const { useReactIcons } = await importModule();

    const silent = renderHook(() => useReactIcons(false));
    const active = renderHook(() => useReactIcons(true));

    await waitFor(() => expect(active.result.current).toBe(packs));
    await waitFor(() => expect(silent.result.current).toBe(packs));
    expect(loadInlineReactIcons).toHaveBeenCalledTimes(1);
  });

  it('reuses the loaded packs for later hooks without loading again', async () => {
    const { useReactIcons, loadReactIcons } = await importModule();

    await loadReactIcons();
    const { result } = renderHook(() => useReactIcons(true));

    expect(result.current).toBe(packs);
    expect(loadInlineReactIcons).toHaveBeenCalledTimes(1);
  });

  it('falls back to the stubs when loading fails', async () => {
    loadInlineReactIcons.mockRejectedValue(new Error('boom'));
    const { loadReactIcons, iconPackStubs } = await importModule();

    const loaded = await loadReactIcons();

    expect(loaded).toEqual(iconPackStubs);
  });
});
