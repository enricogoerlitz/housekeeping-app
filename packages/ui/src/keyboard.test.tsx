// Spec 0044 "Tastatur und Fenster auf dem iPhone": the field with the cursor stays in view, and on
// iPhone Safari does not move the page when the cursor goes from one field to the next.
import { act, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { glides } from '../test/mocks/glide';
import {
  afterKeyboardGone,
  keyboardAwayFirst,
  expectKeyboard,
  fieldBox,
  keyboardMotion,
  measureWithKeyboard,
  onKeyboardRetimed,
  startsWithKeyboard,
  useKeyboard,
} from './keyboard';
import { KEYBOARD_RISE, motionShift } from './keyboard-motion';

/** The keyboard going and the field gliding along (simulator, 10.12.). */
const KEYBOARD_GOING_MS = 200;

const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 26_1 like Mac OS X) AppleWebKit/605.1.15';
const userAgent = Object.getOwnPropertyDescriptor(window.navigator, 'userAgent');
const asIPhone = () =>
  Object.defineProperty(window.navigator, 'userAgent', { configurable: true, value: IPHONE });

const viewport = window.visualViewport as unknown as EventTarget & {
  visible?: number;
  offsetTop: number;
};

function setWindow(width: number, height: number) {
  const root = document.documentElement;
  Object.defineProperty(root, 'clientWidth', { configurable: true, value: width });
  Object.defineProperty(root, 'clientHeight', { configurable: true, value: height });
}

/** The keyboard as iOS reports it: one resize at the start of its movement. */
function keyboardTo(visible: number | undefined) {
  viewport.visible = visible;
  act(() => {
    viewport.dispatchEvent(new Event('resize'));
  });
}

function frames() {
  act(() => vi.advanceTimersByTime(100));
}

function Listener() {
  useKeyboard();
  return null;
}

/** A scroll area from `top` to the window bottom with a field at `fieldTop` (unscrolled). */
function scrollArea(top: number, fieldTop: number, parent: HTMLElement = document.body) {
  const area = document.createElement('div');
  area.style.overflowY = 'auto';
  Object.defineProperty(area, 'clientHeight', { configurable: true, value: 844 - top });
  Object.defineProperty(area, 'scrollHeight', { configurable: true, value: 3000 });
  area.getBoundingClientRect = () => ({ top, bottom: 844 }) as DOMRect;
  const field = document.createElement('input');
  field.getBoundingClientRect = () => {
    const at = fieldTop - area.scrollTop;
    return { top: at, bottom: at + 44 } as DOMRect;
  };
  area.append(field);
  parent.append(area);
  return { area, field };
}

beforeEach(() => {
  vi.useFakeTimers({
    toFake: [
      'setTimeout',
      'clearTimeout',
      'setInterval',
      'clearInterval',
      'requestAnimationFrame',
      'cancelAnimationFrame',
    ],
  });
  setWindow(390, 844);
  window.localStorage.clear();
  vi.spyOn(window, 'scrollTo').mockImplementation(() => undefined);
});
afterEach(() => {
  keyboardTo(undefined);
  act(() => vi.runOnlyPendingTimers());
  vi.useRealTimers();
  vi.restoreAllMocks();
  document.body.replaceChildren();
  if (userAgent) Object.defineProperty(window.navigator, 'userAgent', userAgent);
  else Reflect.deleteProperty(window.navigator, 'userAgent');
});

describe('the field with the cursor in view (spec 0044, REQ-004)', () => {
  it('AC-016: tapped below the coming keyboard, the field comes into the upper third', () => {
    render(<Listener />);
    const { area, field } = scrollArea(100, 700);
    act(() => field.focus());
    // iOS scrolls the page to the field as the keyboard comes.
    Object.defineProperty(window, 'scrollY', { configurable: true, value: 150 });
    keyboardTo(464);
    Object.defineProperty(window, 'scrollY', { configurable: true, value: 0 });
    frames();
    // 100 + 16 + (332 − 44) / 3 = 212.
    expect(area.scrollTop).toBe(700 - 212);
    expect(window.scrollTo).toHaveBeenCalledWith(0, 0);
  });

  it('AC-017: the cursor moving to a field under the open keyboard brings that one up', () => {
    render(<Listener />);
    const { area } = scrollArea(100, 200);
    const next = document.createElement('input');
    next.getBoundingClientRect = () =>
      ({ top: 900 - area.scrollTop, bottom: 944 - area.scrollTop }) as DOMRect;
    area.append(next);
    act(() => (area.firstElementChild as HTMLInputElement).focus());
    keyboardTo(464);
    frames();
    // The next field is too far below to show along with this one: nothing moves.
    expect(area.scrollTop).toBe(0);
    act(() => next.focus());
    frames();
    expect(area.scrollTop).toBe(900 - 212);
  });

  it('AC-018: a field in a window scrolls the window content, not the page behind', () => {
    render(<Listener />);
    const page = scrollArea(100, 300);
    const sheet = scrollArea(300, 470, page.area);
    sheet.area.getBoundingClientRect = () => ({ top: 300, bottom: 450 }) as DOMRect;
    keyboardTo(464);
    frames();
    act(() => sheet.field.focus());
    frames();
    expect(sheet.area.scrollTop).toBe(Math.round(470 - (316 + 74 / 3)));
    expect(page.area.scrollTop).toBe(0);
  });

  it('AC-010: Safari scrolling the window by itself (with the visual viewport still) is undone at once (iPhone click-through)', () => {
    render(<Listener />);
    keyboardTo(384);
    vi.mocked(window.scrollTo).mockClear();
    Object.defineProperty(window, 'scrollY', { configurable: true, value: 331 });
    act(() => {
      window.dispatchEvent(new Event('scroll'));
    });
    expect(window.scrollTo).toHaveBeenCalledWith(0, 0);
    Object.defineProperty(window, 'scrollY', { configurable: true, value: 0 });
  });

  it('AC-019: without a keyboard (desktop) the app scrolls nothing itself', () => {
    render(<Listener />);
    const { area, field } = scrollArea(100, 700);
    act(() => field.focus());
    frames();
    expect(area.scrollTop).toBe(0);
  });
});

