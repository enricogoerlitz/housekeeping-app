import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { useContext, useLayoutEffect, type ReactNode } from 'react';
import type { SharedValue } from 'react-native-reanimated';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  finishAnimations,
  heldAnimations,
  makeShared,
  reducedMotion,
  sharedLog,
} from '../test/mocks/reanimated';
import { swipeGlides } from '../test/mocks/swipe-glide';
import { pointer } from '../test/setup';
import { ViewTabs } from './choice';
import { Button, Stars } from './controls';
import { DragContext } from './drag-context';
import type { DragController } from './drag-controller';
import { InfiniteList } from './infinite-list';
import { Text } from './primitives';
import { TextInput } from 'react-native';
import { SwipeArea } from './swipe-area';
import { PageScrollContext, Screen, ScreenHeader } from './shell';
import type { GlidePart } from './swipe-glide';
import { SwipeToRemove } from './swipe-row';
import { TabSwipeArea, TabSwipeContent, arriveFromSide, arrivingChrome } from './tab-swipe-area';
import { tabSwipe, type TabSwipe } from './tab-swipe';

type LayoutNode = HTMLElement & {
  __reactLayoutHandler?: (event: {
    nativeEvent: { layout: { x: number; y: number; width: number; height: number } };
  }) => void;
};

/** The window size react-native-web reads (jsdom reports 0 × 0). */
function setWindow(width: number, height: number) {
  const root = document.documentElement;
  Object.defineProperty(root, 'clientWidth', { configurable: true, value: width });
  Object.defineProperty(root, 'clientHeight', { configurable: true, value: height });
  act(() => {
    window.dispatchEvent(new Event('resize'));
  });
}

// react-native-web builds PanResponder's gestures from mouse events on the document; the time
// stamps drive its velocity, so each event gets its own.
let stamp = 1000;
function mouse(target: Element, type: 'mousedown' | 'mousemove' | 'mouseup', x: number, y: number) {
  stamp += 100;
  const event = new MouseEvent(type, {
    bubbles: true,
    cancelable: true,
    clientX: x,
    clientY: y,
    button: 0,
    buttons: type === 'mouseup' ? 0 : 1,
  });
  Object.defineProperty(event, 'timeStamp', { value: stamp });
  act(() => {
    target.dispatchEvent(event);
  });
}
function drag(target: Element, points: [number, number][]) {
  const [first, ...rest] = points;
  mouse(target, 'mousedown', first![0], first![1]);
  for (const [x, y] of rest) mouse(target, 'mousemove', x, y);
  const last = points[points.length - 1]!;
  mouse(target, 'mouseup', last[0], last[1]);
}
/** A native scroll that starts while the finger is down (iOS with `pan-y`, spec 0030). */
function nativeScroll(target: Element) {
  act(() => {
    target.dispatchEvent(new Event('scroll', { bubbles: false }));
  });
}

// 40 px per 100 ms: slow, so the distance decides.
const LEFT: [number, number][] = [
  [300, 300],
  [280, 300],
  [240, 300],
  [200, 300],
  [160, 300],
];
const RIGHT: [number, number][] = [
  [90, 300],
  [110, 300],
  [150, 300],
  [190, 300],
  [230, 300],
];

function renderArea(index = 1, count = 3) {
  const onStep = vi.fn();
  const swipe: TabSwipe = { index, count, onStep };
  const view = render(
    <TabSwipeArea swipe={swipe}>
      <Button label="Inhalt" onPress={() => undefined} />
    </TabSwipeArea>,
  );
  const content = screen.getByRole('button', { name: 'Inhalt' });
  return { ...view, onStep, content, swipe };
}

beforeEach(() => {
  setWindow(390, 844);
});
afterEach(() => {
  vi.useRealTimers();
  setWindow(0, 0);
});

