// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { anchoredTop, followKeyboard } from './chat-keyboard-follow';
import type { KeyboardMotion } from './keyboard-motion';
import type { KeyboardState } from './keyboard-state';

// Spec 0182, REQ-001: the chat keeps what stood right above the field there while the keyboard
// comes and goes (S9-03, S9-05, S9-06).

const CLOSED: KeyboardState = { open: false, inset: 0, visibleHeight: 714 };
const EXPECTED: KeyboardState = { open: true, inset: 330, visibleHeight: 384, expected: true };
const OPEN: KeyboardState = { open: true, inset: 330, visibleHeight: 384 };
const LEAVING: KeyboardState = { open: false, inset: 0, visibleHeight: 714, leaving: true };

let listener: ((next: KeyboardState) => void) | undefined;
let motion: KeyboardMotion | undefined;
/** The area's height while the layout the keyboard will give is measured. */
let measuring = false;
vi.mock('./keyboard', () => ({
  keyboardMotion: () => motion,
  measureWithKeyboard: <T>(_next: KeyboardState, measure: () => T): T => {
    measuring = true;
    try {
      return measure();
    } finally {
      measuring = false;
    }
  },
  onKeyboardLayout: (next: (state: KeyboardState) => void) => {
    listener = next;
    return () => {
      listener = undefined;
    };
  },
}));

/** A chat area of `client` px (300 with the keyboard) holding 2,000 px; scrollTop is clamped. */
function chatArea(client: { value: number }, total = { value: 2000 }) {
  const area = document.createElement('div');
  const content = document.createElement('div');
  area.append(content);
  document.body.append(area);
  let top = 0;
  const shown = () => (measuring ? 300 : client.value);
  Object.defineProperty(area, 'clientHeight', { configurable: true, get: shown });
  Object.defineProperty(area, 'scrollHeight', { configurable: true, get: () => total.value });
  Object.defineProperty(area, 'scrollTop', {
    configurable: true,
    get: () => top,
    set: (value: number) => {
      top = Math.max(0, Math.min(total.value - shown(), value));
    },
  });
  return { area, content };
}

const RISE: KeyboardMotion = {
  rising: true,
  start: 1100,
  duration: 350,
  curve: [0.25, 0.9, 0.3, 1],
};
const SINK: KeyboardMotion = {
  rising: false,
  start: 1036,
  duration: 120,
  curve: [0.1, 0.1, 0.65, 1],
};

describe('anchoredTop', () => {
  it('AC-001: shorter, the area scrolls on by what it lost; never past its end', () => {
    expect(
      anchoredTop({ top: 500, client: 654, height: 2000 }, { client: 300, height: 2000 }),
    ).toBe(854);
    expect(
      anchoredTop({ top: 1346, client: 654, height: 2000 }, { client: 300, height: 2000 }),
    ).toBe(1700);
  });

  it('AC-003: taller, it scrolls back by what it gained; never above its start', () => {
    expect(
      anchoredTop({ top: 1700, client: 300, height: 2000 }, { client: 654, height: 2000 }),
    ).toBe(1346);
    expect(
      anchoredTop({ top: 100, client: 300, height: 2000 }, { client: 654, height: 2000 }),
    ).toBe(0);
  });
});

describe('anchoredTop at the end', () => {
  it('AC-006: a chat at its end stays at its end, also when the room below the messages changes', () => {
    // Keyboard up: 1,809 px of chat in 300 px. Gone: the "Auswahl" room comes back (1,957 px).
    expect(
      anchoredTop({ top: 1509, client: 300, height: 1809 }, { client: 654, height: 1957 }),
    ).toBe(1303);
    expect(
      anchoredTop({ top: 1303, client: 654, height: 1957 }, { client: 300, height: 1809 }),
    ).toBe(1509);
    // Not at its end: it keeps its bottom.
    expect(
      anchoredTop({ top: 1155, client: 300, height: 1809 }, { client: 654, height: 1957 }),
    ).toBe(801);
  });
});