describe('the cursor moving between fields on iPhone (spec 0044, REQ-005)', () => {
  function twoFields() {
    const first = document.createElement('input');
    const second = document.createElement('input');
    document.body.append(first, second);
    act(() => first.focus());
    return { first, second };
  }

  it('AC-020: the next field takes the focus without Safari scrolling to it', () => {
    asIPhone();
    render(<Listener />);
    const { second } = twoFields();
    const focus = vi.spyOn(second, 'focus');
    act(() => second.focus());
    expect(focus).toHaveBeenCalledWith({ preventScroll: true });
    expect(document.activeElement).toBe(second);
  });

  it('AC-017: on iPhone the next field is in place before it takes the focus, so iOS offers its neighbours to ˄ ˅ (iPhone click-through)', () => {
    asIPhone();
    render(<Listener />);
    const { area, field } = scrollArea(100, 200);
    const next = document.createElement('textarea');
    next.getBoundingClientRect = () =>
      ({ top: 900 - area.scrollTop, bottom: 944 - area.scrollTop }) as DOMRect;
    area.append(next);
    act(() => field.focus());
    keyboardTo(464);
    frames();
    // iOS decides which neighbours ˄ ˅ reach when the field takes the focus: only visible ones.
    let atFocus: number | undefined;
    next.addEventListener('focus', () => (atFocus ??= area.scrollTop));
    act(() => next.focus());
    expect(atFocus).toBe(900 - 212);
  });

  it('spec 0091, AC-003, AC-021, AC-024 (N-12, N-13): a tapped field on iPhone is put above the coming keyboard at once, before iOS decides about ˄ ˅, the page keeps its height', () => {
    asIPhone();
    render(<Listener />);
    const { area, field } = scrollArea(100, 700);
    act(() => field.focus());
    // 45 % of 844 expected: 100 + 16 + (332 − 44) / 3 = 212, in place within the focus, where iOS
    // then decides about the neighbours.
    expect(area.scrollTop).toBe(700 - 212);
    expect(document.documentElement.style.getPropertyValue('--app-height')).toBe('');
    keyboardTo(464);
    frames();
    expect(document.documentElement.style.getPropertyValue('--app-height')).toBe('464px');
    expect(area.scrollTop).toBe(700 - 212);
  });

  it('spec 0117, AC-008 (V-36): a tapped field at the end of the page is put above the coming keyboard at once, with room below until the page is short enough', () => {
    asIPhone();
    render(<Listener />);
    const { area, field } = scrollArea(100, 700);
    // Scrolled to its end (1544 − 744 = 800), the field at 1500 stands at 700.
    Object.defineProperty(area, 'scrollHeight', { configurable: true, value: 1544 });
    area.scrollTop = 800;
    const content = document.createElement('div');
    area.prepend(content);
    field.getBoundingClientRect = () => {
      const at = 1500 - area.scrollTop;
      return { top: at, bottom: at + 44 } as DOMRect;
    };
    act(() => field.focus());
    // The upper third (212) lies beyond the end even then; the page, as high as the visible area
    // once the keyboard is reported (464 − 100), scrolls to 1544 − 364 = 1180, the field at 320.
    expect(area.scrollTop).toBe(1180);
    expect(content.style.marginBottom).toBe('380px');
    keyboardTo(464);
    frames();
    expect(area.scrollTop).toBe(1180);
  });

  it('spec 0227, AC-018: the tab bar’s room at the end of the page goes with the keyboard, so a field there rises only as far as the page can then scroll', () => {
    asIPhone();
    render(<Listener />);
    const { area, field } = scrollArea(100, 700);
    // The page of the test above with 80 pt for the floating bar at its end.
    Object.defineProperty(area, 'scrollHeight', { configurable: true, value: 1624 });
    area.scrollTop = 800;
    const content = document.createElement('div');
    area.prepend(content);
    const room = document.createElement('div');
    room.dataset.barRoom = 'end';
    Object.defineProperty(room, 'offsetHeight', { value: 80 });
    area.append(room);
    field.getBoundingClientRect = () => {
      const at = 1500 - area.scrollTop;
      return { top: at, bottom: at + 44 } as DOMRect;
    };
    act(() => field.focus());
    expect(area.scrollTop).toBe(1180);
  });

  it('spec 0168, AC-016 (TF-19): the page rising with the tap starts at the second frame, after the render for the coming keyboard, so its first step is not drawn at once', () => {
    asIPhone();
    render(<Listener />);
    const { area, field } = scrollArea(100, 700);
    const content = document.createElement('div');
    area.prepend(content);
    glides.length = 0;
    act(() => field.focus());
    expect(area.scrollTop).toBe(700 - 212);
    // Drawn where it was, held until the glide (by frames, spec 0167 REQ-007) starts.
    // `glide` takes its first step at the frame after it starts: here the second.
    expect(content.style.transform).toBe('translateY(488px)');
    expect(glides).toEqual([]);
    act(() => vi.advanceTimersByTime(16));
    expect(glides).toEqual([{ duration: 300, distance: 488 }]);
  });

  it('spec 0117, AC-010 (R-10): as a tapped field takes the focus, the fields out of view once the keyboard is up take no hits, so iOS leaves ˄ ˅ off for them; a frame later they do again', () => {
    asIPhone();
    render(<Listener />);
    const { area, field } = scrollArea(100, 700);
    // As the browser draws it: with the shift of content still gliding into place.
    const drawnShift = () =>
      Number(
        /translateY\((-?[\d.]+)px\)/.exec(
          area.firstElementChild?.getAttribute('style') ?? '',
        )?.[1] ?? 0,
      );
    const at = (top: number) => {
      const neighbour = document.createElement('input');
      neighbour.getBoundingClientRect = () => {
        const y = top - area.scrollTop + drawnShift();
        return { top: y, bottom: y + 44 } as DOMRect;
      };
      area.append(neighbour);
      return neighbour;
    };
    const above = at(150);
    const near = at(800);
    const covered = at(1200);
    act(() => field.focus());
    // The field goes to 212; above it 150 − 488 lies under the header, 1200 − 488 under the keyboard
    // (expected from 464 on), 800 − 488 stays in view.
    expect([above, near, covered].map((neighbour) => neighbour.style.pointerEvents)).toEqual([
      'none',
      '',
      'none',
    ]);
    frames();
    expect([above, near, covered].map((neighbour) => neighbour.style.pointerEvents)).toEqual([
      '',
      '',
      '',
    ]);
  });

  it('AC-021: elsewhere a tapped field changes nothing before the keyboard is there', () => {
    render(<Listener />);
    const field = document.createElement('input');
    document.body.append(field);
    act(() => field.focus());
    expect(document.documentElement.style.getPropertyValue('--app-height')).toBe('');
  });

  it('AC-021: elsewhere the browser keeps its own focus handling', () => {
    render(<Listener />);
    const { second } = twoFields();
    const focus = vi.spyOn(second, 'focus');
    act(() => second.focus());
    expect(focus).toHaveBeenCalledTimes(1);
    expect(focus).not.toHaveBeenCalledWith({ preventScroll: true });
  });

  it('AC-021: moving to a button is left alone', () => {
    asIPhone();
    render(<Listener />);
    const { first } = twoFields();
    const button = document.createElement('button');
    document.body.append(button);
    const focus = vi.spyOn(button, 'focus');
    act(() => button.focus());
    expect(focus).toHaveBeenCalledTimes(1);
    expect(first).not.toBe(document.activeElement);
  });
});

describe('the keyboard leaving on iPhone (iPhone click-through 27.11., B-03)', () => {
  const appHeight = () => document.documentElement.style.getPropertyValue('--app-height');
  /** Cursor in a field, keyboard open, then a tap on a button takes the cursor away. */
  function typingThenButton() {
    const field = document.createElement('input');
    const button = document.createElement('button');
    document.body.append(field, button);
    act(() => field.focus());
    keyboardTo(464);
    act(() => vi.advanceTimersByTime(200));
    expect(appHeight()).toBe('464px');
    act(() => button.focus());
    return { field, button };
  }

  it('AC-010: the cursor leaving the last field takes the keyboard as gone at once, before Safari reports it', () => {
    asIPhone();
    render(<Listener />);
    typingThenButton();
    act(() => vi.advanceTimersByTime(0));
    expect(appHeight()).toBe('');
    // Safari reports the keyboard as long as it moves away (a scroll of the visual viewport).
    act(() => {
      viewport.dispatchEvent(new Event('scroll'));
    });
    expect(appHeight()).toBe('');
  });

  it('spec 0175, AC-011: a click giving a field the cursor again keeps the keyboard', () => {
    asIPhone();
    render(<Listener />);
    const { field, button } = typingThenButton();
    button.addEventListener('click', () => field.focus());
    act(() => button.click());
    act(() => vi.advanceTimersByTime(0));
    expect(appHeight()).toBe('464px');
  });

  it('AC-010: a field taking the cursor again within the tap ("Titel fehlt") keeps the keyboard', () => {
    asIPhone();
    render(<Listener />);
    const { field } = typingThenButton();
    act(() => field.focus());
    act(() => vi.advanceTimersByTime(0));
    expect(appHeight()).toBe('464px');
  });

  it('AC-010: a field taking the cursor while the keyboard leaves takes it as it is', () => {
    asIPhone();
    render(<Listener />);
    const { field } = typingThenButton();
    act(() => vi.advanceTimersByTime(0));
    act(() => field.focus());
    expect(appHeight()).toBe('464px');
  });

  it('AC-010: still reported after a second, the keyboard counts again', () => {
    asIPhone();
    render(<Listener />);
    typingThenButton();
    act(() => vi.advanceTimersByTime(0));
    expect(appHeight()).toBe('');
    act(() => vi.advanceTimersByTime(1000));
    expect(appHeight()).toBe('464px');
  });

  it('AC-008: Safari moving the visible area for a moment (scrolling to a tapped field) does not move a window (Durchklick 27.11.)', () => {
    function Inset() {
      return <span data-testid="inset">{useKeyboard().inset}</span>;
    }
    const view = render(<Inset />);
    const inset = () => Number(view.getByTestId('inset').textContent);
    keyboardTo(464);
    expect(inset()).toBe(380);
    viewport.offsetTop = 48;
    act(() => {
      viewport.dispatchEvent(new Event('scroll'));
    });
    act(() => vi.advanceTimersByTime(160));
    expect(inset()).toBe(380);
    viewport.offsetTop = 0;
    act(() => {
      viewport.dispatchEvent(new Event('scroll'));
    });
    act(() => vi.advanceTimersByTime(1000));
    expect(inset()).toBe(380);
  });

  it('AC-008: left moved, the window follows the visible area after all', () => {
    function Inset() {
      return <span data-testid="inset">{useKeyboard().inset}</span>;
    }
    const view = render(<Inset />);
    const inset = () => Number(view.getByTestId('inset').textContent);
    keyboardTo(464);
    viewport.offsetTop = 48;
    act(() => {
      viewport.dispatchEvent(new Event('scroll'));
    });
    act(() => vi.advanceTimersByTime(1000));
    expect(inset()).toBe(332);
    viewport.offsetTop = 0;
  });

  it('AC-021: elsewhere the keyboard counts until the viewport says it has gone', () => {
    render(<Listener />);
    typingThenButton();
    act(() => vi.advanceTimersByTime(0));
    expect(appHeight()).toBe('464px');
  });
});

