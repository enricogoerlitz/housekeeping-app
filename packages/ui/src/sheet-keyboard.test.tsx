// Spec 0167 "Tastatur in Fenstern": the two silent traps (autoFocus in an open window, a window
// with autoFocus opened without the tap's keyboard) and windows moving with the keyboard.
import { act, render, screen } from '@testing-library/react';
import { useState, type ReactNode } from 'react';
import { Pressable } from 'react-native';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { glides } from '../test/mocks/glide';
import { heldAnimations } from '../test/mocks/reanimated';
import { pointer } from '../test/setup';
import { TextField } from './controls';
import { expectKeyboard } from './keyboard';
import { openKeyboardNow } from './keyboard-proxy';
import { HANDOVER_MS } from './sheet-timing';
import { focusFieldBelow, Sheet, ToastHost, toast } from './overlay';
import { Text } from './primitives';
import { KEYBOARD_RISE, KEYBOARD_SINK, type KeyboardMotion } from './keyboard-motion';

// Spec 0179: the keyboard's motion as the app foresees it; none unless a test sets one.
const engine = vi.hoisted(() => ({
  motion: undefined as KeyboardMotion | undefined,
  // Spec 0217, REQ-001: the rides handed over to start with an earlier reported keyboard.
  followed: [] as Animation[],
}));
vi.mock('./keyboard', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./keyboard')>()),
  keyboardMotion: () => engine.motion,
  startsWithKeyboard: (animation: Animation, _hold: number) => {
    engine.followed.push(animation);
    return () => undefined;
  },
}));

const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 26_1 like Mac OS X) AppleWebKit/605.1.15';
const userAgent = Object.getOwnPropertyDescriptor(window.navigator, 'userAgent');
const viewport = window.visualViewport as unknown as EventTarget & { visible?: number };

function setWindow(width: number, height: number) {
  const root = document.documentElement;
  Object.defineProperty(root, 'clientWidth', { configurable: true, value: width });
  Object.defineProperty(root, 'clientHeight', { configurable: true, value: height });
  act(() => {
    window.dispatchEvent(new Event('resize'));
  });
}

/** The keyboard as iOS reports it: one resize at the start of its movement. */
function report(visible: number | undefined) {
  viewport.visible = visible;
  act(() => {
    viewport.dispatchEvent(new Event('resize'));
  });
}

const layer = (id = 'sheet') => screen.getByTestId(`${id}-layer`).style.paddingBottom;

let warn: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  vi.useFakeTimers();
  window.localStorage.clear();
  glides.length = 0;
  warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
});
afterEach(() => {
  engine.motion = undefined;
  engine.followed.length = 0;
  report(undefined);
  act(() => vi.runOnlyPendingTimers());
  act(() => vi.advanceTimersByTime(HANDOVER_MS + 50));
  vi.useRealTimers();
  warn.mockRestore();
  heldAnimations.on = false;
  heldAnimations.pending.length = 0;
  setWindow(0, 0);
  if (userAgent) Object.defineProperty(window.navigator, 'userAgent', userAgent);
  else Reflect.deleteProperty(window.navigator, 'userAgent');
});

const asIPhone = () =>
  Object.defineProperty(window.navigator, 'userAgent', { configurable: true, value: IPHONE });

/** A window whose second step shows a field with autoFocus. */
function Steps(props: { step: number; children?: ReactNode }) {
  return (
    <Sheet visible onClose={() => undefined} title="Rezept wählen" size="m" testID="sheet">
      {props.children}
      {props.step === 1 ? <TextField label="Suche" autoFocus testID="search" /> : null}
    </Sheet>
  );
}

