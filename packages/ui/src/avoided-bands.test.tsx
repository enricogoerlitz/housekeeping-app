// Spec 0116, REQ-011 (V-28): the floating button leaves the page's main actions free.
import { act, cleanup, render, screen } from '@testing-library/react';
import { useRef, type ReactNode } from 'react';
import { View } from 'react-native';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { avoidedBands, useToastAvoid } from './avoided-bands';
import { Fab } from './shell';

function place(node: Element, top: number, bottom: number, left = 0, right = 390) {
  node.getBoundingClientRect = () =>
    ({ top, bottom, height: bottom - top, left, right, width: right - left }) as DOMRect;
}

/** What lies under a point: the first element of `layers` whose box holds it, then the body. */
function stack(...layers: Element[]) {
  Object.defineProperty(document, 'elementsFromPoint', {
    configurable: true,
    value: (x: number, y: number) => [
      ...layers.filter((layer) => {
        const box = layer.getBoundingClientRect();
        return x >= box.left && x <= box.right && y >= box.top && y <= box.bottom;
      }),
      document.body,
    ],
  });
}

function Page() {
  const buttons = useRef(null);
  useToastAvoid(buttons);
  return (
    <>
      <View ref={buttons} testID="actions" />
      <Fab icon="clipboard-list" label="Auswahl, 2 Einträge" onPress={vi.fn()} testID="fab" />
    </>
  );
}

// Fake clocks, no sleeps (spec 0198, C11-05): frames and the 500 ms quiet time come on demand.
const wait = (ms: number) =>
  act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
const settle = () => wait(40);

beforeEach(() => {
  vi.useFakeTimers({
    toFake: ['setTimeout', 'clearTimeout', 'requestAnimationFrame', 'cancelAnimationFrame'],
  });
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  Reflect.deleteProperty(document, 'elementsFromPoint');
});

describe('Fab clear of the page’s actions (spec 0116, REQ-011)', () => {
  it('spec 0116 AC-016 (V-28): standing on "Einplanen · Auf die Liste", it steps aside and takes no taps', async () => {
    render(<Page />);
    place(screen.getByTestId('actions'), 680, 730);
    place(screen.getByTestId('fab'), 690, 748);
    act(() => {
      document.dispatchEvent(new Event('scroll'));
    });
    await settle();
    const fab = screen.getByTestId('fab');
    expect(fab.style.opacity).toBe('0');
    expect(fab.style.pointerEvents).toBe('none');
  });

  it('spec 0116 AC-017 (V-28): scrolled clear of them, it is back', async () => {
    render(<Page />);
    place(screen.getByTestId('actions'), 400, 450);
    place(screen.getByTestId('fab'), 690, 748);
    act(() => {
      document.dispatchEvent(new Event('scroll'));
    });
    await settle();
    expect(screen.getByTestId('fab').style.opacity).toBe('1');
  });

  it('spec 0116 AC-016: a button standing inside the registered bar ("Einkaufen" over "Was fehlt?") stays', async () => {
    function List() {
      const composer = useRef(null);
      useToastAvoid(composer);
      return (
        <View ref={composer} testID="composer">
          <Fab icon="shopping-basket" label="Einkaufen" onPress={vi.fn()} testID="fab" />
        </View>
      );
    }
    render(<List />);
    place(screen.getByTestId('composer'), 620, 780);
    place(screen.getByTestId('fab'), 630, 688);
    act(() => {
      document.dispatchEvent(new Event('scroll'));
    });
    await settle();
    const fab = screen.getByTestId('fab');
    expect(fab.style.opacity).toBe('1');
    expect(fab.style.pointerEvents).toBe('auto');
  });

  // Spec 0175, REQ-003 (S6-14): it covered the hearts of recipe cards, "Notiz hinzufügen" and the
  // corner of "Kommentar schreiben".
  function Over(props: { children: ReactNode }) {
    return (
      <>
        {props.children}
        <Fab icon="clipboard-list" label="Auswahl, 2 Einträge" onPress={vi.fn()} testID="fab" />
      </>
    );
  }

  async function lookAt() {
    act(() => {
      document.dispatchEvent(new Event('scroll'));
    });
    await settle();
    return screen.getByTestId('fab').style.opacity;
  }

  it('spec 0175, AC-012 (S6-14): over a small button (a heart, "Notiz hinzufügen") it steps aside', async () => {
    render(
      <Over>
        <View role="button" aria-label="Merken" testID="heart" />
      </Over>,
    );
    const fab = screen.getByTestId('fab');
    const heart = screen.getByTestId('heart');
    place(fab, 690, 748, 316, 374);
    place(heart, 700, 744, 330, 374);
    stack(fab, heart);
    expect(await lookAt()).toBe('0');
  });

  it('spec 0185, AC-010 (S10-09): coming onto a small button, it is aside from its first frame, without fading out', () => {
    const heart = document.createElement('div');
    heart.setAttribute('role', 'button');
    document.body.append(heart);
    place(heart, 700, 744, 330, 374);
    const box = HTMLElement.prototype.getBoundingClientRect;
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (
      this: HTMLElement,
    ) {
      return this.dataset.testid === 'fab'
        ? ({ top: 690, bottom: 748, height: 58, left: 316, right: 374, width: 58 } as DOMRect)
        : box.call(this);
    });
    Object.defineProperty(document, 'elementsFromPoint', {
      configurable: true,
      value: (x: number, y: number) => {
        const hits: Element[] = [];
        const fab = document.querySelector('[data-testid="fab"]');
        if (fab && x >= 316 && x <= 374 && y >= 690 && y <= 748) hits.push(fab);
        if (x >= 330 && x <= 374 && y >= 700 && y <= 744) hits.push(heart);
        return [...hits, document.body];
      },
    });
    render(<Fab icon="clipboard-list" label="Auswahl, 1 Eintrag" onPress={vi.fn()} testID="fab" />);
    const fab = screen.getByTestId('fab');
    // Before any frame: shown, it blinked for five frames and faded out (after "Ablehnen").
    expect(fab.style.opacity).toBe('0');
    expect(fab.style.transitionDuration).not.toBe('150ms');
    heart.remove();
  });

  it('spec 0175, AC-012 (S6-14): over a text field it steps aside', async () => {
    render(
      <Over>
        <TextInputHost />
      </Over>,
    );
    const fab = screen.getByTestId('fab');
    const field = screen.getByTestId('comment');
    place(fab, 690, 748, 316, 374);
    place(field, 700, 760, 16, 374);
    stack(fab, field);
    expect(await lookAt()).toBe('0');
  });

  it('spec 0175, AC-012 (S6-14): when a page opens under it without a scroll ("Sushi Kyoto"), it looks again', async () => {
    render(
      <Over>
        <View testID="page" />
      </Over>,
    );
    const fab = screen.getByTestId('fab');
    place(fab, 643, 701, 316, 374);
    await settle();
    expect(fab.style.opacity).toBe('1');
    const note = document.createElement('div');
    note.setAttribute('role', 'button');
    place(note, 636, 666, 250, 380);
    stack(fab, note);
    act(() => {
      screen.getByTestId('page').appendChild(note);
    });
    await settle();
    expect(fab.style.opacity).toBe('0');
  });

  it('spec 0175, AC-012 (S6-14): when the opened page has slid into place, it looks once more', async () => {
    render(
      <Over>
        <View testID="page" />
      </Over>,
    );
    const fab = screen.getByTestId('fab');
    const note = document.createElement('div');
    note.setAttribute('role', 'button');
    // The new page is still sliding in when its content arrives: nothing under the button yet.
    place(fab, 643, 701, 316, 374);
    place(note, 636, 666, 1000, 1130);
    stack(fab, note);
    act(() => {
      screen.getByTestId('page').appendChild(note);
    });
    await settle();
    expect(fab.style.opacity).toBe('1');
    place(note, 636, 666, 250, 380);
    await wait(600);
    expect(fab.style.opacity).toBe('0');
  });

  it('spec 0175, AC-012: over a little of a large card it stays', async () => {
    render(
      <Over>
        <View role="button" aria-label="Lasagne" testID="card" />
      </Over>,
    );
    const fab = screen.getByTestId('fab');
    const card = screen.getByTestId('card');
    place(fab, 690, 748, 316, 374);
    place(card, 500, 760, 16, 374);
    stack(fab, card);
    expect(await lookAt()).toBe('1');
  });
});