describe('spec 0091: the keyboard coming and going on iPhone', () => {
  const appHeight = () => document.documentElement.style.getPropertyValue('--app-height');

  it('AC-001: a field taking the focus stands far above the screen for Safari for one frame, so Safari does not push the page to it', () => {
    asIPhone();
    render(<Listener />);
    const field = document.createElement('input');
    field.style.transform = 'scale(1)';
    document.body.append(field);
    act(() => field.focus());
    expect(field.style.transform).toBe('translateY(-2000px)');
    act(() => vi.advanceTimersByTime(20));
    expect(field.style.transform).toBe('scale(1)');
  });

  it('spec 0175, AC-015 (E6-06): measured in that frame, the field is where it stands, not where Safari sees it', () => {
    asIPhone();
    render(<Listener />);
    const field = document.createElement('input');
    field.getBoundingClientRect = () => {
      const top = field.style.transform.includes('-2000px') ? 326 - 2000 : 326;
      return { top, bottom: top + 44, height: 44 } as DOMRect;
    };
    document.body.append(field);
    act(() => field.focus());
    expect(field.style.transform).toBe('translateY(-2000px)');
    expect(fieldBox(field)).toMatchObject({ top: 326, bottom: 370 });
    expect(field.style.transform).toBe('translateY(-2000px)');
  });

  it('AC-002: elsewhere the field stays where it is', () => {
    render(<Listener />);
    const field = document.createElement('input');
    document.body.append(field);
    act(() => field.focus());
    expect(field.style.transform).toBe('');
  });

  it('AC-004: a keyboard only expected (a tap opening a window) leaves the page its height', () => {
    asIPhone();
    render(<Listener />);
    act(() => expectKeyboard(1500));
    expect(appHeight()).toBe('');
    keyboardTo(464);
    expect(appHeight()).toBe('464px');
  });

  it('AC-007: a field in a window still at the bottom is revealed for its place on the keyboard as the keyboard is reported, not after the glide', () => {
    asIPhone();
    render(<Listener />);
    const panel = document.createElement('div');
    panel.dataset.sheetPart = 'panel';
    panel.dataset.keyboardTopGap = '12';
    panel.getBoundingClientRect = () => ({ top: 400, bottom: 844 }) as DOMRect;
    document.body.append(panel);
    const { area, field } = scrollArea(400, 820, panel);
    act(() => field.focus());
    keyboardTo(464);
    // On the keyboard the window stands from 20 to 464: 20 + 16 + (412 − 44) / 3 ≈ 158.7.
    expect(area.scrollTop).toBe(Math.round(820 - 380 - (36 + 368 / 3)));
  });

  it('AC-010: a header lying over the top of the scroll area counts as covered; the label stays in view', () => {
    asIPhone();
    render(<Listener />);
    const { area, field } = scrollArea(0, 600);
    const group = document.createElement('div');
    group.dataset.fieldGroup = 'true';
    group.getBoundingClientRect = () => {
      const at = 570 - area.scrollTop;
      return { top: at, bottom: at + 74 } as DOMRect;
    };
    area.append(group);
    group.append(field);
    const header = document.createElement('div');
    document.body.append(header);
    document.elementFromPoint = (_x: number, y: number) => (y < 90 ? header : area);
    act(() => field.focus());
    keyboardTo(464);
    frames();
    // Label and field (570–644) in the upper third below the header: 90 + 16 + (342 − 74) / 3.
    expect(area.scrollTop).toBe(Math.round(570 - (106 + 268 / 3)));
    Reflect.deleteProperty(document, 'elementFromPoint');
  });

  it('spec 0117, AC-009 (R-25): a field at the end of a tall window waiting for the keyboard is put in place at once, with room until the window is short', () => {
    asIPhone();
    render(<Listener />);
    const panel = document.createElement('div');
    panel.dataset.sheetPart = 'panel';
    panel.dataset.keyboardTopGap = '12';
    // 744 high: taller than the 452 above the expected keyboard, it waits for it (spec 0091, N-16).
    panel.getBoundingClientRect = () => ({ top: 100, bottom: 844 }) as DOMRect;
    document.body.append(panel);
    const { area, field } = scrollArea(160, 0, panel);
    Object.defineProperty(area, 'scrollHeight', { configurable: true, value: 2000 });
    area.scrollTop = 1316;
    const content = document.createElement('div');
    area.prepend(content);
    field.getBoundingClientRect = () => {
      const at = 1900 - area.scrollTop;
      return { top: at, bottom: at + 44 } as DOMRect;
    };
    const smooth = vi.fn();
    Object.defineProperty(HTMLElement.prototype, 'scrollTo', { configurable: true, value: smooth });
    act(() => field.focus());
    // Not a smooth scroll, which iOS holds while it brings the keyboard up and then runs in
    // steps: in place at once, as far as the window, 452 high on the keyboard, can scroll.
    expect(smooth).not.toHaveBeenCalled();
    expect(area.scrollTop).toBe(2000 - (684 - 292));
    expect(content.style.marginBottom).toBe('292px');
    // The window glides onto the keyboard after its report: the room stays until it is short.
    act(() => vi.advanceTimersByTime(800));
    expect(content.style.marginBottom).toBe('292px');
    Reflect.deleteProperty(HTMLElement.prototype, 'scrollTo');
  });

  it('AC-005: a field tapped in a window lets the window ride up with the keyboard from the tap on, the page keeps its height', () => {
    asIPhone();
    function Expected() {
      return <span data-testid="expected">{String(useKeyboard().expected === true)}</span>;
    }
    const view = render(<Expected />);
    const panel = document.createElement('div');
    panel.dataset.sheetPart = 'panel';
    panel.dataset.keyboardTopGap = '12';
    panel.getBoundingClientRect = () => ({ top: 400, bottom: 844 }) as DOMRect;
    document.body.append(panel);
    const { field } = scrollArea(400, 500, panel);
    act(() => field.focus());
    expect(view.getByTestId('expected').textContent).toBe('true');
    expect(appHeight()).toBe('');
  });

  it('AC-011: the next field does not pull the field under the header', () => {
    asIPhone();
    render(<Listener />);
    const { area, field } = scrollArea(0, 300);
    const next = document.createElement('input');
    next.getBoundingClientRect = () =>
      ({ top: 620 - area.scrollTop, bottom: 664 - area.scrollTop }) as DOMRect;
    area.append(next);
    const header = document.createElement('div');
    document.body.append(header);
    document.elementFromPoint = (_x: number, y: number) => (y < 90 ? header : area);
    act(() => field.focus());
    keyboardTo(464);
    frames();
    // Without the header the field went up to 84, under it, for the next one to peek in.
    expect(area.scrollTop).toBe(0);
    Reflect.deleteProperty(document, 'elementFromPoint');
  });

  it('AC-014: the cursor leaving the last field gives the page its height at once and tells the app a frame later, so the page is drawn first', () => {
    asIPhone();
    function Open() {
      return <span data-testid="open">{String(useKeyboard().open)}</span>;
    }
    const view = render(<Open />);
    const field = document.createElement('input');
    const button = document.createElement('button');
    document.body.append(field, button);
    act(() => field.focus());
    keyboardTo(464);
    act(() => vi.advanceTimersByTime(200));
    act(() => button.focus());
    act(() => vi.advanceTimersByTime(0));
    expect(appHeight()).toBe('');
    expect(view.getByTestId('open').textContent).toBe('true');
    // Spec 0117, AC-014: once the keyboard has gone, see below.
    act(() => vi.advanceTimersByTime(KEYBOARD_GOING_MS));
    expect(view.getByTestId('open').textContent).toBe('false');
  });

  it('spec 0168, AC-002 (TS-01, TS-02): parts marked to give way to the keyboard go and come back with the page height, in the same task, before the app renders', () => {
    asIPhone();
    render(<Listener />);
    const bar = document.createElement('div');
    bar.setAttribute('data-keyboard-hides', '');
    const field = document.createElement('input');
    const button = document.createElement('button');
    document.body.append(bar, field, button);
    const shown = () => getComputedStyle(bar).display !== 'none';
    expect(shown()).toBe(true);
    act(() => field.focus());
    // Only expected (the tap): the page and the bar stay.
    expect(shown()).toBe(true);
    keyboardTo(464);
    expect(appHeight()).toBe('464px');
    expect(shown()).toBe(false);
    act(() => button.focus());
    act(() => vi.advanceTimersByTime(0));
    expect(appHeight()).toBe('');
    expect(shown()).toBe(true);
  });

  it('spec 0168, AC-006 (TS-06): a page scrolled to its end as the cursor leaves glides down with the keyboard instead of jumping', () => {
    asIPhone();
    render(<Listener />);
    // A page of 1,000 px, 600 high without the keyboard and 300 with it; the browser keeps its
    // scroll within what the height allows.
    const area = document.createElement('div');
    area.style.overflowY = 'auto';
    let scrolled = 0;
    Object.defineProperty(area, 'clientHeight', { get: () => (appHeight() ? 300 : 600) });
    Object.defineProperty(area, 'scrollHeight', { value: 1000 });
    Object.defineProperty(area, 'scrollTop', {
      get: () => Math.min(scrolled, 1000 - area.clientHeight),
      set: (value: number) => {
        scrolled = value;
      },
    });
    const content = document.createElement('div');
    const field = document.createElement('textarea');
    const button = document.createElement('button');
    content.append(field);
    area.append(content);
    document.body.append(area, button);
    act(() => field.focus());
    keyboardTo(464);
    act(() => vi.advanceTimersByTime(200));
    area.scrollTop = 700;
    glides.length = 0;
    act(() => button.focus());
    act(() => vi.advanceTimersByTime(0));
    // The page is as high as the window again and the browser scrolled it back by 300: drawn
    // where it stood, it glides down from there.
    expect(area.scrollTop).toBe(400);
    expect(content.style.transform).toBe('translateY(-300px)');
    act(() => vi.advanceTimersByTime(40));
    expect(glides).toContainEqual({ duration: 100, distance: 300 });
  });

  it('spec 0117, AC-014 (REQ-011): the app renders only once the keyboard has gone: rendering while it went held the frames, and the field stood still and then jumped', () => {
    asIPhone();
    function Open() {
      return <span data-testid="open">{String(useKeyboard().open)}</span>;
    }
    const view = render(<Open />);
    const field = document.createElement('input');
    const button = document.createElement('button');
    document.body.append(field, button);
    act(() => field.focus());
    keyboardTo(464);
    act(() => vi.advanceTimersByTime(200));
    act(() => button.focus());
    // Two frames and more: the keyboard still goes, the field glides along.
    act(() => vi.advanceTimersByTime(160));
    expect(view.getByTestId('open').textContent).toBe('true');
    act(() => vi.advanceTimersByTime(KEYBOARD_GOING_MS - 160));
    expect(view.getByTestId('open').textContent).toBe('false');
  });
});