describe('autoFocus in a window that is already open (REQ-001)', () => {
  it('AC-001: on the computer a field appearing in the open window takes the cursor', () => {
    pointer.fine = true;
    setWindow(1280, 800);
    const view = render(<Steps step={0} />);
    act(() => vi.advanceTimersByTime(400));
    act(() => view.rerender(<Steps step={1} />));
    expect(document.activeElement).toBe(screen.getByTestId('search'));
  });

  it('AC-002: on the iPhone with a field holding the cursor, the cursor moves on to the new field', () => {
    asIPhone();
    setWindow(390, 844);
    const field = <TextField label="Name" testID="name" />;
    const view = render(<Steps step={0}>{field}</Steps>);
    act(() => vi.advanceTimersByTime(400));
    act(() => screen.getByTestId('name').focus());
    act(() => view.rerender(<Steps step={1}>{field}</Steps>));
    expect(document.activeElement).toBe(screen.getByTestId('search'));
  });

  it('AC-003: on the iPhone without the keyboard it gets no cursor, and development says what to use', () => {
    asIPhone();
    setWindow(390, 844);
    const view = render(<Steps step={0} />);
    act(() => vi.advanceTimersByTime(400));
    act(() => view.rerender(<Steps step={1} />));
    expect(document.activeElement).not.toBe(screen.getByTestId('search'));
    expect(String(warn.mock.calls.at(-1)?.[0])).toContain('focusAfterChange');
  });
});

describe('a window with autoFocus opened without the keyboard of the tap (REQ-002)', () => {
  function New() {
    return (
      <Sheet visible onClose={() => undefined} title="Artikel anlegen" size="m" testID="sheet">
        <TextField label="Name" autoFocus testID="name" />
      </Sheet>
    );
  }

  it('AC-005: on the iPhone it opens calm, without a cursor, and names itself in development', () => {
    asIPhone();
    setWindow(390, 844);
    render(<New />);
    act(() => vi.advanceTimersByTime(400));
    expect(document.activeElement).not.toBe(screen.getByTestId('name'));
    expect(String(warn.mock.calls.at(-1)?.[0])).toContain('Artikel anlegen');
    expect(String(warn.mock.calls.at(-1)?.[0])).toContain('openKeyboardNow');
  });

  it('AC-005: opened in the tap that asked for the keyboard, the field takes it', () => {
    asIPhone();
    setWindow(390, 844);
    act(() => openKeyboardNow());
    render(<New />);
    act(() => vi.advanceTimersByTime(400));
    expect(document.activeElement).toBe(screen.getByTestId('name'));
    expect(warn).not.toHaveBeenCalled();
  });

  it('AC-005: with a mouse it focuses as before and says nothing', () => {
    pointer.fine = true;
    setWindow(1280, 800);
    render(<New />);
    act(() => vi.advanceTimersByTime(400));
    expect(document.activeElement).toBe(screen.getByTestId('name'));
    expect(warn).not.toHaveBeenCalled();
  });
});

/** A window with a draft and the question on top of it. */
function Draft(props: { asking: boolean; open?: boolean }) {
  return (
    <>
      <Sheet
        visible={props.open !== false}
        onClose={() => undefined}
        title="Prompt"
        size="m"
        testID="sheet"
      >
        <TextField label="Titel" testID="title" />
      </Sheet>
      <Sheet
        visible={props.asking}
        onClose={() => undefined}
        title="Änderungen verwerfen?"
        size="s"
        testID="question"
      >
        <Pressable accessibilityRole="button" testID="keep">
          <Text>Weiter bearbeiten</Text>
        </Pressable>
      </Sheet>
    </>
  );
}

describe('"Weiter bearbeiten" gives the field back (REQ-003)', () => {
  it('AC-007: the field typed in before the question takes the cursor again', () => {
    asIPhone();
    setWindow(390, 844);
    const view = render(<Draft asking={false} />);
    act(() => vi.advanceTimersByTime(400));
    act(() => screen.getByTestId('title').focus());
    report(464);
    act(() => view.rerender(<Draft asking />));
    act(() => screen.getByTestId('keep').focus());
    act(() => vi.advanceTimersByTime(400));
    act(() => focusFieldBelow());
    expect(document.activeElement).toBe(screen.getByTestId('title'));
  });

  it('AC-007: without the keyboard open before, the window below stays calm', () => {
    asIPhone();
    setWindow(390, 844);
    const view = render(<Draft asking={false} />);
    act(() => vi.advanceTimersByTime(400));
    act(() => view.rerender(<Draft asking />));
    act(() => vi.advanceTimersByTime(400));
    act(() => focusFieldBelow());
    expect(document.activeElement).not.toBe(screen.getByTestId('title'));
  });
});

