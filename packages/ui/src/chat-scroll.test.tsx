import { act, render } from '@testing-library/react';
import { createRef } from 'react';
import { View, type HostInstance } from 'react-native';
import { describe, expect, it, vi } from 'vitest';

import { useChatScroll, type ChatScroll } from './chat-scroll';

/** What the chat tells the keyboard follower: keep the chat where it is (spec 0182, AC-004). */
const follow = vi.hoisted(() => ({
  skip: undefined as ((coming: boolean) => boolean) | undefined,
}));
vi.mock('./chat-keyboard-follow', () => ({
  followKeyboard: (_area: HTMLElement, skip: (coming: boolean) => boolean) => {
    follow.skip = skip;
    return () => undefined;
  },
}));

/** A scroll area of 600 px holding 2,000 px of chat, with the anchor at its end. */
function setup(onNearStart?: () => void) {
  const anchor = createRef<HostInstance>();
  const result: { current?: ChatScroll } = {};
  function Chat() {
    result.current = useChatScroll(anchor, onNearStart);
    return (
      <View testID="area" style={{ overflowY: 'auto' } as object}>
        <View testID="question" />
        <View ref={anchor} testID="anchor" />
      </View>
    );
  }
  const screen = render(<Chat />);
  const area = screen.getByTestId('area');
  Object.defineProperty(area, 'clientHeight', { configurable: true, value: 600 });
  Object.defineProperty(area, 'scrollHeight', { configurable: true, value: 2000 });
  area.getBoundingClientRect = () => ({ top: 100, bottom: 700 }) as DOMRect;
  return { screen, area, result };
}