describe('spec 0167: fields in windows moving with the keyboard', () => {
  it('AC-013: a field marked with its buttons below is revealed with them', () => {
    render(<Listener />);
    const { area, field } = scrollArea(100, 700);
    const group = document.createElement('div');
    group.dataset.fieldActions = 'true';
    area.append(group);
    group.append(field);
    // "Abbrechen" and "Speichern" below the field, 56 px further down.
    group.getBoundingClientRect = () => {
      const at = 700 - area.scrollTop;
      return { top: at, bottom: at + 100 } as DOMRect;
    };
    act(() => field.focus());
    keyboardTo(464);
    frames();
    // The field with its buttons (100 high) into the upper third: 116 + (332 − 100) / 3.
    expect(area.scrollTop).toBe(Math.round(700 - (116 + 232 / 3)));
  });

  it('AC-014: while a tapped field in a window is carried to its place, its cursor is hidden, and shows once it is there', () => {
    asIPhone();
    render(<Listener />);
    const panel = document.createElement('div');
    panel.dataset.sheetPart = 'panel';
    panel.dataset.keyboardTopGap = '12';
    panel.getBoundingClientRect = () => ({ top: 400, bottom: 844 }) as DOMRect;
    document.body.append(panel);
    const { field } = scrollArea(400, 500, panel);
    act(() => field.focus());
    expect(field.style.caretColor).toBe('transparent');
    keyboardTo(464);
    act(() => vi.advanceTimersByTime(1000));
    expect(field.style.caretColor).toBe('');
  });

  it('spec 0212, AC-005 (T14-05): a window field taking the keyboard of the tap (`openKeyboardNow`) hides its cursor until the window stands', () => {
    asIPhone();
    render(<Listener />);
    const panel = document.createElement('div');
    panel.dataset.sheetPart = 'panel';
    panel.dataset.keyboardTopGap = '12';
    panel.getBoundingClientRect = () => ({ top: 400, bottom: 844 }) as DOMRect;
    document.body.append(panel);
    const { field } = scrollArea(400, 500, panel);
    // The tap asked for the keyboard (the hidden field took it); the window's field takes it over.
    act(() => expectKeyboard(1500));
    act(() => field.focus());
    // iOS drew it where the layout puts the field, above the window still riding up (Safari 2/3).
    expect(field.style.caretColor).toBe('transparent');
    keyboardTo(464);
    act(() => vi.advanceTimersByTime(1000));
    expect(field.style.caretColor).toBe('');
  });

  it('spec 0212, AC-005: the cursor shown again is painted anew, where it was (iOS kept it invisible)', () => {
    asIPhone();
    render(<Listener />);
    const panel = document.createElement('div');
    panel.dataset.sheetPart = 'panel';
    panel.dataset.keyboardTopGap = '12';
    panel.getBoundingClientRect = () => ({ top: 400, bottom: 844 }) as DOMRect;
    document.body.append(panel);
    const { field } = scrollArea(400, 500, panel);
    field.value = 'Enrico & Nadja';
    act(() => expectKeyboard(1500));
    act(() => field.focus());
    field.setSelectionRange(14, 14);
    const moves = vi.spyOn(field, 'setSelectionRange');
    keyboardTo(464);
    act(() => vi.advanceTimersByTime(1000));
    expect(field.style.caretColor).toBe('');
    // iOS paints the cursor in its colour at the last selection change: one more, then back.
    expect(moves).toHaveBeenCalledTimes(2);
    expect([field.selectionStart, field.selectionEnd]).toEqual([14, 14]);
  });

  it('AC-012: the content of a tall window glides to the tapped field by frames, at most 80 pt each', () => {
    asIPhone();
    render(<Listener />);
    const panel = document.createElement('div');
    panel.dataset.sheetPart = 'panel';
    panel.dataset.keyboardTopGap = '12';
    panel.getBoundingClientRect = () => ({ top: 100, bottom: 844 }) as DOMRect;
    document.body.append(panel);
    const { area, field } = scrollArea(160, 0, panel);
    Object.defineProperty(area, 'scrollHeight', { configurable: true, value: 2000 });
    area.scrollTop = 1316;
    const content = document.createElement('div');
    area.prepend(content);
    field.getBoundingClientRect = () => {
      const at = 1900 - area.scrollTop;
      return { top: at, bottom: at + 44 } as DOMRect;
    };
    glides.length = 0;
    act(() => field.focus());
    act(() => vi.advanceTimersByTime(16));
    // Scrolled by 292 at once and drawn where it was: a glide by frames over that distance.
    expect(glides).toContainEqual({ duration: 300, distance: 292 });
  });
});