describe('"Weiter bearbeiten" in a tall window (spec 0184, REQ-002)', () => {
  // The windows closing here mark the time they leave by the clock: from 0, so the clock of the
  // tests after these (the real time) is past it.
  beforeEach(() => {
    vi.setSystemTime(0);
  });

  it('AC-004 (F10-02, E10-03): the window stays on the keyboard while the keyboard comes back, it does not sag and climb again', () => {
    asIPhone();
    setWindow(390, 844);
    const view = render(<Draft asking={false} />);
    act(() => vi.advanceTimersByTime(400));
    // One keyboard since the page loaded, its height and delays known (spec 0179).
    act(() => expectKeyboard(1500));
    report(464);
    report(undefined);
    act(() => vi.advanceTimersByTime(1500));
    window.localStorage.setItem(
      'housekeeping.keyboard-timing.v1',
      JSON.stringify({ 'safari-tall': [110, 110, 110] }),
    );
    // 700 high at rest: taller than the 452 above the keyboard.
    const panel = screen.getByTestId('sheet') as HTMLElement & {
      __reactLayoutHandler?: (event: {
        nativeEvent: { layout: { x: number; y: number; width: number; height: number } };
      }) => void;
    };
    act(() => {
      panel.__reactLayoutHandler?.({
        nativeEvent: { layout: { x: 0, y: 144, width: 390, height: 700 } },
      });
    });
    act(() => screen.getByTestId('title').focus());
    report(464);
    act(() => vi.advanceTimersByTime(600));
    expect(layer()).toBe('380px');
    // "Abbrechen" asks first: the question takes the focus, the keyboard goes.
    act(() => view.rerender(<Draft asking />));
    act(() => screen.getByTestId('keep').focus());
    act(() => vi.advanceTimersByTime(10));
    report(undefined);
    act(() => vi.advanceTimersByTime(600));
    // "Weiter bearbeiten": the field and the keyboard come back, the question goes.
    act(() => focusFieldBelow());
    act(() => view.rerender(<Draft asking={false} />));
    // Its top stays on the keyboard; until the keyboard has arrived it reaches down into the
    // keyboard's room by what it showed at rest (spec 0212, AC-004).
    expect(layer()).toBe('144px');
    report(464);
    expect(layer()).toBe('144px');
    act(() => vi.advanceTimersByTime(600));
    expect(layer()).toBe('380px');
  });

  it('spec 0212, AC-004 (T14-03): riding up with the foreseen keyboard, it shows its content down to its resting bottom until the keyboard has arrived', () => {
    asIPhone();
    setWindow(390, 844);
    render(<Draft asking={false} />);
    act(() => vi.advanceTimersByTime(400));
    // Height and delay of the keyboard known (spec 0179).
    act(() => expectKeyboard(1500));
    report(464);
    report(undefined);
    act(() => vi.advanceTimersByTime(1500));
    window.localStorage.setItem(
      'housekeeping.keyboard-timing.v1',
      JSON.stringify({ 'safari-tall': [110, 110, 110] }),
    );
    // 700 high at rest: taller than the 452 above the keyboard.
    const panel = screen.getByTestId('sheet') as HTMLElement & {
      __reactLayoutHandler?: (event: {
        nativeEvent: { layout: { x: number; y: number; width: number; height: number } };
      }) => void;
    };
    act(() => {
      panel.__reactLayoutHandler?.({
        nativeEvent: { layout: { x: 0, y: 144, width: 390, height: 700 } },
      });
    });
    act(() => screen.getByTestId('title').focus());
    // Until the keyboard has arrived the window reaches down into the keyboard's room by what it
    // showed at rest (688 of content less the 452 above the keyboard): cut at the keyboard's top
    // with the tap, the part below the tapped field stood empty until the keyboard covered it.
    expect(layer()).toBe('144px');
    report(464);
    expect(layer()).toBe('144px');
    act(() => vi.advanceTimersByTime(600));
    // Arrived: on the keyboard, the part under it cut off unseen.
    expect(layer()).toBe('380px');
  });

  it('AC-005 (C10-05): a field of the page typed in as the question came gets the cursor back', () => {
    asIPhone();
    setWindow(390, 844);
    function Page(props: { asking: boolean }) {
      return (
        <>
          <TextField label="Notiz" testID="note" />
          <Sheet
            visible={props.asking}
            onClose={() => undefined}
            title="Löschen?"
            size="s"
            testID="question"
          >
            <Pressable accessibilityRole="button" testID="keep">
              <Text>Abbrechen</Text>
            </Pressable>
          </Sheet>
        </>
      );
    }
    const view = render(<Page asking={false} />);
    act(() => screen.getByTestId('note').focus());
    report(464);
    act(() => vi.advanceTimersByTime(600));
    // A button of the page asks; its tap takes the cursor.
    act(() => {
      screen.getByTestId('note').blur();
      view.rerender(<Page asking />);
    });
    act(() => screen.getByTestId('keep').focus());
    act(() => vi.advanceTimersByTime(400));
    act(() => focusFieldBelow());
    act(() => view.rerender(<Page asking={false} />));
    act(() => vi.advanceTimersByTime(HANDOVER_MS));
    expect(document.activeElement).toBe(screen.getByTestId('note'));
  });
});

