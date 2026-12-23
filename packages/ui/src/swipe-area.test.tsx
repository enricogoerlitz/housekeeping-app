import { act, fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { Text } from 'react-native';

import { finishAnimations, heldAnimations } from '../test/mocks/reanimated';
import { Button, Stars } from './controls';
import { SwipeArea } from './swipe-area';

// react-native-web builds PanResponder's gestures from mouse events on the document; the time
// stamps drive its velocity, so each event gets its own.
let stamp = 1000;
function mouse(target: Element, type: 'mousedown' | 'mousemove' | 'mouseup', x: number, y = 100) {
  stamp += 50;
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

/** Presses at the first point, moves through the others and lets go at the last one. */
function drag(target: Element, points: [number, number][]) {
  const [first, ...rest] = points;
  mouse(target, 'mousedown', first![0], first![1]);
  for (const [x, y] of rest) mouse(target, 'mousemove', x, y);
  const last = points[points.length - 1]!;
  mouse(target, 'mouseup', last[0], last[1]);
}

function renderArea(props: { enabled?: boolean } = {}) {
  const onSwipe = vi.fn();
  const onPress = vi.fn();
  render(
    <SwipeArea onSwipe={onSwipe} testID="area" {...props}>
      <Button label="Heute" onPress={onPress} />
    </SwipeArea>,
  );
  return { onSwipe, onPress, area: screen.getByRole('button', { name: 'Heute' }) };
}

describe('SwipeArea (spec 0016, REQ-006)', () => {
  it('a swipe to the left goes to the next item', () => {
    const { onSwipe, area } = renderArea();
    drag(area, [
      [300, 100],
      [285, 100],
      [200, 102],
      [150, 102],
    ]);
    expect(onSwipe).toHaveBeenCalledTimes(1);
    expect(onSwipe).toHaveBeenCalledWith(1);
  });

  it('a swipe to the right goes to the previous item, every swipe counts', () => {
    const { onSwipe, area } = renderArea();
    const right: [number, number][] = [
      [100, 100],
      [115, 100],
      [200, 100],
    ];
    drag(area, right);
    drag(area, right);
    expect(onSwipe.mock.calls).toEqual([[-1], [-1]]);
  });

  it('a short sideways move is no swipe', () => {
    const { onSwipe, area } = renderArea();
    drag(area, [
      [100, 100],
      [112, 100],
      [120, 100],
    ]);
    expect(onSwipe).not.toHaveBeenCalled();
  });

  it('a vertical move stays a scroll', () => {
    const { onSwipe, area } = renderArea();
    drag(area, [
      [100, 100],
      [105, 140],
      [180, 240],
    ]);
    expect(onSwipe).not.toHaveBeenCalled();
  });

  it('disabled while something else owns the finger', () => {
    const { onSwipe, area } = renderArea({ enabled: false });
    drag(area, [
      [300, 100],
      [285, 100],
      [150, 100],
    ]);
    expect(onSwipe).not.toHaveBeenCalled();
  });

  it('taps on its children keep working', () => {
    const { onPress, onSwipe, area } = renderArea();
    fireEvent.click(area);
    expect(onPress).toHaveBeenCalledTimes(1);
    expect(onSwipe).not.toHaveBeenCalled();
    expect(screen.getByTestId('area')).toBeTruthy();
  });

  it('a mouse swipe that ends on the button it started on does not press it', async () => {
    // Since the content follows the finger (spec 0090, REQ-009) the button under the pointer
    // travels with it, so the browser's click after the release lands on it: in the day window a
    // swipe from Sa went to Fr and then chose Sa.
    // The fake clock gives the release's timer (spec 0198, C11-05).
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const { onPress, onSwipe, area } = renderArea();
    drag(area, [
      [300, 100],
      [285, 100],
      [200, 102],
      [150, 102],
    ]);
    fireEvent.click(area);
    expect(onSwipe).toHaveBeenCalledWith(1);
    expect(onPress).not.toHaveBeenCalled();
    // The next tap is a tap again.
    act(() => vi.advanceTimersByTime(0));
    vi.useRealTimers();
    fireEvent.click(area);
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it('AC-012 (spec 0034): a swipe in a row that scrolls sideways scrolls the row, not the item', () => {
    const onSwipe = vi.fn();
    render(
      <SwipeArea onSwipe={onSwipe}>
        <Text testID="row" style={{ overflowX: 'auto' } as object}>
          Essen des Tages
        </Text>
      </SwipeArea>,
    );
    const row = screen.getByTestId('row');
    Object.defineProperty(row, 'scrollWidth', { configurable: true, value: 800 });
    Object.defineProperty(row, 'clientWidth', { configurable: true, value: 390 });
    drag(row, [
      [300, 100],
      [285, 100],
      [150, 100],
    ]);
    expect(onSwipe).not.toHaveBeenCalled();
  });

  it('spec 0079: dragging along the stars rates and never changes the item', () => {
    const onSwipe = vi.fn();
    const onChange = vi.fn();
    render(
      <SwipeArea onSwipe={onSwipe}>
        <Stars value={0} onChange={onChange} label="Deine Bewertung" testID="stars" />
      </SwipeArea>,
    );
    drag(screen.getByTestId('stars-1'), [
      [10, 100],
      [40, 100],
      [90, 100],
    ]);
    expect(onSwipe).not.toHaveBeenCalled();
    expect(onChange).toHaveBeenCalledTimes(1);
  });
});

describe('SwipeArea follows the finger (spec 0090, REQ-009)', () => {
  const content = () => screen.getByTestId('area-content');

  it('AC-018: the content stands where the finger has moved it', () => {
    const { area } = renderArea();
    mouse(area, 'mousedown', 300);
    mouse(area, 'mousemove', 285);
    mouse(area, 'mousemove', 220);
    // From where the swipe was taken (at 285): 65 px with the finger.
    expect(content().style.transform).toMatch(/translateX\(-65px\)/);
    mouse(area, 'mouseup', 220);
  });

  it('AC-019, AC-032 (Runde 2): let go after a swipe, the item changes at once and the old one slides on beside it, like pages', () => {
    const { onSwipe, area } = renderArea();
    heldAnimations.on = true;
    try {
      drag(area, [
        [300, 100],
        [285, 100],
        [150, 100],
      ]);
      // No empty moment: the next item is there at once …
      expect(onSwipe).toHaveBeenCalledWith(1);
      // … while a still copy of the old one carries the finger's way on.
      const leaving = document.querySelector('[data-swipe-leaving]');
      expect(leaving).not.toBeNull();
      expect(leaving?.hasAttribute('inert')).toBe(true);
      act(() => finishAnimations());
      expect(document.querySelector('[data-swipe-leaving]')).toBeNull();
      expect(content().style.transform).toMatch(/translateX\(0px\)/);
    } finally {
      heldAnimations.on = false;
    }
  });

  it('AC-020: a short move springs back and keeps the item', () => {
    const { onSwipe, area } = renderArea();
    drag(area, [
      [100, 100],
      [112, 100],
      [120, 100],
    ]);
    expect(onSwipe).not.toHaveBeenCalled();
    expect(content().style.transform).toMatch(/translateX\(0px\)/);
  });

  it('AC-020: at the last item a swipe further only gives a little and springs back', () => {
    const onSwipe = vi.fn();
    render(
      <SwipeArea onSwipe={onSwipe} canSwipe={(step) => step < 0} testID="area">
        <Button label="Schritt 3" onPress={() => undefined} />
      </SwipeArea>,
    );
    const area = screen.getByRole('button', { name: 'Schritt 3' });
    mouse(area, 'mousedown', 300);
    mouse(area, 'mousemove', 285);
    mouse(area, 'mousemove', 150);
    const moved = Number(/translateX\((-?[\d.]+)px\)/.exec(content().style.transform)?.[1]);
    expect(moved).toBeLessThan(0);
    expect(moved).toBeGreaterThan(-60);
    mouse(area, 'mouseup', 150);
    expect(onSwipe).not.toHaveBeenCalled();
  });
});

describe('SwipeArea with its neighbours beside it (spec 0116, REQ-012, R-07)', () => {
  const content = () => screen.getByTestId('area-content');
  const offset = () => Number(/translateX\((-?[\d.]+)px\)/.exec(content().style.transform)?.[1]);

  function Pages(props: { onSwipe: (step: 1 | -1) => void; page: number }) {
    return (
      <SwipeArea
        onSwipe={props.onSwipe}
        neighbours={{
          page: props.page,
          render: (step) => <Text>{`Tag ${props.page + step}`}</Text>,
        }}
        header={<Text>Wochenleiste</Text>}
        testID="area"
      >
        <Button label={`Tag ${props.page}`} onPress={() => undefined} />
      </SwipeArea>
    );
  }

  it('spec 0116 AC-018: while the finger moves the day, the next day stands beside it', () => {
    render(<Pages onSwipe={vi.fn()} page={5} />);
    const area = screen.getByRole('button', { name: 'Tag 5' });
    mouse(area, 'mousedown', 300);
    mouse(area, 'mousemove', 285);
    mouse(area, 'mousemove', 220);
    const next = screen.getByTestId('area-next');
    expect(next.textContent).toBe('Tag 6');
    expect(next.getAttribute('aria-hidden')).toBe('true');
    expect(next.hasAttribute('inert')).toBe(true);
    expect(screen.getByTestId('area-prev').textContent).toBe('Tag 4');
    mouse(area, 'mouseup', 220);
  });

  it('spec 0116 AC-019: let go, the day and its neighbour glide on together; the day changes where the neighbour stands', () => {
    const onSwipe = vi.fn();
    const { rerender } = render(<Pages onSwipe={onSwipe} page={5} />);
    heldAnimations.on = true;
    try {
      drag(screen.getByRole('button', { name: 'Tag 5' }), [
        [300, 100],
        [285, 100],
        [150, 100],
      ]);
      // No new day under the gliding pages: the old one and its neighbour move on together.
      expect(onSwipe).not.toHaveBeenCalled();
      expect(document.querySelector('[data-swipe-leaving]')).toBeNull();
      act(() => finishAnimations());
      expect(onSwipe).toHaveBeenCalledWith(1);
      // Until the new day is drawn, the neighbour keeps its place: the old day does not come back.
      expect(offset()).toBe(-(390 + 24));
      rerender(<Pages onSwipe={onSwipe} page={6} />);
      expect(offset()).toBe(0);
      expect(screen.getByRole('button', { name: 'Tag 6' })).toBeTruthy();
      expect(screen.queryByTestId('area-next')).toBeNull();
    } finally {
      heldAnimations.on = false;
    }
  });

  it('spec 0116 AC-020: the week strip above stands still while the day moves', () => {
    render(<Pages onSwipe={vi.fn()} page={5} />);
    const area = screen.getByRole('button', { name: 'Tag 5' });
    mouse(area, 'mousedown', 300);
    mouse(area, 'mousemove', 285);
    mouse(area, 'mousemove', 220);
    expect(content().contains(screen.getByText('Wochenleiste'))).toBe(false);
    mouse(area, 'mouseup', 220);
  });
});

describe('SwipeArea grows with the neighbour it brings (spec 0169, REQ-008, WN-08)', () => {
  const content = () => screen.getByTestId('area-content');
  // jsdom lays nothing out: step 5 is 100 high, step 6 200, step 4 50.
  const HEIGHTS: Record<string, number> = { 'Schritt 5': 100, 'Schritt 6': 200, 'Schritt 4': 50 };

  function Steps(props: { onSwipe: (step: 1 | -1) => void; page: number }) {
    return (
      <SwipeArea
        onSwipe={props.onSwipe}
        neighbours={{
          page: props.page,
          render: (step) => <Text>{`Schritt ${props.page + step}`}</Text>,
        }}
        testID="area"
      >
        <Button label={`Schritt ${props.page}`} onPress={() => undefined} />
      </SwipeArea>
    );
  }

  it('AC-018: half way to the longer step, the area stands half way between the two heights', () => {
    const height = vi
      .spyOn(HTMLElement.prototype, 'offsetHeight', 'get')
      .mockImplementation(function (this: HTMLElement) {
        const own = this.getAttribute('data-testid') === 'area-content';
        const text = own ? 'Schritt 5' : (this.textContent ?? '');
        return HEIGHTS[text] ?? 0;
      });
    try {
      render(<Steps onSwipe={vi.fn()} page={5} />);
      const area = screen.getByRole('button', { name: 'Schritt 5' });
      mouse(area, 'mousedown', 300);
      mouse(area, 'mousemove', 285);
      // Half the way to the neighbour, (390 + 24) / 2, from where the swipe took the finger.
      mouse(area, 'mousemove', 285 - 207);
      expect(content().style.height).toBe('150px');
      // What of the longer step does not fit yet is cut off, not laid over what stands below.
      expect(content().style.overflowY).toBe('clip');
      // Towards the shorter one it shrinks.
      mouse(area, 'mousemove', 285 + 207);
      expect(content().style.height).toBe('75px');
      mouse(area, 'mousemove', 300);
    } finally {
      height.mockRestore();
    }
  });

  it('spec 0186 AC-009 (N10-09): a neighbour that grows once drawn (its timer) is measured anew', () => {
    const heights = { ...HEIGHTS };
    const height = vi
      .spyOn(HTMLElement.prototype, 'offsetHeight', 'get')
      .mockImplementation(function (this: HTMLElement) {
        const own = this.getAttribute('data-testid') === 'area-content';
        const text = own ? 'Schritt 5' : (this.textContent ?? '');
        return heights[text] ?? 0;
      });
    try {
      render(<Steps onSwipe={vi.fn()} page={5} />);
      const area = screen.getByRole('button', { name: 'Schritt 5' });
      mouse(area, 'mousedown', 300);
      mouse(area, 'mousemove', 285);
      mouse(area, 'mousemove', 285 - 207);
      expect(content().style.height).toBe('150px');
      // Its timer chip came after the first picture: 60 higher.
      heights['Schritt 6'] = 260;
      mouse(area, 'mousemove', 285 - 207 - 1);
      expect(Number.parseFloat(content().style.height)).toBeGreaterThan(179);
      mouse(area, 'mousemove', 300);
    } finally {
      height.mockRestore();
    }
  });

  it('AC-019: once the new step stands, the area has its own height again', () => {
    const height = vi
      .spyOn(HTMLElement.prototype, 'offsetHeight', 'get')
      .mockImplementation(function (this: HTMLElement) {
        const own = this.getAttribute('data-testid') === 'area-content';
        const text = own ? 'Schritt 5' : (this.textContent ?? '');
        return HEIGHTS[text] ?? 0;
      });
    const onSwipe = vi.fn();
    const { rerender } = render(<Steps onSwipe={onSwipe} page={5} />);
    heldAnimations.on = true;
    try {
      drag(screen.getByRole('button', { name: 'Schritt 5' }), [
        [300, 100],
        [285, 100],
        [150, 100],
      ]);
      act(() => finishAnimations());
      expect(content().style.height).toBe('200px');
      rerender(<Steps onSwipe={onSwipe} page={6} />);
      expect(content().style.height).toBe('');
      expect(content().style.overflowY).toBe('');
      // A swipe that springs back leaves no height either.
      drag(screen.getByRole('button', { name: 'Schritt 6' }), [
        [300, 100],
        [290, 100],
        [280, 100],
      ]);
      act(() => finishAnimations());
      expect(content().style.height).toBe('');
    } finally {
      heldAnimations.on = false;
      height.mockRestore();
    }
  });
});