describe('spec 0173: a tap with the keyboard open lands', () => {
  const appHeight = () => document.documentElement.style.getPropertyValue('--app-height');
  const standalone = Object.getOwnPropertyDescriptor(window.navigator, 'standalone');
  const setStandalone = (value: boolean | undefined) =>
    Object.defineProperty(window.navigator, 'standalone', { configurable: true, value });
  afterEach(() => {
    if (standalone) Object.defineProperty(window.navigator, 'standalone', standalone);
    else Reflect.deleteProperty(window.navigator, 'standalone');
  });

  it('AC-001: in Safari on an iPhone the app ends 24 pt above the address bar over the keyboard', () => {
    asIPhone();
    setStandalone(false);
    function Visible() {
      const keyboard = useKeyboard();
      return <span data-testid="kb">{`${keyboard.visibleHeight}/${keyboard.inset}`}</span>;
    }
    const view = render(<Visible />);
    keyboardTo(384);
    act(() => vi.advanceTimersByTime(300));
    expect(appHeight()).toBe('360px');
    expect(view.getByTestId('kb').textContent).toBe(`360/${844 - 360}`);
  });

  it('AC-002: the app from the home screen has no address bar: nothing is kept free', () => {
    asIPhone();
    setStandalone(true);
    render(<Listener />);
    keyboardTo(384);
    act(() => vi.advanceTimersByTime(300));
    expect(appHeight()).toBe('384px');
  });

  it('AC-003: Safari on an iPad keeps nothing free', () => {
    asIPhone();
    setStandalone(false);
    setWindow(820, 1180);
    render(<Listener />);
    keyboardTo(700);
    act(() => vi.advanceTimersByTime(300));
    expect(appHeight()).toBe('700px');
  });

  /** A field with the cursor in a window, the keyboard open, and a control beside it. */
  function fieldAndControl(marked: boolean, controlInPanel = true) {
    const panel = document.createElement('div');
    panel.dataset.sheetPart = 'panel';
    const field = document.createElement('input');
    const control = document.createElement('div');
    control.tabIndex = 0;
    if (marked) control.dataset.keepsField = 'true';
    const label = document.createElement('span');
    control.append(label);
    panel.append(field);
    if (controlInPanel) panel.append(control);
    else document.body.append(control);
    document.body.append(panel);
    act(() => field.focus());
    keyboardTo(464);
    act(() => vi.advanceTimersByTime(300));
    return { field, control, label };
  }

  function press(target: Element, pointerType: string) {
    const down = new Event('pointerdown', { bubbles: true, cancelable: true });
    Object.assign(down, { pointerType });
    const mouse = new Event('mousedown', { bubbles: true, cancelable: true });
    act(() => {
      target.dispatchEvent(down);
      target.dispatchEvent(mouse);
    });
    return { down, mouse };
  }

  it('AC-004, AC-005: a finger on a value control leaves the cursor in the field of its window', () => {
    asIPhone();
    render(<Listener />);
    const { label } = fieldAndControl(true);
    const { down, mouse } = press(label, 'touch');
    expect(down.defaultPrevented).toBe(true);
    expect(mouse.defaultPrevented).toBe(true);
  });

  it('AC-004: iOS moving the click of a tap beside a chip onto it keeps the cursor too', () => {
    asIPhone();
    render(<Listener />);
    const { label } = fieldAndControl(true);
    const beside = document.createElement('div');
    document.body.append(beside);
    const down = new Event('pointerdown', { bubbles: true, cancelable: true });
    Object.assign(down, { pointerType: 'touch' });
    const mouse = new Event('mousedown', { bubbles: true, cancelable: true });
    act(() => {
      beside.dispatchEvent(down);
      label.dispatchEvent(mouse);
    });
    expect(mouse.defaultPrevented).toBe(true);
  });

  it('AC-008: a mouse, a control without a value, or a field in another window: the focus moves as before', () => {
    asIPhone();
    render(<Listener />);
    const marked = fieldAndControl(true);
    expect(press(marked.label, 'mouse').mouse.defaultPrevented).toBe(false);
    document.body.replaceChildren();
    const plain = fieldAndControl(false);
    expect(press(plain.label, 'touch').down.defaultPrevented).toBe(false);
    document.body.replaceChildren();
    const elsewhere = fieldAndControl(true, false);
    expect(press(elsewhere.label, 'touch').down.defaultPrevented).toBe(false);
  });

  it('AC-008: without a field with the cursor nothing is held', () => {
    asIPhone();
    render(<Listener />);
    const { field, label } = fieldAndControl(true);
    act(() => field.blur());
    expect(press(label, 'touch').down.defaultPrevented).toBe(false);
  });

  /** The finger lands on a button, and the field loses the cursor before the click. */
  function touchThenBlur() {
    const field = document.createElement('input');
    const button = document.createElement('button');
    document.body.append(field, button);
    act(() => field.focus());
    keyboardTo(464);
    act(() => vi.advanceTimersByTime(200));
    act(() => {
      button.dispatchEvent(new Event('touchstart', { bubbles: true }));
      button.dispatchEvent(new Event('touchend', { bubbles: true }));
    });
    act(() => field.blur());
    return { button };
  }

  it('AC-009: the cursor leaving during a tap keeps the page until the click has landed', () => {
    asIPhone();
    render(<Listener />);
    const { button } = touchThenBlur();
    act(() => vi.advanceTimersByTime(0));
    expect(appHeight()).toBe('464px');
    act(() => {
      button.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    act(() => vi.advanceTimersByTime(0));
    expect(appHeight()).toBe('');
  });

  it('AC-010: no click after the finger lifted: the keyboard goes after 300 ms', () => {
    asIPhone();
    render(<Listener />);
    touchThenBlur();
    act(() => vi.advanceTimersByTime(250));
    expect(appHeight()).toBe('464px');
    act(() => vi.advanceTimersByTime(60));
    expect(appHeight()).toBe('');
  });

  it('spec 0175, AC-003 (S6-03): a tap on no control (the empty chat) sends no click to wait for: the keyboard goes at once', () => {
    asIPhone();
    render(<Listener />);
    const field = document.createElement('input');
    const chat = document.createElement('div');
    document.body.append(field, chat);
    act(() => field.focus());
    keyboardTo(464);
    act(() => vi.advanceTimersByTime(200));
    act(() => {
      chat.dispatchEvent(new Event('touchstart', { bubbles: true }));
      chat.dispatchEvent(new Event('touchend', { bubbles: true }));
    });
    act(() => field.blur());
    act(() => vi.advanceTimersByTime(0));
    expect(appHeight()).toBe('');
  });

  /** A touch event at `y` with the finger still down (`touches`) or lifted (`changedTouches`). */
  function touch(type: string, y: number) {
    const point = [{ clientX: 100, clientY: y }];
    return Object.assign(new Event(type, { bubbles: true }), {
      touches: type === 'touchend' ? [] : point,
      changedTouches: point,
    });
  }

  it('spec 0177, AC-001 (F7-04, E7-03, S7-04): a finger dragging a list puts the keyboard away at once, with the finger still down', () => {
    asIPhone();
    render(<Listener />);
    const field = document.createElement('input');
    const row = document.createElement('button');
    document.body.append(field, row);
    act(() => field.focus());
    keyboardTo(464);
    act(() => vi.advanceTimersByTime(200));
    act(() => {
      row.dispatchEvent(touch('touchstart', 300));
      row.dispatchEvent(touch('touchmove', 330));
    });
    // The list sends the keyboard away while the finger drags (`useListDragDismiss`).
    act(() => field.blur());
    act(() => vi.advanceTimersByTime(0));
    expect(appHeight()).toBe('');
  });

  it('spec 0177, AC-001: a finger that moved only a little still waits for its click', () => {
    asIPhone();
    render(<Listener />);
    const field = document.createElement('input');
    const row = document.createElement('button');
    document.body.append(field, row);
    act(() => field.focus());
    keyboardTo(464);
    act(() => vi.advanceTimersByTime(200));
    act(() => {
      row.dispatchEvent(touch('touchstart', 300));
      row.dispatchEvent(touch('touchmove', 304));
      row.dispatchEvent(touch('touchend', 304));
    });
    act(() => field.blur());
    act(() => vi.advanceTimersByTime(0));
    expect(appHeight()).toBe('464px');
  });

  it('spec 0177, AC-002 (S7-03): a control gone from the page before the finger lifted leaves no tap open: ✓ later puts the keyboard away at once', () => {
    asIPhone();
    render(<Listener />);
    const field = document.createElement('input');
    const chip = document.createElement('button');
    document.body.append(field, chip);
    act(() => field.focus());
    keyboardTo(464);
    act(() => vi.advanceTimersByTime(200));
    act(() => {
      chip.dispatchEvent(touch('touchstart', 300));
      // Rendered anew under the finger: the lift reaches only the old node.
      chip.remove();
      chip.dispatchEvent(touch('touchend', 300));
    });
    act(() => vi.advanceTimersByTime(400));
    // ✓ of the keyboard: no touch reaches the page.
    act(() => field.blur());
    act(() => vi.advanceTimersByTime(0));
    expect(appHeight()).toBe('');
  });
});

describe('spec 0184: room below the content (C10-01)', () => {
  it('AC-010: room made twice before the first is taken away leaves none behind', () => {
    asIPhone();
    render(<Listener />);
    /** A page area whose content scrolls 56 at most: a field at 700 needs room below it. */
    function short() {
      const { area, field } = scrollArea(100, 700);
      Object.defineProperty(area, 'clientHeight', { configurable: true, value: 744 });
      Object.defineProperty(area, 'scrollHeight', { configurable: true, value: 800 });
      const content = document.createElement('div');
      area.prepend(content);
      return { field, content };
    }
    const one = short();
    const two = short();
    // Tapped while the keyboard only comes: room in the first area, then in the second.
    act(() => one.field.focus());
    expect(one.content.style.marginBottom).not.toBe('');
    act(() => two.field.focus());
    frames();
    expect(two.content.style.marginBottom).not.toBe('');
    act(() => vi.advanceTimersByTime(3000));
    expect(one.content.style.marginBottom).toBe('');
    expect(two.content.style.marginBottom).toBe('');
  });
});

describe('spec 0184: switching fields in a window with the keyboard open (F10-01)', () => {
  /** A window's scroll area from 100 down, scrolled by 200, with fields at these content tops. */
  function windowFields(tops: number[]) {
    asIPhone();
    render(<Listener />);
    const panel = document.createElement('div');
    panel.dataset.sheetPart = 'panel';
    panel.dataset.keyboardTopGap = '12';
    panel.getBoundingClientRect = () => ({ top: 12, bottom: 464 }) as DOMRect;
    document.body.append(panel);
    const area = document.createElement('div');
    area.style.overflowY = 'auto';
    Object.defineProperty(area, 'clientHeight', { configurable: true, value: 364 });
    Object.defineProperty(area, 'scrollHeight', { configurable: true, value: 3000 });
    area.getBoundingClientRect = () => ({ top: 100, bottom: 464 }) as DOMRect;
    const content = document.createElement('div');
    area.append(content);
    const fields = tops.map((top) => {
      const field = document.createElement('input');
      field.getBoundingClientRect = () => {
        const at = top - area.scrollTop;
        return { top: at, bottom: at + 44 } as DOMRect;
      };
      content.append(field);
      return field;
    });
    panel.append(area);
    area.scrollTop = 200;
    keyboardTo(464);
    act(() => fields[0]?.focus());
    act(() => vi.advanceTimersByTime(1000));
    area.scrollTop = 200;
    glides.length = 0;
    return { area, fields };
  }

  it('AC-006: a field that shows whole stays where it is, also when its neighbours do not show', () => {
    // On screen: the previous field half under the head (240 → 40), this one at 130, the next
    // one 50 pt below the keyboard's edge (670 → 470).
    const { area, fields } = windowFields([240, 330, 670]);
    act(() => fields[1]?.focus());
    act(() => vi.advanceTimersByTime(1000));
    expect(area.scrollTop).toBe(200);
  });

  it('AC-007: a field under the keyboard is in place before it takes the focus and glides there by frames', () => {
    const { area, fields } = windowFields([330, 900]);
    act(() => fields[1]?.focus());
    // 100 + 16 + (332 − 44) / 3 = 212 from the top: scrolled by 900 − 200 − 212.
    expect(area.scrollTop).toBe(900 - 212);
    expect(glides).toContainEqual(expect.objectContaining({ distance: 900 - 212 - 200 }));
    act(() => vi.advanceTimersByTime(1000));
    expect(area.scrollTop).toBe(900 - 212);
  });

  it('AC-008: a field that shows whole stays as the keyboard grows by its suggestions, also in the margin', () => {
    // On screen at 380–424, above the keyboard at 464.
    const { area } = windowFields([580]);
    // "Adresse" after "Name": the keyboard brings its suggestions, 27 pt taller.
    keyboardTo(437);
    act(() => vi.advanceTimersByTime(1000));
    expect(area.scrollTop).toBe(200);
  });

  it('AC-008: a field the grown keyboard covers still comes into view', () => {
    const { area } = windowFields([620]);
    keyboardTo(437);
    act(() => vi.advanceTimersByTime(1000));
    expect(area.scrollTop).toBeGreaterThan(200);
  });
});

describe('spec 0179: moving with the keyboard instead of waiting for WebKit', () => {
  const appHeight = () => document.documentElement.style.getPropertyValue('--app-height');
  let clock = 0;
  beforeEach(() => {
    clock = 1000;
    vi.spyOn(performance, 'now').mockImplementation(() => clock);
  });

  /** One keyboard as iOS brings it: tapped at `clock`, reported `delay` ms later. */
  function tapAndReport(field: HTMLInputElement, delay: number, visible = 464) {
    act(() => field.focus());
    clock += delay;
    keyboardTo(visible);
  }

  function closeKeyboard(field: HTMLInputElement) {
    const button = document.createElement('button');
    document.body.append(button);
    act(() => button.focus());
    act(() => vi.advanceTimersByTime(0));
    keyboardTo(undefined);
    act(() => vi.advanceTimersByTime(1000));
    button.remove();
    field.blur();
  }

  it('AC-003: the first keyboard comes as before: no prediction, taken at its report', () => {
    asIPhone();
    render(<Listener />);
    const field = document.createElement('input');
    document.body.append(field);
    act(() => field.focus());
    expect(keyboardMotion()).toBeUndefined();
    clock += 110;
    keyboardTo(464);
    expect(appHeight()).toBe('464px');
  });

  it('AC-003: the first keyboard after the page loaded is neither predicted nor learnt (it came 90–170 ms later)', () => {
    asIPhone();
    render(<Listener />);
    const field = document.createElement('input');
    document.body.append(field);
    tapAndReport(field, 184);
    closeKeyboard(field);
    clock = 5000;
    act(() => field.focus());
    expect(keyboardMotion()).toBeUndefined();
  });

  it('spec 0185, AC-002: the first keyboard after the page loaded is learnt apart from the others', () => {
    asIPhone();
    render(<Listener />);
    const field = document.createElement('input');
    document.body.append(field);
    tapAndReport(field, 184);
    closeKeyboard(field);
    tapAndReport(field, 110);
    const learnt = JSON.parse(
      window.localStorage.getItem('housekeeping.keyboard-timing.v1') ?? '{}',
    ) as Record<string, number[]>;
    expect(learnt).toEqual({ 'safari-tall-first': [184], 'safari-tall': [110] });
  });

  it('spec 0185, AC-001 (S10-04): the first keyboard after a load is predicted from the first keyboards before it', () => {
    asIPhone();
    const view = render(<Listener />);
    const field = document.createElement('input');
    document.body.append(field);
    tapAndReport(field, 270);
    closeKeyboard(field);
    tapAndReport(field, 110);
    closeKeyboard(field);
    // The app started anew (installed: each start; Safari: a reload).
    view.unmount();
    render(<Listener />);
    clock = 5000;
    act(() => field.focus());
    expect(keyboardMotion()).toMatchObject({ rising: true, start: 5000 + 270 + 20, duration: 350 });
    clock = 5270;
    keyboardTo(464);
    // Predicted: the page waits for the keyboard to arrive, as for any predicted one.
    expect(appHeight()).toBe('');
  });

  it('AC-004: with the height and the delay of the last keyboards, a tap predicts when it rises and how high', () => {
    asIPhone();
    function Inset() {
      const keyboard = useKeyboard();
      return <span data-testid="kb">{`${keyboard.inset}/${String(keyboard.expected)}`}</span>;
    }
    const view = render(<Inset />);
    const field = document.createElement('input');
    document.body.append(field);
    tapAndReport(field, 184);
    closeKeyboard(field);
    tapAndReport(field, 110);
    closeKeyboard(field);
    clock = 5000;
    act(() => field.focus());
    // The keyboard starts about 20 ms after its report.
    expect(keyboardMotion()).toMatchObject({ rising: true, start: 5000 + 110 + 20, duration: 350 });
    expect(view.getByTestId('kb').textContent).toBe('380/true');
  });

  it('AC-005: reported while the predicted rise still runs, the page keeps its height until the keyboard has arrived, then takes it', () => {
    asIPhone();
    render(<Listener />);
    const field = document.createElement('input');
    document.body.append(field);
    tapAndReport(field, 184);
    closeKeyboard(field);
    tapAndReport(field, 110);
    closeKeyboard(field);
    clock = 5000;
    act(() => field.focus());
    clock = 5110;
    keyboardTo(464);
    // WebKit drew the page cut at the keyboard's top before the keyboard was there (S8-08, F8-02),
    // and a node gliding up from below the cut stood clipped for 6 frames (lab 22.12.).
    expect(appHeight()).toBe('');
    act(() => vi.advanceTimersByTime(369));
    expect(appHeight()).toBe('');
    act(() => vi.advanceTimersByTime(1));
    expect(appHeight()).toBe('464px');
  });

  it('AC-012: reported lower than remembered (a field without suggestions), the windows take its height at once, the page still waits', () => {
    asIPhone();
    function Inset() {
      const keyboard = useKeyboard();
      return <span data-testid="kb">{`${keyboard.inset}/${String(keyboard.expected)}`}</span>;
    }
    const view = render(<Inset />);
    const field = document.createElement('input');
    document.body.append(field);
    tapAndReport(field, 184);
    closeKeyboard(field);
    tapAndReport(field, 110);
    closeKeyboard(field);
    clock = 5000;
    act(() => field.focus());
    expect(view.getByTestId('kb').textContent).toBe('380/true');
    clock = 5110;
    // A window rode up 27 pt too high and sank back once the keyboard had arrived (22.12.).
    keyboardTo(491);
    expect(view.getByTestId('kb').textContent).toBe('353/true');
    expect(appHeight()).toBe('');
  });

  it('spec 0207, AC-001 (T13-01): reported before its predicted start, the rise starts with the report and what glides is told', () => {
    asIPhone();
    render(<Listener />);
    const field = document.createElement('input');
    document.body.append(field);
    tapAndReport(field, 184);
    closeKeyboard(field);
    // A slow keyboard was learnt (a loaded phone); this one comes quickly.
    tapAndReport(field, 300);
    closeKeyboard(field);
    clock = 5000;
    act(() => field.focus());
    expect(keyboardMotion()).toMatchObject({ rising: true, start: 5000 + 300 + 20 });
    const retimed = vi.fn();
    const stop = onKeyboardRetimed(retimed);
    clock = 5110;
    keyboardTo(464);
    // The keyboard starts with its report (±10 ms): waiting for the prediction left "Was fehlt?"
    // under the rising keyboard for 90–400 ms.
    expect(keyboardMotion()).toMatchObject({ rising: true, start: 5110 + 20, duration: 350 });
    expect(retimed).toHaveBeenCalledTimes(1);
    // The page still takes the keyboard once the first prediction would have arrived.
    expect(appHeight()).toBe('');
    stop();
  });

  /** Once the tasks queued so far (the tap's end) have run. */
  const afterTasks = () =>
    new Promise<void>((resolve) => {
      const channel = new MessageChannel();
      channel.port1.onmessage = () => {
        channel.port1.close();
        resolve();
      };
      channel.port2.postMessage(null);
    });

  it('spec 0212, AC-001 (T14-01): a tap whose task runs long moves the predicted keyboard by that long, and the delay counts from its end', async () => {
    asIPhone();
    render(<Listener />);
    const field = document.createElement('input');
    document.body.append(field);
    tapAndReport(field, 184);
    closeKeyboard(field);
    tapAndReport(field, 110);
    closeKeyboard(field);
    clock = 5000;
    act(() => field.focus());
    expect(keyboardMotion()).toMatchObject({ rising: true, start: 5000 + 110 + 20 });
    // A loaded phone renders the list anew for 150 ms after the tap: WebKit starts what glides
    // with the keyboard only then, and iOS brings the keyboard up only then too.
    clock = 5150;
    await afterTasks();
    expect(keyboardMotion()).toMatchObject({ rising: true, start: 5150 + 110 + 20 });
    clock = 5260;
    keyboardTo(464);
    const learnt = JSON.parse(
      window.localStorage.getItem('housekeeping.keyboard-timing.v1') ?? '{}',
    ) as Record<string, number[]>;
    // Counted from the tap, the render made the next keyboard predicted 150 ms late again.
    expect(learnt['safari-tall']).toEqual([110, 110]);
  });

  it('spec 0212, AC-001: a quick tap leaves the prediction as it was', async () => {
    asIPhone();
    render(<Listener />);
    const field = document.createElement('input');
    document.body.append(field);
    tapAndReport(field, 184);
    closeKeyboard(field);
    tapAndReport(field, 110);
    closeKeyboard(field);
    clock = 5000;
    act(() => field.focus());
    await afterTasks();
    expect(keyboardMotion()).toMatchObject({ rising: true, start: 5000 + 110 + 20 });
  });

  it('spec 0207, AC-002: reported after its predicted start, the prediction stays and nothing is told', () => {
    asIPhone();
    render(<Listener />);
    const field = document.createElement('input');
    document.body.append(field);
    tapAndReport(field, 184);
    closeKeyboard(field);
    tapAndReport(field, 110);
    closeKeyboard(field);
    clock = 5000;
    act(() => field.focus());
    const retimed = vi.fn();
    const stop = onKeyboardRetimed(retimed);
    clock = 5150;
    keyboardTo(464);
    expect(keyboardMotion()).toMatchObject({ rising: true, start: 5000 + 110 + 20 });
    expect(retimed).not.toHaveBeenCalled();
    stop();
  });

  /** A slow keyboard learnt (a loaded phone): the next one is predicted `delay` ms after the tap. */
  function learn(field: HTMLInputElement, delay: number) {
    tapAndReport(field, 184);
    closeKeyboard(field);
    tapAndReport(field, delay);
    closeKeyboard(field);
  }

  it('spec 0217, AC-001 (T15-01): reported before its prediction, a held ride of a window moves on to start with the keyboard', () => {
    asIPhone();
    render(<Listener />);
    const field = document.createElement('input');
    document.body.append(field);
    learn(field, 300);
    clock = 5000;
    act(() => field.focus());
    // Made in the tap, held 320 ms until the predicted keyboard.
    const ride = { currentTime: 0, playState: 'running' } as unknown as Animation;
    const stop = startsWithKeyboard(ride, 320);
    clock = 5110;
    keyboardTo(464);
    // Predicted at 5000 + 300 + 20, the keyboard starts by 5110 + 20; the window's held part ends
    // with the report already. "Bereich anlegen" stood behind the rising keyboard for 130–170 ms
    // (simulator, 6/6 with a late delay).
    expect(ride.currentTime).toBe(5130 - (5130 - 320));
    stop();
  });

  it('spec 0217, AC-001: started by WebKit only with its next frame, a ride is moved on to where the prediction has it', () => {
    asIPhone();
    render(<Listener />);
    const field = document.createElement('input');
    document.body.append(field);
    learn(field, 110);
    clock = 5000;
    act(() => field.focus());
    const ride = { currentTime: 0, playState: 'running' } as unknown as Animation;
    const stop = startsWithKeyboard(ride, 130);
    // WebKit drew nothing for 100 ms after the tap ("Haushalt umbenennen", 3 frames behind).
    clock = 5100;
    act(() => vi.advanceTimersByTime(16));
    expect(ride.currentTime).toBe(100);
    stop();
  });

  it('spec 0217, AC-001: reported after its prediction, a ride on time stays as it was', () => {
    asIPhone();
    render(<Listener />);
    const field = document.createElement('input');
    document.body.append(field);
    learn(field, 110);
    clock = 5000;
    act(() => field.focus());
    const ride = { currentTime: 0, playState: 'running' } as unknown as Animation;
    const stop = startsWithKeyboard(ride, 130);
    act(() => vi.advanceTimersByTime(16));
    expect(ride.currentTime).toBe(0);
    clock = 5150;
    keyboardTo(464);
    expect(ride.currentTime).toBe(0);
    stop();
  });

  it('spec 0217, AC-003 (T15-02): a window field holding a predicted keyboard shows its cursor two frames after the keyboard arrived', () => {
    asIPhone();
    render(<Listener />);
    const panel = document.createElement('div');
    panel.dataset.sheetPart = 'panel';
    panel.dataset.keyboardTopGap = '12';
    panel.getBoundingClientRect = () => ({ top: 400, bottom: 844 }) as DOMRect;
    document.body.append(panel);
    const { field } = scrollArea(400, 500, panel);
    const page = document.createElement('input');
    document.body.append(page);
    learn(page, 110);
    clock = 5000;
    // The tap asked for the keyboard; the window's field takes it over while the window rides up.
    act(() => expectKeyboard(1500));
    act(() => field.focus());
    expect(field.style.caretColor).toBe('transparent');
    clock = 5110;
    keyboardTo(464);
    // Arrived at 5000 + 110 + 20 + 350: the window rode up with it and stands.
    clock = 5480;
    act(() => vi.advanceTimersByTime(370));
    act(() => vi.advanceTimersByTime(40));
    // It came 0.3–0.6 s after the window stood (simulator 7/7).
    expect(field.style.caretColor).toBe('');
  });

  it('spec 0217, AC-005 (T15-03): with the keyboard up, what waits for it runs once it has gone', () => {
    asIPhone();
    render(<Listener />);
    const field = document.createElement('input');
    document.body.append(field);
    tapAndReport(field, 184);
    act(() => vi.advanceTimersByTime(1000));
    const then = vi.fn();
    act(() => afterKeyboardGone(then));
    expect(then).not.toHaveBeenCalled();
    expect(document.activeElement).not.toBe(field);
    // The keyboard goes from the next frame on, 36 ms later, for 120 ms.
    act(() => vi.advanceTimersByTime(100));
    expect(then).not.toHaveBeenCalled();
    act(() => vi.advanceTimersByTime(200));
    expect(then).toHaveBeenCalledTimes(1);
  });

  it('spec 0217, AC-006: without a keyboard it runs at once', () => {
    asIPhone();
    render(<Listener />);
    const then = vi.fn();
    act(() => afterKeyboardGone(then));
    expect(then).toHaveBeenCalledTimes(1);
  });

  it('AC-005: the cursor leaving before the keyboard arrived takes the reported keyboard at once', () => {
    asIPhone();
    render(<Listener />);
    const field = document.createElement('input');
    document.body.append(field);
    tapAndReport(field, 184);
    closeKeyboard(field);
    tapAndReport(field, 110);
    closeKeyboard(field);
    clock = 5000;
    act(() => field.focus());
    clock = 5110;
    keyboardTo(464);
    const button = document.createElement('button');
    document.body.append(button);
    act(() => button.focus());
    act(() => vi.advanceTimersByTime(0));
    // Gone at once (B-03), not first standing on the keyboard.
    expect(appHeight()).toBe('');
    expect(keyboardMotion()).toMatchObject({ rising: false, start: 5110 + 36, duration: 120 });
  });

  it('spec 0185, AC-006 (S10-01, S10-02): sent away by the app, the keyboard goes with the first frame WebKit draws after the blur; the glides are made in that frame, the app renders after it', () => {
    asIPhone();
    render(<Listener />);
    const field = document.createElement('input');
    document.body.append(field);
    tapAndReport(field, 110);
    act(() => vi.advanceTimersByTime(400));
    clock = 9000;
    const order: string[] = [];
    const then = vi.fn(() => {
      order.push('then');
    });
    requestAnimationFrame(() => order.push('frame'));
    act(() => keyboardAwayFirst(then));
    // The cursor leaves now; the page waits for the frame (WebKit draws nothing for 30–120 ms).
    expect(document.activeElement).not.toBe(field);
    expect(appHeight()).toBe('464px');
    act(() => vi.advanceTimersByTime(0));
    expect(appHeight()).toBe('464px');
    expect(then).not.toHaveBeenCalled();
    clock = 9080;
    act(() => vi.advanceTimersByTime(17));
    // The keyboard waited for this frame: it sinks from now.
    expect(appHeight()).toBe('');
    expect(keyboardMotion()).toMatchObject({ rising: false, start: 9080 + 36, duration: 120 });
    // That frame goes to the screen first: rendered in it, the app held it back and the field
    // stood while the keyboard sank (simulator 22.12.).
    expect(then).not.toHaveBeenCalled();
    act(() => vi.advanceTimersByTime(17));
    expect(then).toHaveBeenCalledTimes(1);
    expect(order).toEqual(['frame', 'then']);
  });

  it('spec 0185, AC-007: without a keyboard up (desktop, a keyboard only expected) the cursor leaves and the app renders at once', () => {
    render(<Listener />);
    const field = document.createElement('input');
    document.body.append(field);
    act(() => field.focus());
    const then = vi.fn();
    act(() => keyboardAwayFirst(then));
    expect(document.activeElement).not.toBe(field);
    expect(then).toHaveBeenCalledTimes(1);
  });

  it('AC-006: the cursor leaving the last field: the keyboard sinks 36 ms later (44 ms in the installed app)', () => {
    asIPhone();
    render(<Listener />);
    const field = document.createElement('input');
    document.body.append(field);
    tapAndReport(field, 110);
    act(() => vi.advanceTimersByTime(400));
    clock = 9000;
    const button = document.createElement('button');
    document.body.append(button);
    act(() => button.focus());
    act(() => vi.advanceTimersByTime(0));
    expect(keyboardMotion()).toMatchObject({ rising: false, start: 9036, duration: 120 });
  });

  it('spec 0184, AC-002 (F10-03, E10-01): a field at the end of a tall window rides into place with the foreseen keyboard on the compositor, not by frames after it', () => {
    asIPhone();
    function Foreseen() {
      return <span data-testid="kb">{String(useKeyboard().foreseen === true)}</span>;
    }
    const view = render(<Foreseen />);
    const warm = document.createElement('input');
    document.body.append(warm);
    tapAndReport(warm, 184);
    closeKeyboard(warm);
    tapAndReport(warm, 110);
    closeKeyboard(warm);
    clock = 5000;
    const panel = document.createElement('div');
    panel.dataset.sheetPart = 'panel';
    panel.dataset.keyboardTopGap = '12';
    // 744 high: taller than the 452 above the coming keyboard.
    panel.getBoundingClientRect = () => ({ top: 100, bottom: 844 }) as DOMRect;
    document.body.append(panel);
    const { area, field } = scrollArea(160, 0, panel);
    Object.defineProperty(area, 'scrollHeight', { configurable: true, value: 2000 });
    area.scrollTop = 1316;
    const content = document.createElement('div');
    area.prepend(content);
    const rides: string[][] = [];
    content.animate = ((keyframes: Keyframe[]) => {
      rides.push(keyframes.map((frame) => String(frame.transform)));
      return { cancel: () => undefined, onfinish: null } as unknown as Animation;
    }) as HTMLElement['animate'];
    field.getBoundingClientRect = () => {
      const at = 1900 - area.scrollTop;
      return { top: at, bottom: at + 44 } as DOMRect;
    };
    glides.length = 0;
    act(() => field.focus());
    expect(view.getByTestId('kb').textContent).toBe('true');
    // In place at once for the window on the keyboard (452 high), drawn where it was and riding
    // with the keyboard, held until it starts.
    expect(area.scrollTop).toBe(2000 - (684 - 292));
    expect(rides).toEqual([['translateY(292px)', 'translateY(292px)', 'translateY(0px)']]);
    act(() => vi.advanceTimersByTime(16));
    expect(glides).toEqual([]);
  });

  /** A tall window with a field in its content; the content's rides on the compositor are recorded. */
  function tallWindow() {
    const panel = document.createElement('div');
    panel.dataset.sheetPart = 'panel';
    panel.dataset.keyboardTopGap = '12';
    panel.getBoundingClientRect = () => ({ top: 100, bottom: 844 }) as DOMRect;
    document.body.append(panel);
    const { area, field } = scrollArea(160, 0, panel);
    const content = document.createElement('div');
    area.prepend(content);
    const rides: { from: number; hold: number; duration: number; animation: Animation }[] = [];
    content.animate = ((keyframes: Keyframe[], options: KeyframeAnimationOptions) => {
      const duration = Number(options.duration);
      const animation = {
        currentTime: 0,
        playState: 'running',
        cancel: () => undefined,
        onfinish: null,
      } as unknown as Animation;
      rides.push({
        from: Number(/-?[\d.]+/.exec(String(keyframes[0]?.transform))?.[0]),
        hold: keyframes.length === 3 ? Number(keyframes[1]?.offset) * duration : 0,
        duration,
        animation,
      });
      return animation;
    }) as HTMLElement['animate'];
    const place = { at: 1500 };
    /** The field as the screen shows it: scrolled, and shifted by the ride where it is now. */
    field.getBoundingClientRect = () => {
      const ride = rides.at(-1);
      const shift = ride
        ? motionShift(
            ride.from,
            0,
            {
              rising: true,
              start: ride.hold,
              ...KEYBOARD_RISE,
              duration: ride.duration - ride.hold,
            },
            Number(ride.animation.currentTime),
          )
        : 0;
      const top = place.at - area.scrollTop + shift;
      return { top, bottom: top + 44 } as DOMRect;
    };
    /** `ms` pass; a running animation goes on. */
    const pass = (ms: number) => {
      clock += ms;
      const ride = rides.at(-1)?.animation;
      if (ride) ride.currentTime = Number(ride.currentTime) + ms;
      act(() => vi.advanceTimersByTime(ms));
    };
    return { area, field, rides, place, pass };
  }

  it('spec 0226, AC-001 (T16-01): the keyboard reported before its prediction, the content of a tall window keeps its place when its field is looked at again', () => {
    asIPhone();
    render(<Listener />);
    const warm = document.createElement('input');
    document.body.append(warm);
    learn(warm, 250);
    const { area, field, rides, pass } = tallWindow();
    area.scrollTop = 1000;
    clock = 5000;
    act(() => field.focus());
    const placed = area.scrollTop;
    expect(rides).toHaveLength(1);
    expect(placed).toBeGreaterThan(1000);
    pass(110);
    keyboardTo(464);
    // 280 ms after the tap the field is revealed once more; the ride is nearly there, while the
    // first prediction (5270) has it still at its start: the content jumped back by up to 165 pt.
    pass(190);
    expect(area.scrollTop).toBe(placed);
    expect(rides).toHaveLength(1);
  });

  it('spec 0226, AC-002 (C16-05): a ride made while the keyboard already rises starts from its own beginning', () => {
    asIPhone();
    render(<Listener />);
    const warm = document.createElement('input');
    document.body.append(warm);
    learn(warm, 110);
    const { area, field, rides, place, pass } = tallWindow();
    area.scrollTop = 1000;
    clock = 5000;
    act(() => field.focus());
    pass(110);
    keyboardTo(464);
    // The content grew meanwhile: revealed once more, the field rides on from here.
    place.at += 400;
    pass(175);
    expect(rides).toHaveLength(2);
    pass(16);
    // Counted from the keyboard's start it jumped ahead by the 150 ms gone since.
    expect(rides[1]?.animation.currentTime).toBeLessThan(50);
  });

  it('spec 0187, AC-022 (C10-10): the last listener gone, nothing of the engine runs on and no movement carries into the next test', () => {
    asIPhone();
    const view = render(<Listener />);
    const field = document.createElement('input');
    document.body.append(field);
    tapAndReport(field, 184);
    closeKeyboard(field);
    tapAndReport(field, 110);
    closeKeyboard(field);
    clock = 5000;
    act(() => field.focus());
    expect(keyboardMotion()).toMatchObject({ rising: true });
    const height = appHeight();
    const scrolled = vi.mocked(window.scrollTo).mock.calls.length;
    view.unmount();
    expect(keyboardMotion()).toBeUndefined();
    // The expected keyboard (1.5 s) and the reveal two frames on would read the page.
    act(() => vi.advanceTimersByTime(2000));
    expect(vi.mocked(window.scrollTo).mock.calls.length).toBe(scrolled);
    expect(appHeight()).toBe(height);
  });

  it('AC-007: the layout the keyboard will give is measured ahead and put back', () => {
    const root = document.documentElement;
    const seen = measureWithKeyboard(
      { open: true, inset: 380, visibleHeight: 464 },
      () =>
        `${root.style.getPropertyValue('--app-height')}/${String(root.hasAttribute('data-keyboard-up'))}`,
    );
    expect(seen).toBe('464px/true');
    expect(appHeight()).toBe('');
    expect(root.hasAttribute('data-keyboard-up')).toBe(false);
  });
});