/** A finger on `node` at height `y` (no `y`: lifted). */
function touch(node: Element, type: string, y: number | null, time: number) {
  const event = new Event(type, { bubbles: true, cancelable: true });
  Object.defineProperty(event, 'touches', {
    value: y === null ? [] : [{ clientX: 100, clientY: y }],
  });
  Object.defineProperty(event, 'timeStamp', { value: time });
  act(() => {
    node.dispatchEvent(event);
  });
}

/** A window with a draft that asks first when it is dragged away (spec 0174, REQ-003). */
function DraggedDraft() {
  const [asking, setAsking] = useState(false);
  return (
    <>
      <Sheet
        visible
        onClose={() => setAsking(true)}
        title="Schritt anlegen"
        size="m"
        testID="sheet"
        actions={{ cancel: { label: 'Abbrechen', onPress: () => setAsking(true) } }}
      >
        <TextField label="Text" testID="text" />
      </Sheet>
      <Sheet
        visible={asking}
        onClose={() => setAsking(false)}
        title="Änderungen verwerfen?"
        size="s"
        testID="question"
      >
        <Pressable accessibilityRole="button" testID="keep">
          <Text>Weiter bearbeiten</Text>
        </Pressable>
      </Sheet>
    </>
  );
}

describe('a window opened with the keyboard, under a question (spec 0212, REQ-006)', () => {
  it("AC-006 (T14-06): as the keyboard goes it shows its content down to the question, not cut at the keyboard's old edge", () => {
    asIPhone();
    setWindow(390, 844);
    // Opened with the keyboard up: it never stood at rest.
    act(() => expectKeyboard(1500));
    report(464);
    act(() => vi.advanceTimersByTime(1500));
    const view = render(<Draft asking={false} />);
    const panel = screen.getByTestId('sheet');
    const area = screen.getByTestId('sheet-content');
    Object.defineProperty(panel, 'offsetHeight', { configurable: true, value: 452 });
    Object.defineProperty(area, 'clientHeight', { configurable: true, value: 380 });
    Object.defineProperty(area, 'scrollHeight', { configurable: true, value: 680 });
    act(() => screen.getByTestId('title').focus());
    act(() => vi.advanceTimersByTime(600));
    expect(layer()).toBe('380px');
    // "Abbrechen" asks first: the question takes the focus, the keyboard goes.
    act(() => view.rerender(<Draft asking />));
    act(() => screen.getByTestId('keep').focus());
    act(() => vi.advanceTimersByTime(10));
    report(undefined);
    act(() => vi.advanceTimersByTime(600));
    // 300 of its content were hidden: it reaches down by them into the keyboard's room, as far as
    // its frame (760 at rest, 748 of content) lets it: 296.
    expect(layer()).toBe('84px');
  });
});