describe('useChatScroll (spec 0069, AC-030, REQ-015)', () => {
  it('REQ-015: knows whether the chat stands at its end', () => {
    const { area, result } = setup();
    act(() => {
      area.scrollTop = 0;
      area.dispatchEvent(new Event('scroll'));
    });
    expect(result.current?.atBottom).toBe(false);
    act(() => {
      area.scrollTop = 1400;
      area.dispatchEvent(new Event('scroll'));
    });
    expect(result.current?.atBottom).toBe(true);
  });

  it('AC-030: pins a question to the top of the area, even when it is visible already', () => {
    const { area, result, screen } = setup();
    area.scrollTop = 900;
    const question = screen.getByTestId('question');
    question.getBoundingClientRect = () => ({ top: 400, bottom: 440 }) as DOMRect;
    act(() => result.current?.pin(question));
    expect(area.scrollTop).toBe(900 + 400 - 100 - 12);
  });

  it('spec 0075, AC-014: the keyboard closing after it pins the question again; a finger ends that', () => {
    const { area, result, screen } = setup();
    const question = screen.getByTestId('question');
    question.getBoundingClientRect = () => ({ top: 400, bottom: 440 }) as DOMRect;
    act(() => result.current?.pin(question));
    const resize = (height: number) =>
      act(() => {
        Object.defineProperty(area, 'clientHeight', { configurable: true, value: height });
        area.dispatchEvent(new Event('scroll'));
      });
    area.scrollTop = 500;
    resize(800);
    expect(area.scrollTop).toBe(500 + 400 - 100 - 12);
    const touch = new Event('touchstart');
    Object.assign(touch, { touches: [{}] });
    act(() => {
      area.dispatchEvent(touch);
    });
    area.scrollTop = 700;
    resize(600);
    expect(area.scrollTop).toBe(700);
  });

  it('spec 0185, AC-003 (S10-03): a pinned question lets go when the keyboard comes, so the end stays above the field', () => {
    const { result, screen } = setup();
    const question = screen.getByTestId('question');
    question.getBoundingClientRect = () => ({ top: 400, bottom: 440 }) as DOMRect;
    act(() => result.current?.pin(question));
    // The keyboard going after "Senden" keeps it (spec 0182, AC-004).
    expect(follow.skip?.(false)).toBe(true);
    expect(result.current?.isPinned()).toBe(true);
    expect(follow.skip?.(true)).toBe(false);
    expect(result.current?.isPinned()).toBe(false);
  });

  it('spec 0185, AC-011 (S10-11): a hint growing the field over the chat moves the chat up by as much; one going moves it back', () => {
    const { area, result } = setup();
    area.scrollTop = 600;
    act(() => result.current?.shiftBy(56));
    expect(area.scrollTop).toBe(656);
    act(() => result.current?.shiftBy(-56));
    expect(area.scrollTop).toBe(600);
  });

  it('spec 0168, AC-009 (TS-09): tells whether the chat is taller than its area', () => {
    const { area, result } = setup();
    act(() => {
      area.dispatchEvent(new Event('scroll'));
    });
    expect(result.current?.overflows).toBe(true);
    act(() => {
      Object.defineProperty(area, 'scrollHeight', { configurable: true, value: 600 });
      area.dispatchEvent(new Event('scroll'));
    });
    expect(result.current?.overflows).toBe(false);
  });

  it('spec 0168, AC-003 (TS-03): at its end, the area getting shorter (the keyboard reported) keeps the end in view', () => {
    const { area, result } = setup();
    act(() => {
      area.scrollTop = 1400;
      area.dispatchEvent(new Event('scroll'));
    });
    expect(result.current?.atBottom).toBe(true);
    act(() => {
      Object.defineProperty(area, 'clientHeight', { configurable: true, value: 270 });
      area.dispatchEvent(new Event('scroll'));
    });
    expect(area.scrollTop).toBe(2000 - 270);
    expect(result.current?.atBottom).toBe(true);
  });

  it('spec 0168, AC-003: away from its end, the area getting shorter moves nothing', () => {
    const { area } = setup();
    act(() => {
      area.scrollTop = 600;
      area.dispatchEvent(new Event('scroll'));
    });
    act(() => {
      Object.defineProperty(area, 'clientHeight', { configurable: true, value: 270 });
      area.dispatchEvent(new Event('scroll'));
    });
    expect(area.scrollTop).toBe(600);
  });

  it('spec 0075, AC-014: the first question of a chat stays where the page put it', () => {
    const { area, result, screen } = setup();
    area.scrollTop = 0;
    const question = screen.getByTestId('question');
    // 16 px under the header by the page's padding, more than the gap of a pinned question.
    question.getBoundingClientRect = () => ({ top: 116, bottom: 156 }) as DOMRect;
    (screen.getByTestId('anchor') as HTMLElement).getBoundingClientRect = () =>
      ({ top: 2010, bottom: 2011 }) as DOMRect;
    act(() => result.current?.pin(question));
    expect(area.scrollTop).toBe(0);
    // With the room under it the chat is exactly as high as the area: nothing to scroll.
    expect(result.current?.room).toBe(600 - 90 - 16);
  });

  it('REQ-015: "Nach unten" goes to the end; the room under a short answer leaves what comes after it', () => {
    const { area, result, screen } = setup();
    act(() => result.current?.toBottom(false));
    expect(area.scrollTop).toBe(2000 - 600);
    act(() => area.dispatchEvent(new Event('scroll')));
    // The anchor, the field's room and the gap to the header stand outside the exchange.
    (screen.getByTestId('anchor') as HTMLElement).getBoundingClientRect = () =>
      ({ top: 610, bottom: 611 }) as DOMRect;
    act(() => area.dispatchEvent(new Event('scroll')));
    expect(result.current?.room).toBe(600 - 90 - 12);
  });

  it('spec 0069, AC-037: near the beginning it asks for older messages, only on the way up', () => {
    const onNearStart = vi.fn();
    const { area } = setup(onNearStart);
    const scrollTo = (top: number) =>
      act(() => {
        area.scrollTop = top;
        area.dispatchEvent(new Event('scroll'));
      });
    scrollTo(1400);
    scrollTo(900);
    expect(onNearStart).not.toHaveBeenCalled();
    scrollTo(350);
    expect(onNearStart).toHaveBeenCalledTimes(1);
    scrollTo(380);
    expect(onNearStart).toHaveBeenCalledTimes(1);
  });

  it('spec 0069, AC-037: messages coming in above move nothing in view', () => {
    const { area, result } = setup();
    act(() => {
      area.scrollTop = 120;
      area.dispatchEvent(new Event('scroll'));
    });
    Object.defineProperty(area, 'scrollHeight', { configurable: true, value: 3500 });
    act(() => result.current?.keepPlace());
    expect(area.scrollTop).toBe(1620);
  });

  it('spec 0069, AC-037: still means no finger and no gliding, else iOS drops the place', async () => {
    vi.useFakeTimers();
    try {
      const { area, result } = setup();
      const touch = (type: string, fingers: number) =>
        area.dispatchEvent(Object.assign(new Event(type), { touches: { length: fingers } }));
      touch('touchstart', 1);
      let still = false;
      void result.current?.whenStill().then(() => {
        still = true;
      });
      await vi.advanceTimersByTimeAsync(1000);
      expect(still).toBe(false);
      touch('touchend', 0);
      for (let glide = 0; glide < 5; glide += 1) {
        act(() => area.dispatchEvent(new Event('scroll')));
        await vi.advanceTimersByTimeAsync(100);
      }
      expect(still).toBe(false);
      await vi.advanceTimersByTimeAsync(300);
      expect(still).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });
});