describe('TabSwipeArea (spec 0029, REQ-003)', () => {
  it('a swipe to the left past the threshold shows the next tab', () => {
    const { onStep, content } = renderArea();
    drag(content, LEFT);
    expect(onStep).toHaveBeenCalledTimes(1);
    expect(onStep).toHaveBeenCalledWith(1);
  });

  it('a swipe to the right shows the previous tab', () => {
    const { onStep, content } = renderArea();
    drag(content, RIGHT);
    expect(onStep).toHaveBeenCalledWith(-1);
  });

  it('on the first tab a swipe to the right only resists and changes nothing', () => {
    const { onStep, content } = renderArea(0);
    drag(content, RIGHT);
    expect(onStep).not.toHaveBeenCalled();
  });

  it('a short swipe springs back', () => {
    const { onStep, content } = renderArea();
    drag(content, [
      [300, 300],
      [285, 300],
      [270, 300],
    ]);
    expect(onStep).not.toHaveBeenCalled();
  });

  it('AC-025: a move that starts vertically stays a scroll, even when it turns sideways', () => {
    const { onStep, content } = renderArea();
    drag(content, [
      [300, 300],
      [298, 330],
      [250, 335],
      [150, 340],
      [100, 340],
    ]);
    expect(onStep).not.toHaveBeenCalled();
  });

  it('a move from the screen edge belongs to the system back gesture', () => {
    const { onStep, content } = renderArea();
    drag(content, [
      [10, 300],
      [30, 300],
      [70, 300],
      [110, 300],
      [150, 300],
    ]);
    expect(onStep).not.toHaveBeenCalled();
  });

  it('only with a finger: a mouse or trackpad does not swipe', () => {
    pointer.fine = true;
    const { onStep, content } = renderArea();
    drag(content, LEFT);
    expect(onStep).not.toHaveBeenCalled();
  });

  it('only on phones', () => {
    setWindow(1024, 768);
    const { onStep, content } = renderArea();
    drag(content, [
      [900, 300],
      [880, 300],
      [840, 300],
      [800, 300],
      [700, 300],
      [600, 300],
    ]);
    expect(onStep).not.toHaveBeenCalled();
  });

  it('with reduced motion the tab changes once the content has dimmed (spec 0089, U-36)', () => {
    vi.useFakeTimers();
    reducedMotion.value = true;
    const { onStep, content } = renderArea();
    drag(content, LEFT);
    act(() => {
      vi.advanceTimersByTime(120);
    });
    expect(onStep).toHaveBeenCalledWith(1);
  });

  it('decision 8: a touch in a row that scrolls sideways belongs to that row', () => {
    const onStep = vi.fn();
    render(
      <TabSwipeArea swipe={{ index: 1, count: 3, onStep }}>
        <Text testID="chips" style={{ overflowX: 'auto' } as object}>
          Chips
        </Text>
      </TabSwipeArea>,
    );
    const chips = screen.getByTestId('chips');
    Object.defineProperty(chips, 'scrollWidth', { configurable: true, value: 800 });
    Object.defineProperty(chips, 'clientWidth', { configurable: true, value: 390 });
    drag(chips, LEFT);
    expect(onStep).not.toHaveBeenCalled();
  });

  it('spec 0079: dragging along the stars rates and never changes the tab ("Wie war’s?")', () => {
    const onStep = vi.fn();
    const onChange = vi.fn();
    render(
      <TabSwipeArea swipe={{ index: 1, count: 3, onStep }}>
        <Stars value={0} onChange={onChange} label="Deine Bewertung" testID="stars" />
      </TabSwipeArea>,
    );
    const star = screen.getByTestId('stars-1');
    drag(star, RIGHT);
    expect(onStep).not.toHaveBeenCalled();
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange.mock.calls[0]?.[0]).toBeGreaterThan(1);
  });

  it('stars that cannot be changed (offline) leave the swipe alone', () => {
    const onStep = vi.fn();
    render(
      <TabSwipeArea swipe={{ index: 1, count: 3, onStep }}>
        <Stars value={3} onChange={() => undefined} disabled label="Deine Bewertung" />
      </TabSwipeArea>,
    );
    drag(screen.getByRole('slider'), LEFT);
    expect(onStep).toHaveBeenCalledWith(1);
  });

  it('AC-013/AC-014 (spec 0034): a swipe area inside pages, the room around it changes the tab', () => {
    const onStep = vi.fn();
    const onPage = vi.fn();
    render(
      <TabSwipeArea swipe={{ index: 1, count: 3, onStep }}>
        <SwipeArea onSwipe={onPage}>
          <Text>Raster</Text>
        </SwipeArea>
        <Text>Darunter</Text>
      </TabSwipeArea>,
    );
    drag(screen.getByText('Raster'), LEFT);
    expect(onPage).toHaveBeenCalledWith(1);
    expect(onStep).not.toHaveBeenCalled();
    drag(screen.getByText('Darunter'), LEFT);
    expect(onStep).toHaveBeenCalledWith(1);
    expect(onPage).toHaveBeenCalledTimes(1);
  });

  it('a row swipe inside claims the move first', () => {
    const onStep = vi.fn();
    const onRemove = vi.fn();
    vi.useFakeTimers();
    render(
      <TabSwipeArea swipe={{ index: 1, count: 3, onStep }}>
        <SwipeToRemove onRemove={onRemove} label="Entfernen">
          <Text>Milch</Text>
        </SwipeToRemove>
      </TabSwipeArea>,
    );
    drag(screen.getByText('Milch'), [
      [300, 300],
      [280, 300],
      [150, 300],
    ]);
    act(() => {
      vi.advanceTimersByTime(250);
    });
    expect(onRemove).toHaveBeenCalledTimes(1);
    expect(onStep).not.toHaveBeenCalled();
  });

  it('a swipe that is cut off springs back', () => {
    const { onStep, content } = renderArea();
    mouse(content, 'mousedown', 300, 300);
    mouse(content, 'mousemove', 280, 300);
    mouse(content, 'mousemove', 200, 300);
    act(() => {
      content.dispatchEvent(new Event('touchcancel', { bubbles: true }));
    });
    mouse(content, 'mouseup', 160, 300);
    expect(onStep).not.toHaveBeenCalled();
  });

  it('the tab did not change after all: the content comes back and the next swipe works', () => {
    vi.useFakeTimers();
    const { onStep, content } = renderArea();
    drag(content, LEFT);
    expect(onStep).toHaveBeenCalledTimes(1);
    act(() => {
      vi.advanceTimersByTime(1000);
    });
    drag(content, LEFT);
    expect(onStep).toHaveBeenCalledTimes(2);
  });

  it('the new tab arrives once the screen shows it', () => {
    const { onStep, content, rerender } = renderArea();
    drag(content, LEFT);
    expect(onStep).toHaveBeenCalledWith(1);
    rerender(
      <TabSwipeArea swipe={{ index: 2, count: 3, onStep }}>
        <Text>Neuer Tab</Text>
      </TabSwipeArea>,
    );
    expect(screen.getByText('Neuer Tab')).toBeTruthy();
    // On the last tab only the way back is left.
    drag(screen.getByText('Neuer Tab'), LEFT);
    expect(onStep).toHaveBeenCalledTimes(1);
    drag(screen.getByText('Neuer Tab'), RIGHT);
    expect(onStep).toHaveBeenLastCalledWith(-1);
  });

  it('spec 0169, AC-022: a period chosen by a tap arrives from the side it lies on, like a swipe', () => {
    const onStep = vi.fn();
    const { rerender } = render(
      <TabSwipeArea swipe={{ index: 1, count: 3, key: '2026-12-28', onStep }}>
        <Text>Nächste Woche</Text>
      </TabSwipeArea>,
    );
    sharedLog.on = true;
    sharedLog.values = [];
    try {
      arriveFromSide(-1);
      rerender(
        <TabSwipeArea swipe={{ index: 1, count: 3, key: '2026-12-21', onStep }}>
          <Text>Diese Woche</Text>
        </TabSwipeArea>,
      );
      // From the left, 30 % of the width away, fading in, to its place.
      expect(sharedLog.values).toEqual(expect.arrayContaining([-117, 0]));
      expect(sharedLog.values.indexOf(-117)).toBeLessThan(sharedLog.values.lastIndexOf(0));
      // A tap without it stays put.
      sharedLog.values = [];
      rerender(
        <TabSwipeArea swipe={{ index: 1, count: 3, key: '2026-12-14', onStep }}>
          <Text>Vorige Woche</Text>
        </TabSwipeArea>,
      );
      expect(sharedLog.values).not.toContain(-117);
    } finally {
      sharedLog.on = false;
    }
  });

  it('AC-035/AC-036 (spec 0034): a tab reached by a swipe is announced once, one changed otherwise not', () => {
    const onStep = vi.fn();
    const onArrive = vi.fn();
    const { rerender } = render(
      <TabSwipeArea swipe={{ index: 1, count: 3, key: 'a', onStep }} onArrive={onArrive}>
        <Button label="Inhalt" onPress={() => undefined} />
      </TabSwipeArea>,
    );
    drag(screen.getByRole('button', { name: 'Inhalt' }), LEFT);
    expect(onStep).toHaveBeenCalledWith(1);
    expect(onArrive).not.toHaveBeenCalled();
    rerender(
      <TabSwipeArea swipe={{ index: 1, count: 3, key: 'b', onStep }} onArrive={onArrive}>
        <Text>Neuer Tag</Text>
      </TabSwipeArea>,
    );
    expect(onArrive).toHaveBeenCalledTimes(1);
    // A tap on ‹ › or the Tagesleiste changes the tab without a swipe: the page stays put.
    rerender(
      <TabSwipeArea swipe={{ index: 1, count: 3, key: 'c', onStep }} onArrive={onArrive}>
        <Text>Getippter Tag</Text>
      </TabSwipeArea>,
    );
    expect(onArrive).toHaveBeenCalledTimes(1);
  });

  it('with reduced motion the new tab only fades in', () => {
    reducedMotion.value = true;
    const { onStep, content, rerender } = renderArea();
    drag(content, LEFT);
    rerender(
      <TabSwipeArea swipe={{ index: 2, count: 3, onStep }}>
        <Text>Neuer Tab</Text>
      </TabSwipeArea>,
    );
    expect(screen.getByText('Neuer Tab')).toBeTruthy();
  });

  it('taps on the content keep working', () => {
    const onPress = vi.fn();
    render(
      <TabSwipeArea swipe={{ index: 0, count: 2, onStep: () => undefined }}>
        <Button label="Öffnen" onPress={onPress} />
      </TabSwipeArea>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Öffnen' }));
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it('while something hangs on the finger (a trip drawn in the year) the move is no tab swipe', () => {
    const onStep = vi.fn();
    const dragging = {
      getSnapshot: () => ({ phase: 'dragging', sourceId: 'trip:2027-01-04' }),
      subscribe: () => () => undefined,
    } as unknown as DragController<ReactNode>;
    render(
      <DragContext.Provider value={dragging}>
        <TabSwipeArea swipe={{ index: 1, count: 3, onStep }}>
          <Button label="Inhalt" onPress={() => undefined} />
        </TabSwipeArea>
      </DragContext.Provider>,
    );
    drag(screen.getByRole('button', { name: 'Inhalt' }), RIGHT);
    expect(onStep).not.toHaveBeenCalled();
  });
});

describe('TabSwipeArea after a native scroll began (spec 0030, REQ-007)', () => {
  it('a sideways move still changes the tab', () => {
    const { onStep, content } = renderArea();
    mouse(content, 'mousedown', 300, 300);
    nativeScroll(content);
    for (const [x, y] of LEFT.slice(1)) mouse(content, 'mousemove', x, y);
    mouse(content, 'mouseup', 160, 300);
    expect(onStep).toHaveBeenCalledWith(1);
  });

  it('a mostly vertical move stays a scroll', () => {
    const { onStep, content } = renderArea();
    mouse(content, 'mousedown', 300, 300);
    nativeScroll(content);
    mouse(content, 'mousemove', 295, 340);
    mouse(content, 'mousemove', 200, 345);
    mouse(content, 'mousemove', 120, 345);
    mouse(content, 'mouseup', 120, 345);
    expect(onStep).not.toHaveBeenCalled();
  });

  it('a scroll without a finger on the screen is left alone', () => {
    const { onStep, content } = renderArea();
    nativeScroll(content);
    drag(content, LEFT);
    expect(onStep).toHaveBeenCalledTimes(1);
  });
});

describe('TabSwipeArea with the neighbour beside it (spec 0034, REQ-007)', () => {
  // "Rezepte" with "Restaurants" to its right; the drag stays down until `release`.
  function renderPreview(index = 0, count = 2) {
    const onStep = vi.fn();
    const preview = vi.fn((step: number) => (
      <Text>{step === 1 ? 'Restaurants-Liste' : 'Davor-Liste'}</Text>
    ));
    const view = render(
      <TabSwipeArea swipe={{ index, count, onStep, preview }}>
        <Button label="Rezepte-Liste" onPress={() => undefined} />
      </TabSwipeArea>,
    );
    const content = screen.getByRole('button', { name: 'Rezepte-Liste' });
    return { ...view, onStep, preview, content };
  }
  function hold(target: Element, points: [number, number][]) {
    const [first, ...rest] = points;
    mouse(target, 'mousedown', first![0], first![1]);
    for (const [x, y] of rest) mouse(target, 'mousemove', x, y);
  }
  const HALF: [number, number][] = [
    [300, 300],
    [280, 300],
    [240, 300],
    [190, 300],
    [150, 300],
    [105, 300],
  ];
  const neighbour = () => screen.queryByTestId('tab-swipe-preview-next');
  /** How far the swiping content stands moved sideways (translateX of its animated wrapper). */
  const shift = (element: HTMLElement): number => {
    for (let node: HTMLElement | null = element; node; node = node.parentElement) {
      const match = /translateX\((-?[\d.]+)px\)/.exec(node.style.transform);
      if (match) return Number(match[1]);
    }
    return 0;
  };

  it('AC-015: held half way to the left, the next tab stands right beside the content', () => {
    const { preview, content } = renderPreview();
    hold(content, HALF);
    expect(screen.getByText('Restaurants-Liste')).toBeTruthy();
    expect(neighbour()?.style.left).toBe('390px');
    expect(preview).toHaveBeenCalledWith(1);
    expect(preview).not.toHaveBeenCalledWith(-1);
    // A picture only: not read out and not touched.
    expect(neighbour()?.getAttribute('aria-hidden')).toBe('true');
  });

  it('spec 0169, AC-017: nothing in the neighbour beside the content takes the focus or a tap', () => {
    const { content } = renderPreview();
    hold(content, HALF);
    expect(neighbour()?.hasAttribute('inert')).toBe(true);
  });

  it('spec 0169, AC-012: the swipe of a page takes the cursor from its field when it takes the finger', () => {
    const onStep = vi.fn();
    render(
      <TabSwipeArea swipe={{ index: 0, count: 2, onStep }}>
        <TextInput testID="search" />
        <Button label="Liste" onPress={() => undefined} />
      </TabSwipeArea>,
    );
    const field = screen.getByTestId('search');
    field.focus();
    expect(document.activeElement).toBe(field);
    hold(screen.getByRole('button', { name: 'Liste' }), HALF);
    expect(document.activeElement).not.toBe(field);
  });

  it('spec 0089, AC-031, AC-029: with the neighbour beside it the area clips without becoming a scroller, so sticky heads keep their place', () => {
    const { content } = renderPreview();
    hold(content, HALF);
    // The area around the moving content (the one with the responder).
    let moving: HTMLElement | null = screen.getByRole('button', { name: 'Rezepte-Liste' });
    while (moving && !moving.style.transform) moving = moving.parentElement;
    const area = moving?.parentElement;
    expect(area?.style.overflow).toBe('clip');
  });

  it('spec 0115, AC-005 (R-06): a tall area clips only sideways, so a taller neighbour shows whole', () => {
    const onStep = vi.fn();
    render(
      <TabSwipeArea
        tall
        swipe={{ index: 0, count: 2, onStep, preview: () => <Text>Nächstes Jahr</Text> }}
      >
        <Button label="Dieses Jahr" onPress={() => undefined} />
      </TabSwipeArea>,
    );
    hold(screen.getByRole('button', { name: 'Dieses Jahr' }), HALF);
    let moving: HTMLElement | null = screen.getByRole('button', { name: 'Dieses Jahr' });
    while (moving && !moving.style.transform) moving = moving.parentElement;
    const area = moving?.parentElement;
    expect(area?.style.overflowX).toBe('clip');
    expect(area?.style.overflowY).not.toBe('clip');
    expect(area?.style.overflow).not.toBe('clip');
  });

  it('spec 0186, AC-007 (N10-07): a window tab taller than the shown one shows whole beside it', () => {
    const onStep = vi.fn();
    render(
      <TabSwipeContent
        swipe={{ index: 0, count: 2, onStep, preview: () => <Text>KI-Rezept</Text> }}
      >
        <Button label="Websuche" onPress={() => undefined} />
      </TabSwipeContent>,
    );
    hold(screen.getByRole('button', { name: 'Websuche' }), HALF);
    let moving: HTMLElement | null = screen.getByRole('button', { name: 'Websuche' });
    while (moving && !moving.style.transform) moving = moving.parentElement;
    const area = moving?.parentElement;
    expect(area?.style.overflowX).toBe('clip');
    expect(area?.style.overflowY).not.toBe('clip');
  });

  it('REQ-013 (Nachtrag 04.12.2026): an area inside the page reaches the screen edges, content and neighbour keep the margin', () => {
    const onStep = vi.fn();
    const preview = vi.fn(() => <Text>Dezember</Text>);
    render(
      <TabSwipeArea swipe={{ index: 1, count: 3, key: 'November', onStep, preview }} gutter={16}>
        <Text>November</Text>
      </TabSwipeArea>,
    );
    hold(screen.getByText('November'), HALF);
    let moving: HTMLElement | null = screen.getByText('November');
    while (moving && !moving.style.transform) moving = moving.parentElement;
    expect(moving?.style.paddingLeft).toBe('16px');
    expect(moving?.parentElement?.style.marginLeft).toBe('-16px');
    expect(neighbour()?.style.paddingLeft).toBe('16px');
    expect(screen.getByText('Dezember')).toBeTruthy();
  });

  it('AC-015: the neighbour is drawn only once a swipe takes the finger', () => {
    const { preview, content } = renderPreview();
    fireEvent.click(content);
    hold(content, [
      [300, 300],
      [298, 340],
      [296, 400],
    ]);
    expect(preview).not.toHaveBeenCalled();
    expect(neighbour()).toBeNull();
  });

  it('AC-016: released before the threshold, "Rezepte" springs back and the neighbour leaves', () => {
    vi.useFakeTimers();
    const { onStep, content } = renderPreview();
    hold(content, [
      [300, 300],
      [285, 300],
      [270, 300],
    ]);
    expect(neighbour()).not.toBeNull();
    mouse(content, 'mouseup', 270, 300);
    act(() => {
      vi.advanceTimersByTime(500);
    });
    expect(onStep).not.toHaveBeenCalled();
    expect(neighbour()).toBeNull();
  });

  it('AC-015: past the threshold the tab changes, the neighbour leaves once the new tab shows', () => {
    vi.useFakeTimers();
    const { onStep, content, rerender, preview } = renderPreview();
    hold(content, HALF);
    mouse(content, 'mouseup', 105, 300);
    expect(onStep).toHaveBeenCalledWith(1);
    rerender(
      <TabSwipeArea swipe={{ index: 1, count: 2, onStep, preview }}>
        <Text>Restaurants-Seite</Text>
      </TabSwipeArea>,
    );
    act(() => {
      vi.advanceTimersByTime(100);
    });
    expect(screen.getByText('Restaurants-Seite')).toBeTruthy();
    expect(neighbour()).toBeNull();
    expect(screen.queryByText('Restaurants-Liste')).toBeNull();
  });

  it('spec 0071, REQ-010: days around the shown one (same index): the new day shows, nothing springs back', () => {
    vi.useFakeTimers();
    const onStep = vi.fn();
    const preview = vi.fn((step: number) => <Text>{step === 1 ? 'Montag-Liste' : 'Samstag'}</Text>);
    const { rerender } = render(
      <TabSwipeArea swipe={{ index: 1, count: 3, key: '2026-11-29', onStep, preview }}>
        <Button label="Sonntag-Liste" onPress={() => undefined} />
      </TabSwipeArea>,
    );
    hold(screen.getByRole('button', { name: 'Sonntag-Liste' }), HALF);
    mouse(screen.getByRole('button', { name: 'Sonntag-Liste' }), 'mouseup', 105, 300);
    expect(onStep).toHaveBeenCalledWith(1);
    // The overview is a window of three days: the shown day is always the middle one.
    rerender(
      <TabSwipeArea swipe={{ index: 1, count: 3, key: '2026-11-30', onStep, preview }}>
        <Text>Montag-Seite</Text>
      </TabSwipeArea>,
    );
    act(() => {
      vi.advanceTimersByTime(100);
    });
    expect(screen.getByText('Montag-Seite')).toBeTruthy();
    // The new day stands where the content belongs, not a width to the left.
    expect(shift(screen.getByText('Montag-Seite'))).toBe(0);
    expect(neighbour()).toBeNull();
    // A second later the content is not sent back as if the day had not changed.
    act(() => {
      vi.advanceTimersByTime(1500);
    });
    expect(screen.queryByTestId('tab-swipe-preview-previous')).toBeNull();
    hold(screen.getByText('Montag-Seite'), HALF);
    expect(preview).toHaveBeenLastCalledWith(1);
  });

  describe('swiping quickly one after the other (spec 0034, Nachtrag 04.12.2026)', () => {
    // The overview's days: always the middle of three, the key names the shown day.
    function renderDays() {
      const onStep = vi.fn();
      const preview = vi.fn((step: number) => <Text>{step === 1 ? 'Danach' : 'Davor'}</Text>);
      const days = (key: string) => (
        <TabSwipeArea swipe={{ index: 1, count: 3, key, onStep, preview }}>
          <Text>{key}</Text>
        </TabSwipeArea>
      );
      const view = render(days('Tag 1'));
      return { ...view, onStep, days };
    }

    it('AC-028: a new finger while the page still glides into place counts that page at once', () => {
      heldAnimations.on = true;
      const { onStep, rerender, days } = renderDays();
      hold(screen.getByText('Tag 1'), HALF);
      mouse(screen.getByText('Tag 1'), 'mouseup', 105, 300);
      // Still gliding: not reported yet.
      expect(onStep).not.toHaveBeenCalled();
      hold(screen.getByText('Tag 1'), HALF);
      expect(onStep).toHaveBeenCalledTimes(1);
      expect(onStep).toHaveBeenCalledWith(1);
      // The new day arrives under the finger where its preview stood, one width to the right of
      // the old day, without a jump (the mock's styles follow on the next render).
      rerender(days('Tag 1'));
      const before = shift(screen.getByText('Tag 1'));
      expect(before).toBeLessThan(-390);
      rerender(days('Tag 2'));
      rerender(days('Tag 2'));
      expect(shift(screen.getByText('Tag 2'))).toBe(before + 390);
      mouse(screen.getByText('Tag 2'), 'mouseup', 105, 300);
      finishAnimations();
      expect(onStep).toHaveBeenCalledTimes(2);
      expect(onStep).toHaveBeenLastCalledWith(1);
    });

    it('AC-028: a finger beside the gliding content (on the neighbour, which takes no touch) swipes', () => {
      heldAnimations.on = true;
      const { onStep } = renderDays();
      hold(screen.getByText('Tag 1'), HALF);
      mouse(screen.getByText('Tag 1'), 'mouseup', 105, 300);
      // The finger lands where the content stood: on the area that stays, not on what moves.
      let moving: HTMLElement | null = screen.getByText('Tag 1');
      while (moving && !moving.style.transform) moving = moving.parentElement;
      const area = moving?.parentElement;
      if (!area) throw new Error('no swipe area');
      hold(area, HALF);
      expect(onStep).toHaveBeenCalledTimes(1);
    });

    it('AC-028: a finger on the gliding content lands on the area, which stays when the new page replaces the content', () => {
      // A touch keeps its first target: a target the new page unmounts gets the rest of the
      // touch in the browser, out of the document, and the release never arrives (a calendar
      // week grid swiped from an entry of the week before lost the swipe).
      heldAnimations.on = true;
      const { rerender, days } = renderDays();
      const moving = (text: string) => {
        let node: HTMLElement | null = screen.getByText(text);
        while (node && !node.style.transform) node = node.parentElement;
        if (!node) throw new Error('no moving content');
        return node;
      };
      const touchable = (node: HTMLElement) => getComputedStyle(node).pointerEvents !== 'none';
      expect(touchable(moving('Tag 1'))).toBe(true);
      hold(screen.getByText('Tag 1'), HALF);
      mouse(screen.getByText('Tag 1'), 'mouseup', 105, 300);
      expect(touchable(moving('Tag 1'))).toBe(false);
      rerender(days('Tag 2'));
      expect(touchable(moving('Tag 2'))).toBe(true);
    });

    it('AC-029: on a page another one replaces, quick swipes move along its neighbours, then open the last', () => {
      heldAnimations.on = true;
      const onStep = vi.fn();
      const preview = vi.fn((step: number) => <Text>{`Rezept ${step}`}</Text>);
      render(
        <TabSwipeArea swipe={{ index: 0, count: 5, key: 'A', replaces: true, onStep, preview }}>
          <Text>Rezept A</Text>
        </TabSwipeArea>,
      );
      hold(screen.getByText('Rezept A'), HALF);
      mouse(screen.getByText('Rezept A'), 'mouseup', 105, 300);
      // The one after is drawn while the first glides in.
      expect(preview).toHaveBeenCalledWith(2);
      hold(screen.getByText('Rezept A'), HALF);
      // Opening the next page now would take it from under the finger.
      expect(onStep).not.toHaveBeenCalled();
      mouse(screen.getByText('Rezept A'), 'mouseup', 105, 300);
      expect(onStep).not.toHaveBeenCalled();
      // Standing still, with no finger on it: the second recipe after A opens.
      finishAnimations();
      expect(onStep).toHaveBeenCalledTimes(1);
      expect(onStep).toHaveBeenCalledWith(2);
    });

    it('AC-028: a release before the new page shows is decided once it shows', () => {
      heldAnimations.on = true;
      const { onStep, rerender, days } = renderDays();
      hold(screen.getByText('Tag 1'), HALF);
      mouse(screen.getByText('Tag 1'), 'mouseup', 105, 300);
      hold(screen.getByText('Tag 1'), HALF);
      mouse(screen.getByText('Tag 1'), 'mouseup', 105, 300);
      // The first page is reported, its day not drawn yet: the second swipe waits for it.
      expect(onStep).toHaveBeenCalledTimes(1);
      rerender(days('Tag 2'));
      finishAnimations();
      expect(onStep).toHaveBeenCalledTimes(2);
      rerender(days('Tag 3'));
      rerender(days('Tag 3'));
      expect(shift(screen.getByText('Tag 3'))).toBe(0);
    });
  });

  it('spec 0236, AC-001, AC-003: the way after the release is handed over whole, with what follows it', () => {
    const onStep = vi.fn();
    const line: GlidePart = { node: () => null, style: () => ({}) };
    const shared = (value: number) => makeShared(value) as unknown as SharedValue<number>;
    const motion = {
      offset: shared(0),
      width: shared(390),
      index: shared(0),
      parts: new Set([line]),
    };
    render(
      <TabSwipeArea
        swipe={{ index: 0, count: 2, onStep, preview: () => <Text>Danach</Text> }}
        motion={motion}
      >
        <Text>Davor</Text>
      </TabSwipeArea>,
    );
    swipeGlides.length = 0;
    const content = screen.getByText('Davor');
    hold(content, HALF);
    const released = motion.offset.get();
    expect(released).toBeLessThan(0);
    mouse(content, 'mouseup', 105, 300);
    expect(swipeGlides).toHaveLength(1);
    const [{ path, parts }] = swipeGlides as [(typeof swipeGlides)[number]];
    expect(path.at(0)).toBe(released);
    expect(path.at(path.duration)).toBe(-390);
    expect(parts).toHaveLength(2);
    expect(parts[0]?.node()?.contains(content)).toBe(true);
    expect(parts[0]?.style(-40)).toEqual({ transform: 'translateX(-40px)' });
    expect(parts[1]).toBe(line);
    expect(onStep).toHaveBeenCalledWith(1);
  });

  it('AC-015: with reduced motion nothing slides, so no neighbour is drawn', () => {
    reducedMotion.value = true;
    const { preview, onStep, content } = renderPreview();
    vi.useFakeTimers();
    hold(content, HALF);
    expect(preview).not.toHaveBeenCalled();
    mouse(content, 'mouseup', 105, 300);
    act(() => {
      vi.advanceTimersByTime(120);
    });
    expect(onStep).toHaveBeenCalledWith(1);
  });

  it('AC-015: a page that arrives anew after the swipe shows at once, in the frame of the one before', () => {
    const onStep = vi.fn();
    const page = (tab: 'recipes' | 'restaurants') => (
      <Screen
        key={tab}
        header={<ScreenHeader title="Essen" />}
        tabSwipe={{
          index: tab === 'recipes' ? 0 : 1,
          count: 2,
          onStep,
          preview: () => <Text>Coccodrillo</Text>,
        }}
      >
        <Text>{tab === 'recipes' ? 'Apfelkuchen' : 'AMRIT'}</Text>
      </Screen>
    );
    const hidden = (text: string) => {
      for (let node = screen.getByText(text).parentElement; node; node = node.parentElement) {
        if (node.style.opacity === '0') return true;
      }
      return false;
    };
    // The header's size as the browser reports it to react-native-web's onLayout (spec 0086: the
    // whole of it is measured around bar and big part).
    const measureHeader = () => {
      let node: HTMLElement | null = screen.getByTestId('screen-chrome');
      while (node && !(node as LayoutNode).__reactLayoutHandler) node = node.parentElement;
      act(() => {
        (node as LayoutNode).__reactLayoutHandler?.({
          nativeEvent: { layout: { x: 0, y: 0, width: 390, height: 120 } },
        });
      });
    };
    const { rerender } = render(page('recipes'));
    measureHeader();
    expect(hidden('Apfelkuchen')).toBe(false);
    hold(screen.getByText('Apfelkuchen'), HALF);
    mouse(screen.getByText('Apfelkuchen'), 'mouseup', 105, 300);
    expect(onStep).toHaveBeenCalledWith(1);
    // A new page (Essen swaps the whole Screen): nothing measured yet, it shows all the same.
    rerender(page('restaurants'));
    expect(hidden('AMRIT')).toBe(false);
  });

  it('AC-015: the neighbour page shows only its content, without header and toolbar', () => {
    const onStep = vi.fn();
    render(
      <TabSwipeArea
        swipe={{
          index: 0,
          count: 2,
          onStep,
          preview: () => (
            <Screen
              testID="restaurants-screen"
              header={<ScreenHeader title="Essen" />}
              toolbar={<Text>Restaurants suchen</Text>}
            >
              <Text>Coccodrillo</Text>
            </Screen>
          ),
        }}
      >
        <Button label="Rezepte-Liste" onPress={() => undefined} />
      </TabSwipeArea>,
    );
    hold(screen.getByRole('button', { name: 'Rezepte-Liste' }), HALF);
    expect(screen.getByText('Coccodrillo')).toBeTruthy();
    expect(screen.queryByText('Restaurants suchen')).toBeNull();
    expect(screen.queryByText('Essen')).toBeNull();
    // Only one page of that name: the real one comes after the swipe.
    expect(screen.queryByTestId('restaurants-screen')).toBeNull();
  });

  describe('spec 0087: the search and filter row belongs to its view', () => {
    // The size the browser reports to react-native-web's onLayout for the view around `text`.
    const measure = (text: string, height: number) => {
      let node: HTMLElement | null =
        text === 'Erleben' ? screen.getByTestId('screen-chrome') : screen.getByText(text);
      while (node && !(node as LayoutNode).__reactLayoutHandler) node = node.parentElement;
      act(() => {
        (node as LayoutNode).__reactLayoutHandler?.({
          nativeEvent: { layout: { x: 0, y: 0, width: 390, height } },
        });
      });
      return node!;
    };
    /** The nearest view around `text` that a style sets `prop` on, skipping `skip` of them. */
    const styled = (text: string, prop: 'top' | 'paddingTop', skip = 0): string | undefined => {
      let left = skip;
      for (let node = screen.getByText(text).parentElement; node; node = node.parentElement) {
        if (node.style[prop] && left-- === 0) return node.style[prop];
      }
      return undefined;
    };
    // Where the neighbour's list starts in its scroll area (the page's content has 8 px of its own).
    const inset = (text: string) => styled(text, 'paddingTop', 1);
    // A list that starts at its remembered place `y` and tells its page so (InfiniteList).
    function Starts(props: { y: number }) {
      const page = useContext(PageScrollContext);
      useLayoutEffect(() => page?.onStart?.(props.y), [page, props.y]);
      return <Text>Coccodrillo</Text>;
    }
    function renderErleben(options: {
      neighbourToolbar?: boolean;
      toolbarSwipes?: boolean;
      neighbourStarts?: number;
    }) {
      const onStep = vi.fn();
      const swipes = options.toolbarSwipes ?? true;
      render(
        <Screen
          header={<ScreenHeader title="Erleben" />}
          toolbar={<Text>Rezepte suchen</Text>}
          toolbarSwipes={swipes}
          tabSwipe={{
            index: 0,
            count: 2,
            onStep,
            preview: () => (
              <Screen
                header={<ScreenHeader title="Erleben" />}
                toolbar={
                  options.neighbourToolbar === false ? undefined : <Text>Restaurants suchen</Text>
                }
                toolbarSwipes={swipes}
                scroll={options.neighbourStarts === undefined ? undefined : false}
              >
                {options.neighbourStarts === undefined ? (
                  <Text>Coccodrillo</Text>
                ) : (
                  <Starts y={options.neighbourStarts} />
                )}
              </Screen>
            ),
          }}
        >
          <Text>Apfelkuchen</Text>
        </Screen>,
      );
      measure('Erleben', 120);
      measure('Rezepte suchen', 50);
      return { onStep };
    }

    it('AC-001: held half way, the row slides with the list and the neighbour shows its own under the header', () => {
      renderErleben({});
      hold(screen.getByText('Apfelkuchen'), HALF);
      const next = neighbour()!;
      expect(next.textContent).toContain('Restaurants suchen');
      // The row moved with the list, by as much.
      expect(shift(screen.getByText('Apfelkuchen'))).toBeLessThan(0);
      expect(shift(screen.getByText('Rezepte suchen'))).toBe(
        shift(screen.getByText('Apfelkuchen')),
      );
      expect(styled('Restaurants suchen', 'top')).toBe('120px');
      // Its list starts below its own row: header 120 + row 50.
      expect(inset('Coccodrillo')).toBe('170px');
      measure('Restaurants suchen', 90);
      expect(inset('Coccodrillo')).toBe('210px');
    });

    it('spec 0089, AC-023: a neighbour that starts at its remembered place shows its row slid away, as it will stand', () => {
      renderErleben({ neighbourStarts: 400 });
      hold(screen.getByText('Apfelkuchen'), HALF);
      const row = measure('Restaurants suchen', 90);
      let moved: HTMLElement | null = row;
      while (moved && !moved.style.transform) moved = moved.parentElement;
      expect(moved?.style.transform).toBe('translateY(-90px)');
    });

    it('spec 0089, AC-023: the page that mounts anew for it starts where the neighbour showed its list', () => {
      const { onStep } = renderErleben({ neighbourStarts: 400 });
      hold(screen.getByText('Apfelkuchen'), HALF);
      measure('Restaurants suchen', 90);
      mouse(screen.getByText('Apfelkuchen'), 'mouseup', 105, 300);
      expect(onStep).toHaveBeenCalledWith(1);
      expect(arrivingChrome()).toMatchObject({ toolbar: 90, start: 400 });
    });

    it('spec 0089, AC-024: a toolbar that stays (Haushalt) glides on release to where the target list starts', () => {
      vi.useFakeTimers();
      heldAnimations.on = true;
      renderErleben({ toolbarSwipes: false, neighbourStarts: 400 });
      hold(screen.getByText('Apfelkuchen'), HALF);
      mouse(screen.getByText('Apfelkuchen'), 'mouseup', 105, 300);
      act(() => {
        vi.advanceTimersByTime(400);
      });
      let toolbar: HTMLElement | null = screen.getByText('Rezepte suchen');
      while (toolbar && !toolbar.style.transform) toolbar = toolbar.parentElement;
      expect(toolbar?.style.transform).toBe('translateY(-50px)');
    });

    it('AC-003: a neighbour without a row (no entries yet) starts its list right below the header', () => {
      renderErleben({ neighbourToolbar: false });
      hold(screen.getByText('Apfelkuchen'), HALF);
      expect(inset('Coccodrillo')).toBe('120px');
    });

    it('AC-004: the page arriving after the swipe starts with the height of the neighbour’s row', () => {
      const { onStep } = renderErleben({});
      hold(screen.getByText('Apfelkuchen'), HALF);
      measure('Restaurants suchen', 90);
      mouse(screen.getByText('Apfelkuchen'), 'mouseup', 105, 300);
      expect(onStep).toHaveBeenCalledWith(1);
      expect(arrivingChrome()).toEqual({ expanded: 120, narrow: undefined, toolbar: 90 });
    });

    it('spec 0071, AC-012: without `toolbarSwipes` (the overview) the row stays and the neighbour shows none', () => {
      renderErleben({ toolbarSwipes: false });
      hold(screen.getByText('Apfelkuchen'), HALF);
      expect(shift(screen.getByText('Rezepte suchen'))).toBe(0);
      expect(screen.queryByText('Restaurants suchen')).toBeNull();
      expect(inset('Coccodrillo')).toBe('170px');
    });
  });
});

describe('spec 0089: the target is known when the finger lets go', () => {
  function hold(target: Element, points: [number, number][]) {
    const [first, ...rest] = points;
    mouse(target, 'mousedown', first![0], first![1]);
    for (const [x, y] of rest) mouse(target, 'mousemove', x, y);
  }
  const HALF: [number, number][] = [
    [300, 300],
    [280, 300],
    [240, 300],
    [190, 300],
    [150, 300],
    [105, 300],
  ];
  // A second finger that takes the gliding content and pushes it back to the right.
  const BACK: [number, number][] = [
    [105, 300],
    [125, 300],
    [165, 300],
    [215, 300],
    [260, 300],
    [300, 300],
  ];
  function renderDays() {
    const onStep = vi.fn();
    const onCommit = vi.fn();
    const preview = (step: number) => <Text>{step === 1 ? 'Danach' : 'Davor'}</Text>;
    const days = (key: string) => (
      <TabSwipeArea swipe={{ index: 1, count: 3, key, onStep, onCommit, preview }}>
        <Text>{key}</Text>
      </TabSwipeArea>
    );
    const view = render(days('Tag 1'));
    return { ...view, onStep, onCommit, days };
  }

  it('AC-001: a released swipe names its target at once, before the content stands', () => {
    heldAnimations.on = true;
    const { onStep, onCommit } = renderDays();
    hold(screen.getByText('Tag 1'), HALF);
    expect(onCommit).not.toHaveBeenCalled();
    mouse(screen.getByText('Tag 1'), 'mouseup', 105, 300);
    expect(onCommit).toHaveBeenCalledTimes(1);
    expect(onCommit).toHaveBeenCalledWith(1);
    expect(onStep).not.toHaveBeenCalled();
    finishAnimations();
    expect(onStep).toHaveBeenCalledWith(1);
  });

  it('AC-003: a swipe that springs back names no target', () => {
    const { onCommit } = renderDays();
    drag(screen.getByText('Tag 1'), [
      [300, 300],
      [285, 300],
      [270, 300],
    ]);
    expect(onCommit).not.toHaveBeenCalled();
  });

  it('AC-004: caught while gliding and swiped back, the first tab is the target again', () => {
    heldAnimations.on = true;
    const { onCommit, onStep, rerender, days } = renderDays();
    hold(screen.getByText('Tag 1'), HALF);
    mouse(screen.getByText('Tag 1'), 'mouseup', 105, 300);
    expect(onCommit).toHaveBeenLastCalledWith(1);
    hold(screen.getByText('Tag 1'), BACK);
    expect(onStep).toHaveBeenCalledWith(1);
    rerender(days('Tag 2'));
    mouse(screen.getByText('Tag 2'), 'mouseup', 300, 300);
    expect(onCommit).toHaveBeenLastCalledWith(-1);
  });

  it('the tab did not change after all: the target is taken back', () => {
    vi.useFakeTimers();
    const { onCommit } = renderDays();
    drag(screen.getByText('Tag 1'), LEFT);
    expect(onCommit).toHaveBeenLastCalledWith(1);
    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(onCommit).toHaveBeenLastCalledWith(0);
  });

  it('AC-021: with reduced motion the old content dims first, then the new tab is drawn dim and brightens', () => {
    vi.useFakeTimers();
    reducedMotion.value = true;
    const { onStep, onCommit, rerender, days } = renderDays();
    // As painted: the opacities of all views around the content multiplied.
    const dim = () => {
      let seen = 1;
      for (let node = screen.queryByText(/^Tag/)?.parentElement; node; node = node.parentElement) {
        if (node.style.opacity) seen *= Number(node.style.opacity);
      }
      return seen;
    };
    drag(screen.getByText('Tag 1'), LEFT);
    expect(onCommit).toHaveBeenCalledWith(1);
    expect(onStep).not.toHaveBeenCalled();
    expect(dim()).toBe(0.35);
    act(() => {
      vi.advanceTimersByTime(120);
    });
    expect(onStep).toHaveBeenCalledWith(1);
    rerender(days('Tag 2'));
    // Drawn at the dim, never empty, and brightening a frame later.
    expect(dim()).toBe(0.35);
    act(() => {
      vi.advanceTimersByTime(100);
    });
    expect(dim()).toBe(1);
  });

  it('spec 0115, AC-001 (R-01): with reduced motion the new tab always ends at full strength, also when another area took the arrival', () => {
    vi.useFakeTimers();
    reducedMotion.value = true;
    const onStep = vi.fn();
    // The overview: another area (the Tagesleiste's) changes with the day and comes first.
    const page = (day: string, week: string) => (
      <>
        <TabSwipeArea swipe={{ index: 1, count: 3, key: week, onStep: () => undefined }}>
          <Text>{week}</Text>
        </TabSwipeArea>
        <TabSwipeArea swipe={{ index: 1, count: 3, key: day, onStep }}>
          <Text>{`Tag ${day}`}</Text>
        </TabSwipeArea>
      </>
    );
    const seen = () => {
      let opacity = 1;
      for (let node = screen.getByText(/^Tag /).parentElement; node; node = node.parentElement) {
        if (node.style.opacity) opacity *= Number(node.style.opacity);
      }
      return opacity;
    };
    const { rerender } = render(page('Sa', 'W1'));
    drag(screen.getByText('Tag Sa'), LEFT);
    act(() => {
      vi.advanceTimersByTime(120);
    });
    expect(onStep).toHaveBeenCalledWith(1);
    rerender(page('So', 'W2'));
    act(() => {
      vi.advanceTimersByTime(500);
    });
    expect(seen()).toBe(1);
  });

  it('spec 0115, AC-002 (R-01): with reduced motion a new tab that took long to draw still brightens', () => {
    vi.useFakeTimers();
    reducedMotion.value = true;
    const { onStep, rerender, days } = renderDays();
    const seen = () => {
      let opacity = 1;
      for (let node = screen.getByText(/^Tag /).parentElement; node; node = node.parentElement) {
        if (node.style.opacity) opacity *= Number(node.style.opacity);
      }
      return opacity;
    };
    drag(screen.getByText('Tag 1'), LEFT);
    act(() => {
      vi.advanceTimersByTime(120);
    });
    expect(onStep).toHaveBeenCalledWith(1);
    // Drawing the new day took longer than the arrival waits (a slow phone).
    vi.setSystemTime(Date.now() + 1500);
    rerender(days('Tag 2'));
    act(() => {
      vi.advanceTimersByTime(1500);
    });
    expect(seen()).toBe(1);
  });

  it('AC-026 (N-02): swiped on and tapped back, the view tabs mark the shown tab', () => {
    heldAnimations.on = true;
    const options = [
      { value: 'rezepte', label: 'Rezepte' },
      { value: 'restaurants', label: 'Restaurants' },
    ] as const;
    const page = (value: 'rezepte' | 'restaurants') => (
      <Screen
        header={<ScreenHeader title="Erleben" />}
        tabs={
          <ViewTabs
            options={[...options]}
            value={value}
            onChange={() => undefined}
            label="Ansicht"
            testID="tabs"
          />
        }
        tabSwipe={tabSwipe(
          [...options],
          value,
          () => undefined,
          () => (
            <Text>Coccodrillo</Text>
          ),
        )}
      >
        <Text>{value}</Text>
      </Screen>
    );
    const marked = (value: string) =>
      within(screen.getByTestId(`tabs-${value}`)).queryByTestId('tabs-line') !== null;
    const { rerender } = render(page('rezepte'));
    hold(screen.getByText('rezepte'), HALF);
    mouse(screen.getByText('rezepte'), 'mouseup', 105, 300);
    finishAnimations();
    rerender(page('restaurants'));
    rerender(page('rezepte'));
    expect(marked('rezepte')).toBe(true);
    expect(marked('restaurants')).toBe(false);
  });

  it('AC-008: the view tabs of a page mark the target when the finger lets go', () => {
    heldAnimations.on = true;
    const options = [
      { value: 'rezepte', label: 'Rezepte' },
      { value: 'restaurants', label: 'Restaurants' },
    ] as const;
    const onChange = vi.fn();
    render(
      <Screen
        header={<ScreenHeader title="Erleben" />}
        tabs={
          <ViewTabs
            options={[...options]}
            value="rezepte"
            onChange={onChange}
            label="Ansicht"
            testID="tabs"
          />
        }
        tabSwipe={tabSwipe([...options], 'rezepte', onChange, () => (
          <Text>Coccodrillo</Text>
        ))}
      >
        <Text>Apfelkuchen</Text>
      </Screen>,
    );
    const marked = (value: string) =>
      within(screen.getByTestId(`tabs-${value}`)).queryByTestId('tabs-line') !== null;
    expect(marked('rezepte')).toBe(true);
    hold(screen.getByText('Apfelkuchen'), HALF);
    expect(marked('restaurants')).toBe(false);
    mouse(screen.getByText('Apfelkuchen'), 'mouseup', 105, 300);
    expect(marked('restaurants')).toBe(true);
    expect(marked('rezepte')).toBe(false);
    expect(onChange).not.toHaveBeenCalled();
    finishAnimations();
    expect(onChange).toHaveBeenCalledWith('restaurants');
  });

  it('AC-015 (Enrico, 05.12.): a list reached by a swipe stands at its remembered place from its first frame', () => {
    const list = () => (
      <InfiniteList
        testID="list"
        data={Array.from({ length: 60 }, (_, index) => ({ id: `r${index}` }))}
        keyExtractor={(row) => row.id}
        renderItem={(row) => <Text>{row.id}</Text>}
        restoreKey="spec-0089-rezepte"
      />
    );
    const first = render(list());
    const scroller = screen.getByTestId('list');
    scroller.scrollTop = 500;
    act(() => {
      fireEvent.scroll(scroller);
    });
    first.unmount();

    const onStep = vi.fn();
    const area = (tab: string, content: ReactNode) => (
      <TabSwipeArea swipe={{ index: tab === 'restaurants' ? 1 : 0, count: 2, key: tab, onStep }}>
        {content}
      </TabSwipeArea>
    );
    const { rerender } = render(area('restaurants', <Text>Coccodrillo</Text>));
    drag(screen.getByText('Coccodrillo'), RIGHT);
    expect(onStep).toHaveBeenCalledWith(-1);
    rerender(area('rezepte', list()));
    expect(screen.getByTestId('list').scrollTop).toBe(500);
  });
});