describe('"Weiter bearbeiten" after dragging with a draft (spec 0174, REQ-003)', () => {
  /** `meanwhile`: what happens while the finger is down (the keyboard going). */
  const drag = (meanwhile: () => void = () => undefined) => {
    const panel = screen.getByTestId('sheet');
    panel.getBoundingClientRect = () =>
      ({ top: 244, bottom: 844, height: 600, left: 0, right: 390, width: 390 }) as DOMRect;
    const header = screen.getByTestId('sheet-header');
    touch(header, 'touchstart', 100, 1000);
    touch(header, 'touchmove', 200, 1050);
    meanwhile();
    touch(header, 'touchmove', 300, 1100);
    touch(header, 'touchend', null, 1110);
  };

  it('AC-015: dragged with the keyboard open, the field typed in gets the cursor back', () => {
    asIPhone();
    setWindow(390, 844);
    render(<DraggedDraft />);
    act(() => vi.advanceTimersByTime(400));
    act(() => screen.getByTestId('text').focus());
    report(464);
    // The drag takes the cursor from the field: iOS lowers the keyboard while the finger is down.
    drag(() => report(undefined));
    expect(screen.queryByTestId('question')).not.toBeNull();
    act(() => screen.getByTestId('keep').focus());
    act(() => vi.advanceTimersByTime(400));
    act(() => focusFieldBelow());
    expect(document.activeElement).toBe(screen.getByTestId('text'));
  });

  it('AC-016: dragged without the keyboard, it stays calm', () => {
    asIPhone();
    setWindow(390, 844);
    render(<DraggedDraft />);
    act(() => vi.advanceTimersByTime(400));
    drag();
    expect(screen.queryByTestId('question')).not.toBeNull();
    act(() => vi.advanceTimersByTime(400));
    act(() => focusFieldBelow());
    expect(document.activeElement).not.toBe(screen.getByTestId('text'));
  });
});

describe('the keyboard going (REQ-005, REQ-006)', () => {
  it('AC-009: the cursor leaving the field, the window stands without the keyboard before the page renders', () => {
    asIPhone();
    setWindow(390, 844);
    render(<Draft asking={false} />);
    act(() => vi.advanceTimersByTime(400));
    act(() => screen.getByTestId('title').focus());
    report(464);
    expect(layer()).toBe('380px');
    const button = document.createElement('button');
    document.body.append(button);
    act(() => button.focus());
    // The keyboard is taken as gone a task later; the page hears of it only 200 ms on.
    act(() => vi.advanceTimersByTime(1));
    expect(layer()).toBe('0px');
    button.remove();
  });

  it('AC-011: a question opening while no field has the cursor any more comes in at the bottom, not on the keyboard', () => {
    asIPhone();
    setWindow(390, 844);
    const view = render(<Draft asking={false} />);
    act(() => vi.advanceTimersByTime(400));
    act(() => screen.getByTestId('title').focus());
    report(464);
    // The tap on "Abbrechen": the button takes the focus, the question opens in the same tap.
    const button = document.createElement('button');
    document.body.append(button);
    act(() => {
      button.focus();
      view.rerender(<Draft asking />);
    });
    expect(layer('question')).toBe('0px');
    // The window below keeps its place on the keyboard (spec 0116, REQ-007).
    expect(layer()).toBe('380px');
    button.remove();
  });
});

/** A window with a window on top of it whose field takes the keyboard (spec 0177, E7-04). */
function Stacked(props: { inner: boolean }) {
  return (
    <>
      <Sheet visible onClose={() => undefined} title="Urlaub" size="l" testID="outer">
        <Text>Packliste</Text>
      </Sheet>
      <Sheet
        visible={props.inner}
        onClose={() => undefined}
        title="Packstück bearbeiten"
        size="m"
        testID="inner"
      >
        <TextField label="Name" testID="name" />
      </Sheet>
    </>
  );
}

describe('a window under a window with the keyboard (spec 0177, REQ-002)', () => {
  it('spec 0177, AC-003 (E7-04): the keyboard coming and going in the window on top leaves the window below its size', () => {
    asIPhone();
    setWindow(390, 844);
    const view = render(<Stacked inner={false} />);
    act(() => vi.advanceTimersByTime(400));
    const resting = screen.getByTestId('outer').style.maxHeight;
    act(() => view.rerender(<Stacked inner />));
    act(() => vi.advanceTimersByTime(400));
    act(() => screen.getByTestId('name').focus());
    report(464);
    // React Native Web takes what the keyboard leaves as the window (its listener on the visual
    // viewport is registered before the test's stand-in exists).
    act(() => {
      window.dispatchEvent(new Event('resize'));
    });
    act(() => vi.advanceTimersByTime(300));
    expect(screen.getByTestId('outer').style.maxHeight).toBe(resting);
    // A tap beside the field: the keyboard goes before Safari reports it (B-03).
    const button = document.createElement('button');
    document.body.append(button);
    act(() => button.focus());
    act(() => vi.advanceTimersByTime(1));
    expect(screen.getByTestId('outer').style.maxHeight).toBe(resting);
    button.remove();
  });
});