describe('followKeyboard', () => {
  const animate = vi.fn();
  let now = 1000;
  beforeEach(() => {
    motion = undefined;
    now = 1000;
    vi.spyOn(performance, 'now').mockImplementation(() => now);
    animate.mockReset().mockImplementation(() => ({ cancel: vi.fn(), onfinish: null }));
    HTMLElement.prototype.animate = animate as unknown as HTMLElement['animate'];
    window.matchMedia = vi.fn(() => ({ matches: false }) as MediaQueryList);
  });
  afterEach(() => {
    listener = undefined;
    document.body.innerHTML = '';
    vi.restoreAllMocks();
  });

  it('AC-001: with the tap the content rises on the keyboard curve by what the area will lose', () => {
    const client = { value: 654 };
    const { area, content } = chatArea(client);
    area.scrollTop = 1346;
    const stop = followKeyboard(area, () => false);
    motion = RISE;
    listener?.(EXPECTED);
    expect(animate).toHaveBeenCalledTimes(1);
    expect(animate.mock.instances[0]).toBe(content);
    const [keyframes] = animate.mock.calls[0] as [Keyframe[]];
    // Held at its place until the keyboard starts, then up by 354 px (654 → 300).
    expect(keyframes[0]?.transform).toBe('translateY(0px)');
    expect(keyframes[1]?.transform).toBe('translateY(0px)');
    expect(keyframes.at(-1)?.transform).toBe('translateY(-354px)');
    expect(area.scrollTop).toBe(1346);
    stop();
  });

  it('AC-002: arrived, the scroll takes over from the glide in the same task, nothing jumps', () => {
    const client = { value: 654 };
    const { area } = chatArea(client);
    area.scrollTop = 1000;
    followKeyboard(area, () => false);
    motion = RISE;
    listener?.(EXPECTED);
    const glide = animate.mock.results[0]?.value as { cancel: ReturnType<typeof vi.fn> };
    now = 1500;
    client.value = 300;
    listener?.(OPEN);
    expect(glide.cancel).toHaveBeenCalled();
    expect(area.scrollTop).toBe(1354);
    // The keyboard is up: no second movement.
    expect(animate).toHaveBeenCalledTimes(1);
  });

  it('AC-002: the first keyboard (no prediction): scrolled at the report, drawn where it was, it rises with the field', () => {
    const client = { value: 654 };
    const { area } = chatArea(client);
    area.scrollTop = 1346;
    followKeyboard(area, () => false);
    motion = { ...RISE, start: 1020 };
    client.value = 300;
    listener?.(OPEN);
    expect(area.scrollTop).toBe(1700);
    const [keyframes] = animate.mock.calls[0] as [Keyframe[]];
    expect(keyframes[0]?.transform).toBe('translateY(354px)');
    expect(keyframes.at(-1)?.transform).toBe('translateY(0px)');
  });

  it('spec 0185, AC-005: scrolled at the report, the content is drawn where it stood also before the glide runs, and home after it', () => {
    const client = { value: 654 };
    const { area, content } = chatArea(client);
    area.scrollTop = 1346;
    followKeyboard(area, () => false);
    motion = { ...RISE, start: 1020 };
    client.value = 300;
    listener?.(OPEN);
    // WebKit drew the new scroll one frame before the glide: the chat jumped 260 pt and back (S10-04).
    expect(content.style.transform).toBe('translateY(354px)');
    const glide = animate.mock.results[0]?.value as { onfinish: (() => void) | null };
    glide.onfinish?.();
    expect(content.style.transform).toBe('');
  });

  it('spec 0185, AC-005: going, the content is drawn where it stood before the glide runs', () => {
    const client = { value: 300 };
    const { area, content } = chatArea(client);
    area.scrollTop = 1700;
    followKeyboard(area, () => false);
    listener?.(OPEN);
    motion = SINK;
    client.value = 654;
    listener?.(LEAVING);
    expect(content.style.transform).toBe('translateY(-354px)');
    // The keyboard back before it ended: the glide stops, nothing stays drawn off its place.
    motion = RISE;
    listener?.(EXPECTED);
    expect(content.style.transform).toBe('');
  });

  it('spec 0185, AC-004: the content of another glide (a field revealed in the chat) keeps its transform', () => {
    const client = { value: 654 };
    const { area, content } = chatArea(client);
    followKeyboard(area, () => true);
    content.style.transform = 'translateY(40px)';
    motion = RISE;
    listener?.(EXPECTED);
    expect(content.style.transform).toBe('translateY(40px)');
  });

  it('spec 0185, AC-003 (S10-03): the chat moved while it glides (a question pinned after "Senden") counts from there when the keyboard comes', () => {
    const client = { value: 300 };
    const total = { value: 700 };
    const { area, content } = chatArea(client, total);
    area.scrollTop = 400;
    followKeyboard(area, () => false);
    listener?.(OPEN);
    motion = SINK;
    client.value = 654;
    listener?.(LEAVING);
    // Still gliding, the answer comes and its question goes to the top.
    total.value = 2000;
    area.scrollTop = 261;
    area.dispatchEvent(new Event('scroll'));
    motion = RISE;
    listener?.(EXPECTED);
    const [keyframes] = animate.mock.calls.at(-1) as [Keyframe[]];
    // From 261 it keeps what stood above the field: up by 354 px, not to the chat's end.
    expect(keyframes.at(-1)?.transform).toBe('translateY(-354px)');
    expect(content).toBe(animate.mock.instances.at(-1));
  });

  it('spec 0185, AC-003: the skip is told whether the keyboard comes, so a pinned question can let go', () => {
    const client = { value: 654 };
    const { area } = chatArea(client);
    const skip = vi.fn((_coming: boolean) => false);
    followKeyboard(area, skip);
    motion = RISE;
    listener?.(EXPECTED);
    client.value = 300;
    listener?.(OPEN);
    motion = SINK;
    listener?.(LEAVING);
    expect(skip.mock.calls.map(([coming]) => coming)).toEqual([true, false, false]);
  });

  it('AC-003: going, the chat scrolls back at once and sinks with the field from where it stood', () => {
    const client = { value: 300 };
    const { area } = chatArea(client);
    area.scrollTop = 1700;
    followKeyboard(area, () => false);
    listener?.(OPEN);
    motion = SINK;
    client.value = 654;
    listener?.(LEAVING);
    expect(area.scrollTop).toBe(1346);
    const [keyframes] = animate.mock.calls[0] as [Keyframe[]];
    expect(keyframes[0]?.transform).toBe('translateY(-354px)');
    expect(keyframes.at(-1)?.transform).toBe('translateY(0px)');
  });

  it('AC-004: a pinned question or a field inside the chat keeps the chat where it is', () => {
    const client = { value: 654 };
    const { area } = chatArea(client);
    area.scrollTop = 1000;
    let pinned = true;
    followKeyboard(area, () => pinned);
    motion = RISE;
    listener?.(EXPECTED);
    client.value = 300;
    listener?.(OPEN);
    expect(animate).not.toHaveBeenCalled();
    expect(area.scrollTop).toBe(1000);
    pinned = false;
    const field = document.createElement('input');
    area.firstElementChild?.append(field);
    field.focus();
    motion = SINK;
    client.value = 654;
    listener?.(LEAVING);
    expect(animate).not.toHaveBeenCalled();
    expect(area.scrollTop).toBe(1000);
  });

  it('AC-005: with reduced motion the chat keeps its bottom without a glide', () => {
    window.matchMedia = vi.fn(() => ({ matches: true }) as MediaQueryList);
    const client = { value: 654 };
    const { area } = chatArea(client);
    area.scrollTop = 1000;
    followKeyboard(area, () => false);
    motion = RISE;
    listener?.(EXPECTED);
    client.value = 300;
    listener?.(OPEN);
    expect(animate).not.toHaveBeenCalled();
    expect(area.scrollTop).toBe(1354);
  });

  it('the keyboard not coming after all leaves the chat where it was', () => {
    const client = { value: 654 };
    const { area } = chatArea(client);
    area.scrollTop = 1000;
    followKeyboard(area, () => false);
    motion = RISE;
    listener?.(EXPECTED);
    const glide = animate.mock.results[0]?.value as { cancel: ReturnType<typeof vi.fn> };
    listener?.(CLOSED);
    expect(glide.cancel).toHaveBeenCalled();
    expect(area.scrollTop).toBe(1000);
  });
});
