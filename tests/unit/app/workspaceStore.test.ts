// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { STORAGE_KEY } from '@/stores/persistence';
import { useWorkspaceStore } from '@/stores/workspaceStore';

const saved = () => JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null') as { termId: string } | null;

describe('workspace saving', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    localStorage.clear();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('waits for a pause in edits before writing', () => {
    useWorkspaceStore.getState().setTerm('2026-fall');
    expect(saved()).toBeNull();
    vi.advanceTimersByTime(300);
    expect(saved()?.termId).toBe('2026-fall');
  });

  it('writes a pending change at once when the page is being left', () => {
    useWorkspaceStore.getState().setTerm('2027-winter');
    expect(saved()).toBeNull();
    window.dispatchEvent(new Event('pagehide'));
    expect(saved()?.termId).toBe('2027-winter');
  });

  it('does not write on leaving when nothing is pending', () => {
    useWorkspaceStore.getState().setTerm('2026-fall');
    vi.advanceTimersByTime(300);
    localStorage.clear();
    window.dispatchEvent(new Event('pagehide'));
    expect(saved()).toBeNull();
  });
});