describe('the window riding on the keyboard by frames (REQ-004, REQ-007)', () => {
  it('AC-012: the reported keyboard moves the window by frames from where it was seen, without a CSS glide', () => {
    asIPhone();
    setWindow(390, 844);
    const view = render(<Draft asking={false} />);
    const panel = screen.getByTestId('sheet');
    const layerNode = screen.getByTestId('sheet-layer');
    // Where the layout puts the 600 high window: on the keyboard's place, else at the bottom.
    Object.defineProperty(panel, 'offsetTop', {
      configurable: true,
      get: () => 844 - (parseFloat(layerNode.style.paddingBottom) || 0) - 600,
    });
    act(() => vi.advanceTimersByTime(400));
    view.rerender(<Draft asking={false} />);
    glides.length = 0;
    report(464);
    expect(layerNode.style.transitionProperty).toBe('');
    expect(panel.style.transitionProperty).toBe('');
    expect(glides).toContainEqual({ duration: 250, distance: 380 });
  });
});

describe('the window moving with the keyboard it foresees (spec 0179)', () => {
  /** Web Animations made on `node`, standing in for the compositor's. */
  function animations(node: HTMLElement) {
    const made: { keyframes: Keyframe[]; options: KeyframeAnimationOptions; paused: boolean }[] =
      [];
    node.animate = ((keyframes: Keyframe[], options: KeyframeAnimationOptions) => {
      const entry = { keyframes, options, paused: false };
      made.push(entry);
      return {
        pause: () => {
          entry.paused = true;
        },
        cancel: () => undefined,
        finish: () => undefined,
        onfinish: null,
        currentTime: 0,
      } as unknown as Animation;
    }) as HTMLElement['animate'];
    return made;
  }
  const moves = (made: { keyframes: Keyframe[] }[]) =>
    made.map((one) => one.keyframes.map((frame) => frame.transform));

  function opened() {
    asIPhone();
    setWindow(390, 844);
    const view = render(<Draft asking={false} />);
    const panel = screen.getByTestId('sheet');
    const layerNode = screen.getByTestId('sheet-layer');
    Object.defineProperty(panel, 'offsetTop', {
      configurable: true,
      get: () => 844 - (parseFloat(layerNode.style.paddingBottom) || 0) - 600,
    });
    act(() => vi.advanceTimersByTime(400));
    view.rerender(<Draft asking={false} />);
    glides.length = 0;
    return panel;
  }

  it('AC-009: onto the keyboard it rides with the keyboard on the compositor, held until the keyboard starts', () => {
    const panel = opened();
    const made = animations(panel);
    engine.motion = { rising: true, start: performance.now() + 100, ...KEYBOARD_RISE };
    act(() => screen.getByTestId('title').focus());
    report(464);
    expect(moves(made)).toEqual([['translateY(380px)', 'translateY(380px)', 'translateY(0px)']]);
    expect(glides).toEqual([]);
    // Spec 0217, AC-001: it starts with a keyboard reported earlier than foreseen.
    expect(engine.followed).toHaveLength(1);
  });

  it('AC-010: with the keyboard going it sinks with it, from its place on the keyboard', () => {
    const panel = opened();
    act(() => screen.getByTestId('title').focus());
    report(464);
    glides.length = 0;
    const made = animations(panel);
    engine.motion = { rising: false, start: performance.now() + 36, ...KEYBOARD_SINK };
    const button = document.createElement('button');
    document.body.append(button);
    act(() => button.focus());
    act(() => vi.advanceTimersByTime(1));
    expect(moves(made)).toEqual([['translateY(-380px)', 'translateY(-380px)', 'translateY(0px)']]);
    expect(glides).toEqual([]);
    button.remove();
  });

  it('AC-011: opened in the tap that asks for the keyboard it comes in with the keyboard by the clock, not by frames', () => {
    asIPhone();
    setWindow(390, 844);
    const made: { keyframes: Keyframe[]; options: KeyframeAnimationOptions; paused: boolean }[] =
      [];
    HTMLElement.prototype.animate = function (this: HTMLElement, keyframes, options) {
      const entry = {
        keyframes: keyframes as Keyframe[],
        options: options as KeyframeAnimationOptions,
        paused: false,
      };
      if (this.getAttribute('data-testid') === 'sheet') made.push(entry);
      return {
        pause: () => {
          entry.paused = true;
        },
        cancel: () => undefined,
        finish: () => undefined,
        onfinish: null,
        currentTime: 0,
      } as unknown as Animation;
    };
    act(() => openKeyboardNow());
    engine.motion = { rising: true, start: performance.now() + 110, ...KEYBOARD_RISE };
    render(
      <Sheet visible onClose={() => undefined} title="Artikel anlegen" size="m" testID="sheet">
        <TextField label="Name" autoFocus testID="name" />
      </Sheet>,
    );
    expect(made).toHaveLength(1);
    expect(made[0]?.keyframes).toHaveLength(3);
    expect(made[0]?.keyframes.at(-1)?.transform).toBe('translateY(0px)');
    expect(made[0]?.paused).toBe(false);
    // Spec 0217, AC-001 (T15-01): reported before its prediction, the keyboard starts earlier and
    // the window with it; held for the prediction, the field stood behind it for 130–170 ms.
    expect(engine.followed).toHaveLength(1);
    Reflect.deleteProperty(HTMLElement.prototype, 'animate');
  });
});

