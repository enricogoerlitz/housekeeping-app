import { act, render, renderHook, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { reducedMotion } from '../test/mocks/reanimated';
import { Text } from './primitives';
import { NOTES_GLIDE_MS, NotesArea, useNotesPresence } from './top-notes';

// Fake frames and timers: no real waiting, so a busy machine cannot make the frame late.
const advance = (ms: number) =>
  act(() => {
    vi.advanceTimersByTime(ms);
  });
const frames = () => advance(100);

beforeEach(() => {
  vi.useFakeTimers({
    toFake: ['requestAnimationFrame', 'cancelAnimationFrame', 'setTimeout', 'clearTimeout'],
  });
});

afterEach(() => {
  vi.useRealTimers();
  reducedMotion.value = false;
});

describe('useNotesPresence (spec 0171, REQ-009)', () => {
  it('AC-020: notes shown from the start stand at once', () => {
    const { result } = renderHook(() => useNotesPresence(true));
    expect(result.current).toEqual({ present: true, open: true });
  });

  it('AC-020: coming notes start closed and open a frame later', () => {
    const { result, rerender } = renderHook((shown: boolean) => useNotesPresence(shown), {
      initialProps: false,
    });
    expect(result.current.present).toBe(false);
    rerender(true);
    expect(result.current).toEqual({ present: true, open: false });
    frames();
    expect(result.current).toEqual({ present: true, open: true });
  });

  it('AC-020: going notes close at once and leave after their glide', () => {
    const { result, rerender } = renderHook((shown: boolean) => useNotesPresence(shown), {
      initialProps: true,
    });
    rerender(false);
    expect(result.current).toEqual({ present: true, open: false });
    advance(NOTES_GLIDE_MS + 50);
    expect(result.current.present).toBe(false);
  });

  it('AC-020: notes that come back while leaving open again and stay', () => {
    const { result, rerender } = renderHook((shown: boolean) => useNotesPresence(shown), {
      initialProps: true,
    });
    rerender(false);
    rerender(true);
    advance(NOTES_GLIDE_MS + 50);
    expect(result.current).toEqual({ present: true, open: true });
  });

  it('AC-022: with reduced motion they come and go at once', () => {
    reducedMotion.value = true;
    const { result, rerender } = renderHook((shown: boolean) => useNotesPresence(shown), {
      initialProps: false,
    });
    rerender(true);
    expect(result.current).toEqual({ present: true, open: true });
    rerender(false);
    expect(result.current.present).toBe(false);
  });
});

describe('NotesArea (spec 0171, REQ-009)', () => {
  it('AC-020: closed it is as high as the room it takes over from the page', () => {
    render(
      <NotesArea open={false} collapsedHeight={47} testID="notes">
        <Text>Offline</Text>
      </NotesArea>,
    );
    const area = screen.getByTestId('notes');
    expect(area.style.height).toBe('47px');
    expect(area.style.overflow).toBe('hidden');
  });

  it('AC-020: open it takes the height of its content', () => {
    render(
      <NotesArea open collapsedHeight={47} testID="notes">
        <Text>Offline</Text>
      </NotesArea>,
    );
    // Not measured yet (jsdom has no layout): the content decides.
    expect(screen.getByTestId('notes').style.height).toBe('');
  });
});