function TextInputHost() {
  return <input data-testid="comment" aria-label="Kommentar schreiben" />;
}

describe('Fab under an open menu (spec 0187, REQ-006, B10-05)', () => {
  it('AC-007: aside on "Einplanen", it stays aside while the ⋯ menu lies over the page', async () => {
    render(<Page />);
    const actions = screen.getByTestId('actions');
    const fab = screen.getByTestId('fab');
    place(actions, 680, 730);
    place(fab, 690, 748);
    stack(actions, fab);
    act(() => {
      document.dispatchEvent(new Event('scroll'));
    });
    await settle();
    expect(fab.style.opacity).toBe('0');
    const menu = document.createElement('div');
    menu.setAttribute('aria-modal', 'true');
    const backdrop = document.createElement('div');
    menu.appendChild(backdrop);
    place(backdrop, 0, 874);
    stack(backdrop, actions, fab);
    act(() => {
      document.body.appendChild(menu);
    });
    await settle();
    expect(fab.style.opacity).toBe('0');
    menu.remove();
  });
});

describe('avoidedBands under a window (spec 0178, REQ-006)', () => {
  function Bar() {
    const field = useRef(null);
    useToastAvoid(field);
    return <View ref={field} testID="agent-field" />;
  }

  it('AC-011: the agent field under the window "Prompts" keeps no toast away', () => {
    render(<Bar />);
    const bar = screen.getByTestId('agent-field');
    place(bar, 760, 810);
    const window = document.createElement('div');
    window.setAttribute('aria-modal', 'true');
    const row = document.createElement('div');
    window.appendChild(row);
    document.body.appendChild(window);
    place(row, 700, 820);
    stack(row, bar);
    expect(avoidedBands()).toEqual([]);
    window.remove();
  });

  it('AC-011: without a window over it, the field still keeps the toast away', () => {
    render(<Bar />);
    const bar = screen.getByTestId('agent-field');
    place(bar, 760, 810);
    stack(bar);
    expect(avoidedBands()).toEqual([{ top: 760, bottom: 810 }]);
  });

  it('AC-011: the field inside the window on top stays one to keep free', () => {
    const window = document.createElement('div');
    window.setAttribute('aria-modal', 'true');
    document.body.appendChild(window);
    render(<Bar />, { container: window });
    const bar = screen.getByTestId('agent-field');
    place(bar, 760, 810);
    stack(bar);
    expect(avoidedBands()).toEqual([{ top: 760, bottom: 810 }]);
    window.remove();
  });
});