describe('going and coming (REQ-010 – REQ-012)', () => {
  it('AC-015: dragged away, it stops and springs back as soon as the page asks first', () => {
    setWindow(390, 844);
    function Page() {
      const [asking, setAsking] = useState(false);
      return (
        <>
          <Sheet
            visible
            onClose={() => undefined}
            title="Schritt anlegen"
            size="m"
            testID="sheet"
            actions={{ cancel: { label: 'Abbrechen', onPress: () => setAsking(true) } }}
          >
            <Text>Entwurf</Text>
          </Sheet>
          <Sheet
            visible={asking}
            onClose={() => setAsking(false)}
            title="Änderungen verwerfen?"
            size="s"
            testID="question"
          />
        </>
      );
    }
    render(<Page />);
    const panel = screen.getByTestId('sheet');
    panel.getBoundingClientRect = () =>
      ({ top: 244, bottom: 844, height: 600, left: 0, right: 390, width: 390 }) as DOMRect;
    heldAnimations.on = true;
    const header = screen.getByTestId('sheet-header');
    const touch = (type: string, y: number | null, time: number) => {
      const event = new Event(type, { bubbles: true, cancelable: true });
      Object.defineProperty(event, 'touches', {
        value: y === null ? [] : [{ clientX: 100, clientY: y }],
      });
      Object.defineProperty(event, 'timeStamp', { value: time });
      act(() => {
        header.dispatchEvent(event);
      });
    };
    touch('touchstart', 100, 1000);
    touch('touchmove', 200, 1050);
    touch('touchmove', 300, 1100);
    touch('touchend', null, 1110);
    // The question is open; the window does not fly on out of sight first.
    expect(screen.getByTestId('question')).toBeTruthy();
    act(() => vi.advanceTimersByTime(50));
    expect(screen.getByTestId('sheet').style.transform).toBe('translateY(0px)');
  });

  it('AC-016: leaving, the window shows what it showed last, not the emptied form', () => {
    setWindow(390, 844);
    heldAnimations.on = true;
    const sheet = (visible: boolean, name: string) => (
      <Sheet
        visible={visible}
        onClose={() => undefined}
        title="Rezept anlegen"
        size="m"
        testID="sheet"
      >
        <Text testID="name">{name}</Text>
      </Sheet>
    );
    const view = render(sheet(true, 'R5 Lasagne'));
    act(() => view.rerender(sheet(false, '')));
    expect(screen.getByTestId('name').textContent).toBe('R5 Lasagne');
  });

  it('AC-017: a toast shown as the page closes its window waits for it, also when the window starts leaving in the same render', () => {
    setWindow(390, 844);
    function Page(props: { open: boolean }) {
      return (
        <>
          <Sheet
            visible={props.open}
            onClose={() => undefined}
            title="Aktivität anlegen"
            size="m"
          />
          <ToastHost />
        </>
      );
    }
    const view = render(<Page open />);
    act(() => vi.advanceTimersByTime(400));
    glides.length = 0;
    // "Anlegen": the toast and the closing in one handler, one render.
    act(() => {
      toast.show({ message: 'Aktivität angelegt' });
      view.rerender(<Page open={false} />);
    });
    act(() => vi.advanceTimersByTime(100));
    expect(screen.getByTestId('toast').style.opacity).toBe('0');
    expect(glides.some((glide) => glide.duration === 200)).toBe(false);
    act(() => vi.advanceTimersByTime(400));
    expect(screen.getByTestId('toast').style.opacity).toBe('1');
  });
});

