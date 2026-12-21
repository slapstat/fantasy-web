import { act, renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { usePlannerLayout } from './planner-layout';

/**
 * A window whose width can be changed under the hook: one answer to the phone query, shared by
 * every list the hook asks for, and the listeners on them.
 */
function window640() {
  const listeners = new Set<(event: MediaQueryListEvent) => void>();
  const asked: string[] = [];
  let phone = false;
  vi.spyOn(window, 'matchMedia').mockImplementation((media: string) => {
    asked.push(media);
    return {
      media,
      get matches() {
        return phone;
      },
      onchange: null,
      addEventListener: (_type: string, listener: (event: MediaQueryListEvent) => void) =>
        listeners.add(listener),
      removeEventListener: (_type: string, listener: (event: MediaQueryListEvent) => void) =>
        listeners.delete(listener),
    } as unknown as MediaQueryList;
  });
  return {
    asked,
    listeners,
    resize(toPhone: boolean) {
      phone = toPhone;
      for (const listener of [...listeners]) {
        listener({ matches: toPhone, media: '(max-width: 640px)' } as MediaQueryListEvent);
      }
    },
  };
}

describe('usePlannerLayout', () => {
  it('lays out as a desktop where no media query matches', () => {
    // app/test-setup.ts's matchMedia, which answers no to everything.
    const { result } = renderHook(() => usePlannerLayout());

    expect(result.current).toBe('desktop');
  });

  it('lays out as a phone at 640px and under, and follows the window as it is resized', () => {
    const media = window640();
    media.resize(true);
    const { result } = renderHook(() => usePlannerLayout());
    expect(result.current).toBe('phone');
    expect(new Set(media.asked)).toEqual(new Set(['(max-width: 640px)']));

    act(() => media.resize(false));
    expect(result.current).toBe('desktop');

    act(() => media.resize(true));
    expect(result.current).toBe('phone');
  });

  it('stops listening to the window once nothing reads the layout', () => {
    const media = window640();
    const { unmount } = renderHook(() => usePlannerLayout());
    expect(media.listeners.size).toBe(1);

    unmount();

    expect(media.listeners.size).toBe(0);
  });
});