describe('a window opened from a menu (REQ-016)', () => {
  it('AC-021: the menu giving the focus back to its button leaves the window at its top, not at its last control', () => {
    setWindow(390, 844);
    const menuButton = document.createElement('button');
    document.body.append(menuButton);
    menuButton.focus();
    render(
      <Sheet visible onClose={() => undefined} title="Zirkel-Timer" size="l" testID="sheet">
        <Pressable accessibilityRole="button" onPress={() => undefined} testID="first">
          <Text>Vorlage</Text>
        </Pressable>
        <Pressable accessibilityRole="button" onPress={() => undefined} testID="last">
          <Text>Ton</Text>
        </Pressable>
      </Sheet>,
    );
    act(() => vi.advanceTimersByTime(0));
    // The menu has faded out and gives the focus back to ⋯: react-native-web's trap takes it back
    // into the window, to its last control when its first one had it already.
    act(() => menuButton.focus());
    expect(document.activeElement).not.toBe(screen.getByTestId('last'));
    menuButton.remove();
  });
});

describe('the head of a phone window (TF-14)', () => {
  type Laid = HTMLElement & {
    __reactLayoutHandler?: (event: {
      nativeEvent: { layout: { x: number; y: number; width: number; height: number } };
    }) => void;
  };
  const lay = (node: Element | null | undefined, width: number) =>
    act(() => {
      (node as Laid | null)?.__reactLayoutHandler?.({
        nativeEvent: { layout: { x: 0, y: 0, width, height: 44 } },
      });
    });

  it('spec 0167, AC-022: the title sits in the middle of the head, not between buttons of different widths', () => {
    setWindow(402, 874);
    render(
      <Sheet
        visible
        onClose={() => undefined}
        title="Einplanen"
        size="m"
        testID="sheet"
        actions={{ primary: { label: 'Wöchentlich einplanen', onPress: () => undefined } }}
      />,
    );
    act(() => vi.advanceTimersByTime(400));
    const row = screen.getByTestId('sheet-header').firstElementChild;
    const [cancel, title, primary] = Array.from(row?.children ?? []);
    lay(row, 402);
    lay(cancel, 90);
    lay(primary, 150);
    expect((title as HTMLElement).style.paddingLeft).toBe('60px');
    expect((title as HTMLElement).style.paddingRight).toBe('0px');
  });
});

describe('a step back with the keyboard open (TF-09)', () => {
  function Series(props: { step: number }) {
    return (
      <Sheet
        visible
        onClose={() => undefined}
        title="Serie bearbeiten"
        size="m"
        step={props.step}
        testID="sheet"
      >
        {props.step === 1 ? (
          <TextField label="Zusatz" testID="zusatz" />
        ) : (
          <Text>Termin absagen</Text>
        )}
      </Sheet>
    );
  }

  it('spec 0167, AC-023: the first step starts at its top and does not glide from where the field was', () => {
    asIPhone();
    setWindow(402, 874);
    const view = render(<Series step={1} />);
    act(() => vi.advanceTimersByTime(400));
    act(() => screen.getByTestId('zusatz').focus());
    report(464);
    const area = screen.getByTestId('sheet-content');
    act(() => {
      area.scrollTop = 300;
      area.dispatchEvent(new Event('scroll'));
    });
    const animate = vi.fn(
      () => ({ finished: Promise.resolve(), cancel: () => undefined }) as unknown as Animation,
    );
    (area.firstElementChild as HTMLElement).animate = animate;
    act(() => view.rerender(<Series step={0} />));
    expect(area.scrollTop).toBe(0);
    report(undefined);
    act(() => vi.advanceTimersByTime(500));
    expect(animate).not.toHaveBeenCalled();
  });
});
