import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { useContext, useLayoutEffect } from 'react';
import { Pressable } from 'react-native';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { safeArea } from '../test/mocks/safe-area';
import { keyboard } from '../test/setup';
import { Button } from './controls';
import { expectKeyboard } from './keyboard';
import { Text } from './primitives';
import {
  AsideInsetContext,
  ComposerBar,
  Fab,
  PageScrollContext,
  PageScrollControlContext,
  Screen,
  ScreenHeader,
  Sidebar,
  TabBar,
  useBottomInset,
  useLargeTitle,
  useStickyTop,
  type NavItem,
  type PageScrollControl,
} from './shell';
import { scrollShownToTop } from './scroll-top';
import { TabArrivalContext, TabSwipeMotionContext } from './tab-arrival';
import { TabPreviewContext } from './tab-preview';
import { AreaToneContext, ThemeProvider } from './theme-context';

/** The window size react-native-web reads (jsdom reports 0 × 0, a phone). */
function setWindow(width: number, height: number) {
  const root = document.documentElement;
  Object.defineProperty(root, 'clientWidth', { configurable: true, value: width });
  Object.defineProperty(root, 'clientHeight', { configurable: true, value: height });
  act(() => {
    window.dispatchEvent(new Event('resize'));
  });
}
const PHONE = [390, 844] as const;
const DESKTOP = [1280, 800] as const;

// onLayout in react-native-web comes from a ResizeObserver, which jsdom lacks: this one reports
// the size a test gives a view.
let reportResize: ((entries: { target: Element }[]) => void) | undefined;
const observed = new Set<Element>();
Object.defineProperty(globalThis, 'ResizeObserver', {
  configurable: true,
  value: class {
    constructor(callback: (entries: { target: Element }[]) => void) {
      reportResize = callback;
    }
    observe(node: Element) {
      observed.add(node);
    }
    unobserve(node: Element) {
      observed.delete(node);
    }
    disconnect() {}
  },
});
/** Gives the measured view around `inside` the height `height`. */
function layout(inside: Element, height: number) {
  let node: Element | null = inside;
  while (node && !observed.has(node)) node = node.parentElement;
  Object.defineProperty(node!, 'offsetWidth', { configurable: true, value: 390 });
  Object.defineProperty(node!, 'offsetHeight', { configurable: true, value: height });
  act(() => {
    reportResize?.([{ target: node! }]);
    vi.advanceTimersByTime(0);
  });
}

/** Measures the phone header: all of it (bar, big part, tabs), the bar and the big part. */
function measureChrome(chrome: number, bar: number) {
  layout(screen.getByTestId('screen-chrome'), chrome);
  layout(screen.getByTestId('screen-title-bar'), bar);
  const big = screen.queryByTestId('screen-title-big');
  if (big) layout(big, chrome - bar);
}

/** The element of the page's scroll area, which has the scroll handler. */
function scrollArea(inside: Element): HTMLElement {
  let node: HTMLElement | null = inside as HTMLElement;
  while (node) {
    const key = Object.keys(node).find((name) => name.startsWith('__reactProps$'));
    const props = key ? (node as unknown as Record<string, { onScroll?: unknown }>)[key] : null;
    if (typeof props?.onScroll === 'function') return node;
    node = node.parentElement;
  }
  throw new Error('no scroll area');
}
/** Scrolls to `y`; `rest` ms pass after it (from 150 a toolbar partly under the bar settles). */
function scrollTo(area: HTMLElement, y: number, rest = 200) {
  Object.defineProperty(area, 'scrollTop', { configurable: true, value: y });
  act(() => {
    fireEvent.scroll(area);
    vi.advanceTimersByTime(rest);
  });
}

const header = (
  <ScreenHeader
    title="Rezepte"
    kicker="Montag"
    subtitle="12 Rezepte"
    right={<Button label="Neu" onPress={() => undefined} />}
  />
);

beforeEach(() => {
  vi.useFakeTimers();
  setWindow(...PHONE);
});
afterEach(() => {
  vi.useRealTimers();
  setWindow(0, 0);
});

describe('useBottomInset (spec 0029, REQ-002)', () => {
  function Probe(props: { minimum?: number }) {
    return <Text testID="inset">{String(useBottomInset(props.minimum))}</Text>;
  }

  it('without a home bar: the minimum', () => {
    render(<Probe minimum={12} />);
    expect(screen.getByTestId('inset').textContent).toBe('12');
  });

  it('with a home bar: the safe area plus the gap above it', () => {
    safeArea.insets = { top: 47, right: 0, bottom: 34, left: 0 };
    render(<Probe minimum={12} />);
    expect(screen.getByTestId('inset').textContent).toBe('42');
  });
});

describe('Screen: compact header (spec 0067, UI review 27.11.)', () => {
  it('on a phone the header is the narrow bar while asked, the full one otherwise', () => {
    const page = (compact: boolean) => (
      <Screen header={header} compactHeader={compact}>
        <Text>Chat</Text>
      </Screen>
    );
    const { rerender } = render(page(true));
    expect(screen.queryByText('12 Rezepte')).toBeNull();
    expect(screen.queryByText('Montag')).toBeNull();
    // The small title stands in the bar from the start.
    expect(screen.getByTestId('screen-title-compact').textContent).toBe('Rezepte');
    rerender(page(false));
    expect(screen.getByText('12 Rezepte')).toBeTruthy();
  });

  it('spec 0086, AC-015: a chat keeps its subtitle in the narrow bar', () => {
    render(
      <Screen
        compactHeader
        header={<ScreenHeader title="Agent" subtitle="Gestern" subtitleStays onBack={() => {}} />}
      >
        <Text>Chat</Text>
      </Screen>,
    );
    const compact = screen.getByTestId('screen-title-compact');
    expect(compact.textContent).toContain('Agent');
    expect(compact.textContent).toContain('Gestern');
  });

  it('wider screens keep their header', () => {
    setWindow(...DESKTOP);
    render(
      <Screen header={header} compactHeader>
        <Text>Chat</Text>
      </Screen>,
    );
    expect(screen.getByText('12 Rezepte')).toBeTruthy();
  });
});

describe('Screen (spec 0005, REQ-002)', () => {
  it('spec 0057 AC-009: a tap on the active tab scrolls the shown page to the top', () => {
    const probe = measurable();
    try {
      render(
        <Screen testID="page">
          <Text>Inhalt</Text>
        </Screen>,
      );
      expect(scrollShownToTop(false)).toBe(1);
      expect(probe.calls).toHaveLength(1);
      expect(probe.calls[0]?.top).toBe(0);
    } finally {
      probe.restore();
    }
  });

  it.each([
    ['phone', PHONE],
    ['desktop', DESKTOP],
  ] as const)(
    'spec 0220, AC-006 (Y15-02): a focused row scrolls clear of the floating footer (%s)',
    (_name, [width, height]) => {
      setWindow(width, height);
      render(
        <Screen header={header} footerFloats footer={<Text>Was fehlt?</Text>}>
          <Text>Rotkohl</Text>
        </Screen>,
      );
      layout(screen.getByText('Was fehlt?'), 80);
      expect(scrollArea(screen.getByText('Rotkohl')).style.scrollPaddingBottom).toBe('92px');
    },
  );

  it('spec 0220, AC-006: without a floating footer the page keeps no such room', () => {
    render(
      <Screen header={header} footer={<Text>Fuß</Text>}>
        <Text>Inhalt</Text>
      </Screen>,
    );
    expect(scrollArea(screen.getByText('Inhalt')).style.scrollPaddingBottom).toBe('');
  });

  it('shows header, tabs, toolbar, content and footer', () => {
    render(
      <Screen
        testID="page"
        header={header}
        tabs={<Text>Tabs</Text>}
        toolbar={<Text>Suche</Text>}
        footer={<Text>Fuß</Text>}
      >
        <Text>Inhalt</Text>
      </Screen>,
    );
    const page = screen.getByTestId('page');
    for (const text of ['Tabs', 'Suche', 'Inhalt', 'Fuß', 'Montag', '12 Rezepte']) {
      expect(within(page).getByText(text)).toBeTruthy();
    }
    expect(within(page).getByRole('heading', { name: 'Rezepte' })).toBeTruthy();
  });

  /** Every element of the page painted in the page colour. */
  function pageFills(page: HTMLElement, rgb: string): HTMLElement[] {
    return [page, ...Array.from(page.querySelectorAll<HTMLElement>('div'))].filter(
      (element) => element.style.backgroundColor === rgb,
    );
  }

  it('spec 0058, AC-005, AC-007: "Wolke" paints its sky behind the page and the header', () => {
    render(
      <ThemeProvider themeId="wolke" mode="light">
        <Screen testID="page" header={header} toolbar={<Text>Suche</Text>}>
          <Text>Inhalt</Text>
        </Screen>
      </ThemeProvider>,
    );
    const fills = pageFills(screen.getByTestId('page'), 'rgb(242, 211, 219)');
    // The page, the toolbar and the header lying over the content on phones.
    expect(fills.length).toBeGreaterThanOrEqual(3);
    for (const fill of fills) {
      expect(fill.style.backgroundImage).toContain('gradient');
      // One sky in the size of the window, from the top: the header shows the piece behind it.
      expect(fill.style.backgroundSize).toBe(fills[0]?.style.backgroundSize);
    }
    expect(fills[0]?.style.backgroundSize).toBe('100% 844px');
  });

  it('spec 0058, AC-006: "Markthalle" has no picture behind the page', () => {
    render(
      <ThemeProvider themeId="markthalle" mode="light">
        <Screen testID="page" header={header}>
          <Text>Inhalt</Text>
        </Screen>
      </ThemeProvider>,
    );
    const page = screen.getByTestId('page');
    expect(pageFills(page, 'rgb(250, 246, 238)').length).toBeGreaterThanOrEqual(2);
    for (const element of [page, ...Array.from(page.querySelectorAll<HTMLElement>('div'))]) {
      expect(element.style.backgroundImage).toBe('');
    }
  });

  it('gives its area to the content (spec 0005, D4)', () => {
    function Area() {
      return <Text testID="tone">{useContext(AreaToneContext) ?? 'none'}</Text>;
    }
    setWindow(...DESKTOP);
    const { rerender } = render(
      <Screen tone="essen" header={header}>
        <Area />
      </Screen>,
    );
    expect(screen.getByTestId('tone').textContent).toBe('essen');
    setWindow(...PHONE);
    rerender(
      <Screen tone="essen" header={header}>
        <Area />
      </Screen>,
    );
    expect(screen.getByTestId('tone').textContent).toBe('essen');
  });

  it('phones: the content stays hidden until the header was measured, so nothing jumps', () => {
    render(
      <Screen header={header}>
        <Text>Inhalt</Text>
      </Screen>,
    );
    const area = scrollArea(screen.getByText('Inhalt'));
    expect(area.style.opacity).toBe('0');
    measureChrome(120, 60);
    expect(area.style.opacity).toBe('1');
  });

  it('spec 0089, AC-022: a page whose list starts at its remembered place shows the toolbar slid away, as after scrolling there', () => {
    function Starts(props: { y: number }) {
      const page = useContext(PageScrollContext);
      useLayoutEffect(() => page?.onStart?.(props.y), [page, props.y]);
      return <Text>Liste</Text>;
    }
    render(
      <Screen header={header} toolbar={<Text>Rezepte suchen</Text>} scroll={false}>
        <Starts y={300} />
      </Screen>,
    );
    measureChrome(120, 60);
    layout(screen.getByText('Rezepte suchen'), 50);
    // Under the bar: the big part (60) slid away, and the toolbar (50) behind it.
    expect(screen.getByTestId('screen-toolbar').style.transform).toBe('translateY(-110px)');
  });

  it('spec 0089, AC-017, AC-018: phones: header and toolbar are measured before the first frame, so the content and the toolbar stand in place at once', () => {
    const rect = vi
      .spyOn(HTMLElement.prototype, 'getBoundingClientRect')
      .mockImplementation(function (this: HTMLElement) {
        const id = this.dataset.testid;
        const height = id === 'screen-chrome' ? 120 : id === 'screen-toolbar' ? 50 : 0;
        return new DOMRect(0, 0, 390, height);
      });
    try {
      render(
        <Screen header={header} toolbar={<Text>Rezepte suchen</Text>}>
          <Text>Inhalt</Text>
        </Screen>,
      );
      const area = scrollArea(screen.getByText('Inhalt'));
      expect(area.style.opacity).toBe('1');
      expect((area.firstElementChild as HTMLElement).style.paddingTop).toBe('170px');
      expect(screen.getByTestId('screen-toolbar').style.top).toBe('120px');
    } finally {
      rect.mockRestore();
    }
  });

  it('wider screens: the content shows at once, without a header lying over it', () => {
    setWindow(...DESKTOP);
    render(
      <Screen header={header}>
        <Text>Inhalt</Text>
      </Screen>,
    );
    expect(scrollArea(screen.getByText('Inhalt')).style.opacity).toBe('1');
  });

  it('spec 0086, AC-005, AC-006: phones: the bar keeps its height, the big part slides with the scroll', () => {
    const page = () => (
      <Screen header={header}>
        <Text>Inhalt</Text>
      </Screen>
    );
    const view = render(page());
    const area = scrollArea(screen.getByText('Inhalt'));
    measureChrome(120, 60);
    // The scroll area starts below the bar; the big part lies over the content above it.
    expect(area.style.marginTop).toBe('60px');
    expect((area.firstElementChild as HTMLElement).style.paddingTop).toBe('60px');
    const big = screen.getByTestId('screen-title-big');
    for (const y of [1, 30, 59]) {
      scrollTo(area, y);
      view.rerender(page());
      expect(big.style.transform).toBe(`translateY(${-y}px)`);
    }
    scrollTo(area, 300);
    view.rerender(page());
    expect(big.style.transform).toBe('translateY(-60px)');
    // Nothing was taken away while scrolled: kicker, subtitle and the buttons stay.
    for (const text of ['Montag', '12 Rezepte']) expect(screen.getByText(text)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Neu' })).toBeTruthy();
    expect(area.style.marginTop).toBe('60px');
    scrollTo(area, 0);
    view.rerender(page());
    expect(big.style.transform).toBe('translateY(0px)');
  });

  it('spec 0086, AC-007, AC-008: phones: the small title blurs into the bar once the big one is under it', () => {
    render(
      <Screen header={header}>
        <Text>Inhalt</Text>
      </Screen>,
    );
    const area = scrollArea(screen.getByText('Inhalt'));
    measureChrome(120, 60);
    // The big title 40 high at the top of the big part: the small one comes at 28.
    layout(screen.getByTestId('screen-title'), 40);
    const compact = screen.getByTestId('screen-title-compact');
    const fade = () => compact.parentElement!.style;
    expect(fade().opacity).toBe('0');
    expect(fade().filter).toContain('blur');
    expect(compact.parentElement!.getAttribute('aria-hidden')).toBe('true');
    scrollTo(area, 20);
    expect(fade().opacity).toBe('0');
    scrollTo(area, 30);
    expect(fade().opacity).toBe('1');
    expect(fade().filter).toBe('blur(0px)');
    expect(fade().transitionProperty).toBe('opacity, filter');
    // The page's heading stays the big title: the small one is never announced.
    expect(screen.getAllByRole('heading', { name: 'Rezepte' })).toHaveLength(1);
    scrollTo(area, 10);
    expect(fade().opacity).toBe('0');
  });

  it('spec 0086, AC-001, AC-007, AC-008: the control above the title stands in the bar and gives way to the small title', () => {
    render(
      <Screen
        header={
          <ScreenHeader
            title="Sa., 5. Dez."
            above={<Button label="WG" onPress={() => undefined} />}
            right={<Button label="Neu" onPress={() => undefined} />}
          />
        }
      >
        <Text>Inhalt</Text>
      </Screen>,
    );
    const bar = screen.getByTestId('screen-title-bar');
    expect(within(bar).getByRole('button', { name: 'WG' })).toBeTruthy();
    expect(within(bar).getByRole('button', { name: 'Neu' })).toBeTruthy();
    expect(within(bar).queryByTestId('screen-title')).toBeNull();
    const area = scrollArea(screen.getByText('Inhalt'));
    measureChrome(120, 60);
    layout(screen.getByTestId('screen-title'), 40);
    scrollTo(area, 60);
    const wg = screen.getByText('WG').closest('[aria-hidden]') as HTMLElement;
    expect(wg.getAttribute('aria-hidden')).toBe('true');
    expect(wg.style.opacity).toBe('0');
    expect(getComputedStyle(wg).pointerEvents).toBe('none');
    scrollTo(area, 0);
    expect(screen.getByText('WG').closest('[aria-hidden="true"]')).toBeNull();
  });

  it('phones: the toolbar slides away while scrolling down', () => {
    const page = () => (
      <Screen header={header} toolbar={<Text>Suche</Text>}>
        <Text>Inhalt</Text>
      </Screen>
    );
    const view = render(page());
    measureChrome(120, 60);
    layout(screen.getByText('Suche'), 50);
    const toolbar = screen.getByText('Suche').parentElement!.parentElement!;
    expect(toolbar.style.top).toBe('120px');
    scrollTo(scrollArea(screen.getByText('Inhalt')), 100, 100);
    view.rerender(page());
    expect(toolbar.style.transform).toBe('translateY(-100px)');
    scrollTo(scrollArea(screen.getByText('Inhalt')), 300);
    view.rerender(page());
    expect(toolbar.style.transform).toBe('translateY(-110px)');
  });

  it('spec 0092, AC-004: phones: the big part takes no touch, the page beneath it scrolls', () => {
    render(
      <Screen header={header}>
        <Text>Inhalt</Text>
      </Screen>,
    );
    measureChrome(120, 60);
    expect(getComputedStyle(screen.getByTestId('screen-title-big')).pointerEvents).toBe('none');
    // The bar keeps its buttons.
    expect(getComputedStyle(screen.getByTestId('screen-title-bar')).pointerEvents).not.toBe('none');
  });

  it('spec 0092, AC-008: phones: pulled above the top, big part and toolbar go down with the content', () => {
    const page = () => (
      <Screen header={header} toolbar={<Text>Suche</Text>}>
        <Text>Inhalt</Text>
      </Screen>
    );
    const view = render(page());
    measureChrome(120, 60);
    layout(screen.getByText('Suche'), 50);
    layout(screen.getByTestId('screen-title'), 40);
    const area = scrollArea(screen.getByText('Inhalt'));
    const big = screen.getByTestId('screen-title-big');
    const toolbar = screen.getByText('Suche').parentElement!.parentElement!;
    scrollTo(area, -40);
    view.rerender(page());
    expect(big.style.transform).toBe('translateY(40px)');
    expect(toolbar.style.transform).toBe('translateY(40px)');
    expect(screen.getByTestId('screen-title-compact').parentElement!.style.opacity).toBe('0');
    scrollTo(area, 0);
    view.rerender(page());
    expect(big.style.transform).toBe('translateY(0px)');
    expect(toolbar.style.transform).toBe('translateY(0px)');
  });

  it('spec 0092, AC-011, AC-012: phones: a toolbar left partly under the bar settles whole the way the page went', () => {
    const page = () => (
      <Screen header={header} toolbar={<Text>Suche</Text>}>
        <Text>Inhalt</Text>
      </Screen>
    );
    const view = render(page());
    measureChrome(120, 60);
    layout(screen.getByText('Suche'), 50);
    const area = scrollArea(screen.getByText('Inhalt'));
    const toolbar = screen.getByText('Suche').parentElement!.parentElement!;
    // Gone at 300 (60 + 50), 10 of its 50 back at 290 after scrolling up: less than half out, it
    // goes back under (spec 0104, AC-001).
    scrollTo(area, 300);
    scrollTo(area, 290);
    act(() => {
      vi.advanceTimersByTime(300);
    });
    view.rerender(page());
    expect(toolbar.style.transform).toBe('translateY(-110px)');
    // From there 25 of 50 back at 265: half out, it comes out whole.
    scrollTo(area, 265);
    act(() => {
      vi.advanceTimersByTime(300);
    });
    view.rerender(page());
    expect(toolbar.style.transform).toBe('translateY(-60px)');
    // Scrolling down, 10 of 50 under the bar: it goes under whole.
    scrollTo(area, 275, 100);
    scrollTo(area, 285);
    act(() => {
      vi.advanceTimersByTime(300);
    });
    view.rerender(page());
    expect(toolbar.style.transform).toBe('translateY(-110px)');
  });

  it('spec 0092, AC-009, AC-019: phones: a new topKey brings a scrolled page to its top, the header glides there after it was painted', () => {
    const probe = measurable();
    try {
      const page = (day: string) => (
        <Screen header={header} toolbar={<Text>Suche</Text>} topKey={day}>
          <Text>Inhalt</Text>
        </Screen>
      );
      const view = render(page('5.12.'));
      measureChrome(120, 60);
      layout(screen.getByText('Suche'), 50);
      const area = scrollArea(screen.getByText('Inhalt'));
      scrollTo(area, 300);
      view.rerender(page('5.12.'));
      const big = screen.getByTestId('screen-title-big');
      expect(big.style.transform).toBe('translateY(-60px)');
      probe.calls.length = 0;
      view.rerender(page('6.12.'));
      expect(probe.calls.at(-1)?.top).toBe(0);
      // Spec 0092, AC-019 (N-14): the glide starts once the new day was painted, so none of its
      // way is spent while the day renders.
      view.rerender(page('6.12.'));
      expect(big.style.transform).toBe('translateY(-60px)');
      act(() => {
        vi.advanceTimersByTime(50);
      });
      view.rerender(page('6.12.'));
      expect(big.style.transform).toBe('translateY(0px)');
      expect(big.style.transitionProperty).toBe('transform');
    } finally {
      probe.restore();
    }
  });

  /** A scroll area whose offset a test reads and the settling page writes (spec 0118, REQ-004). */
  function scrollable(area: HTMLElement, height: number) {
    let top = 0;
    const written: number[] = [];
    Object.defineProperty(area, 'scrollHeight', { configurable: true, value: height });
    Object.defineProperty(area, 'clientHeight', { configurable: true, value: 700 });
    Object.defineProperty(area, 'offsetHeight', { configurable: true, value: 700 });
    Object.defineProperty(area, 'scrollTop', {
      configurable: true,
      get: () => top,
      set: (value: number) => {
        top = value;
        written.push(value);
      },
    });
    return {
      written,
      scrollTo: (y: number, rest = 200) => {
        top = y;
        act(() => {
          fireEvent.scroll(area);
          vi.advanceTimersByTime(rest);
        });
      },
    };
  }

  /** A finger on the page, or its lift (spec 0118, REQ-004). */
  function finger(type: 'touchstart' | 'touchend') {
    const event = new Event(type, { bubbles: true });
    const point = { clientX: 100, clientY: 300 };
    Object.defineProperty(event, 'touches', { value: type === 'touchend' ? [] : [point] });
    Object.defineProperty(event, 'changedTouches', { value: [point] });
    act(() => {
      document.body.dispatchEvent(event);
    });
  }

  it('spec 0092, AC-017: phones: scrolled down near the top, the page scrolls on until the toolbar is gone', () => {
    const probe = measurable();
    try {
      const page = () => (
        <Screen header={header} toolbar={<Text>Suche</Text>}>
          <Text>Inhalt</Text>
        </Screen>
      );
      const view = render(page());
      measureChrome(120, 60);
      layout(screen.getByText('Suche'), 50);
      const area = scrollable(scrollArea(screen.getByText('Inhalt')), 2000);
      const toolbar = screen.getByText('Suche').parentElement!.parentElement!;
      // 40 of the toolbar's 50 under the bar, 10 short of where it is gone (60 + 50).
      area.scrollTo(100);
      act(() => {
        vi.advanceTimersByTime(500);
      });
      view.rerender(page());
      expect(area.written.at(-1)).toBe(110);
      // It never came back over the content.
      expect(toolbar.style.transform).toBe('translateY(-100px)');
    } finally {
      probe.restore();
    }
  });

  it('spec 0118, AC-001: phones: the big title left partly under the bar goes under it, scrolled back up it comes out whole', () => {
    const probe = measurable();
    try {
      render(
        <Screen header={header}>
          <Text>Inhalt</Text>
        </Screen>,
      );
      measureChrome(120, 60);
      const area = scrollable(scrollArea(screen.getByText('Inhalt')), 2000);
      area.scrollTo(25, 700);
      expect(area.written.at(-1)).toBe(60);
      area.scrollTo(80);
      area.scrollTo(40, 700);
      expect(area.written.at(-1)).toBe(0);
    } finally {
      probe.restore();
    }
  });

  it('spec 0118, AC-006: phones: while a finger rests on the page nothing settles; its lift does', () => {
    const probe = measurable();
    try {
      render(
        <Screen header={header}>
          <Text>Inhalt</Text>
        </Screen>,
      );
      measureChrome(120, 60);
      const area = scrollable(scrollArea(screen.getByText('Inhalt')), 2000);
      finger('touchstart');
      area.scrollTo(25, 1000);
      expect(area.written).toEqual([]);
      finger('touchend');
      act(() => {
        vi.advanceTimersByTime(700);
      });
      expect(area.written.at(-1)).toBe(60);
    } finally {
      probe.restore();
    }
  });

  it('spec 0118, AC-004: phones: springing back from below the end does not bring the toolbar out', () => {
    const probe = measurable();
    try {
      const page = () => (
        <Screen header={header} toolbar={<Text>Suche</Text>}>
          <Text>Inhalt</Text>
        </Screen>
      );
      const view = render(page());
      measureChrome(120, 60);
      layout(screen.getByText('Suche'), 50);
      const area = scrollable(scrollArea(screen.getByText('Inhalt')), 1300);
      const toolbar = screen.getByText('Suche').parentElement!.parentElement!;
      // The end is at 600; the bounce goes to 680 and springs back.
      for (const y of [300, 500, 600, 680, 640, 600]) area.scrollTo(y, 20);
      view.rerender(page());
      expect(toolbar.style.transform).toBe('translateY(-110px)');
    } finally {
      probe.restore();
    }
  });

  it('spec 0092, AC-021: phones: pulled down on the toolbar at the top, big part, toolbar and content give way together', () => {
    const probe = measurable();
    try {
      const page = () => (
        <Screen header={header} toolbar={<Text>Suche</Text>}>
          <Text>Inhalt</Text>
        </Screen>
      );
      const view = render(page());
      measureChrome(120, 60);
      layout(screen.getByText('Suche'), 50);
      const area = scrollArea(screen.getByText('Inhalt'));
      const toolbar = screen.getByText('Suche').parentElement!.parentElement!;
      const big = screen.getByTestId('screen-title-big');
      const finger = (type: string, y: number) => {
        const event = new Event(type, { bubbles: true, cancelable: true });
        const point = { clientX: 100, clientY: y };
        Object.defineProperty(event, 'touches', { value: type === 'touchend' ? [] : [point] });
        Object.defineProperty(event, 'changedTouches', { value: [point] });
        act(() => {
          screen.getByText('Suche').dispatchEvent(event);
        });
      };
      finger('touchstart', 200);
      for (const y of [210, 230, 260, 290]) finger('touchmove', y);
      view.rerender(page());
      const down = /translateY\(([\d.]+)px\)/.exec(big.style.transform)?.[1];
      expect(Number(down)).toBeGreaterThan(30);
      expect(toolbar.style.transform).toBe(big.style.transform);
      expect(area.style.transform).toBe(big.style.transform);
      finger('touchend', 290);
      act(() => {
        vi.advanceTimersByTime(1000);
      });
      view.rerender(page());
      expect(big.style.transform).toBe('translateY(0px)');
      expect(area.scrollTop).toBe(0);
    } finally {
      probe.restore();
    }
  });

  it('spec 0092, AC-010: phones: at the top a new topKey moves nothing', () => {
    const probe = measurable();
    try {
      const page = (day: string) => (
        <Screen header={header} topKey={day}>
          <Text>Inhalt</Text>
        </Screen>
      );
      const view = render(page('5.12.'));
      measureChrome(120, 60);
      view.rerender(page('6.12.'));
      const big = screen.getByTestId('screen-title-big');
      expect(big.style.transform).toBe('translateY(0px)');
      expect(big.style.transitionProperty).toBe('');
    } finally {
      probe.restore();
    }
  });

  it('spec 0092, AC-016: phones: sticky heads stick below the tabs that stay over the content', () => {
    let top: number | undefined;
    function Head() {
      top = useStickyTop();
      return <Text>Kopf</Text>;
    }
    render(
      <Screen
        header={
          <ScreenHeader title="Kalender" right={<Button label="Neu" onPress={() => undefined} />} />
        }
        tabs={<Text>Woche</Text>}
      >
        <Head />
      </Screen>,
    );
    layout(screen.getByTestId('screen-chrome'), 150);
    layout(screen.getByTestId('screen-title-bar'), 60);
    expect(top).toBe(90);
    setWindow(...DESKTOP);
    expect(top).toBe(0);
  });

  it.each([
    ['phones', PHONE],
    ['wider screens', DESKTOP],
  ] as const)(
    'AC-009 (0076): %s: no line under header and toolbar while scrolled',
    (_name, size) => {
      setWindow(size[0], size[1]);
      const { container } = render(
        <Screen header={header} toolbar={<Text>Suche</Text>}>
          <Text>Inhalt</Text>
        </Screen>,
      );
      scrollTo(scrollArea(screen.getByText('Inhalt')), 400);
      const lines = [...container.querySelectorAll<HTMLElement>('div')].filter(
        (node) => node.style.height === '1px',
      );
      expect(lines).toEqual([]);
    },
  );

  it('wider screens: the header never shrinks', () => {
    setWindow(...DESKTOP);
    render(
      <Screen header={header}>
        <Text>Inhalt</Text>
      </Screen>,
    );
    scrollTo(scrollArea(screen.getByText('Inhalt')), 300);
    expect(screen.getByText('Montag')).toBeTruthy();
  });

  it('a page that scrolls itself gets the header space and the scroll handler', () => {
    let page: { inset: number; onScroll: (y: number) => void } | undefined;
    function List() {
      page = useContext(PageScrollContext);
      return <Text>Liste</Text>;
    }
    render(
      <Screen header={header} scroll={false}>
        <List />
      </Screen>,
    );
    measureChrome(120, 60);
    expect(page?.inset).toBe(60);
    layout(screen.getByTestId('screen-title'), 40);
    const compact = screen.getByTestId('screen-title-compact').parentElement!;
    act(() => page!.onScroll(100));
    expect(compact.style.opacity).toBe('1');
    act(() => page!.onScroll(0));
    expect(compact.style.opacity).toBe('0');
  });

  it('wider screens: a page that scrolls itself needs no inset', () => {
    setWindow(...DESKTOP);
    let page: { inset: number } | undefined;
    function List() {
      page = useContext(PageScrollContext);
      return null;
    }
    render(
      <Screen header={header} scroll={false}>
        <List />
      </Screen>,
    );
    expect(page?.inset).toBe(0);
  });

  it('spec 0016: a drag can switch the page scrolling off, scroll it along and measure it', () => {
    let control: PageScrollControl | undefined;
    function Drag() {
      control = useContext(PageScrollControlContext);
      return <Text>Eintrag</Text>;
    }
    render(
      <Screen>
        <Drag />
      </Screen>,
    );
    const area = scrollArea(screen.getByText('Eintrag'));
    const scroll = vi.fn();
    Object.defineProperty(area, 'scroll', { configurable: true, value: scroll });
    scrollTo(area, 100);
    act(() => control!.scrollBy(40));
    expect(scroll).toHaveBeenLastCalledWith(expect.objectContaining({ top: 140 }));
    act(() => control!.scrollBy(-300));
    expect(scroll).toHaveBeenLastCalledWith(expect.objectContaining({ top: 0 }));

    act(() => control!.setScrollEnabled(false));
    expect(getComputedStyle(area).overflowY).toBe('hidden');
    act(() => control!.setScrollEnabled(true));
    expect(getComputedStyle(area).overflowY).not.toBe('hidden');

    const done = vi.fn();
    act(() => {
      control!.measure(done);
      vi.advanceTimersByTime(0);
    });
    expect(done).toHaveBeenCalledWith(
      expect.objectContaining({ x: 0, y: 0, width: expect.any(Number), height: 0 }),
    );
  });

  it('measuring after the page is gone reports nothing', () => {
    let control: PageScrollControl | undefined;
    function Drag() {
      control = useContext(PageScrollControlContext);
      return null;
    }
    const { unmount } = render(
      <Screen>
        <Drag />
      </Screen>,
    );
    unmount();
    const done = vi.fn();
    control!.measure(done);
    expect(done).toHaveBeenCalledWith(null);
  });

  it('a panel in `aside` gets room at the end of the page; wider screens put it beside', () => {
    let report: ((height: number) => void) | undefined;
    function Panel() {
      report = useContext(AsideInsetContext);
      return <Text>Panel</Text>;
    }
    setWindow(...DESKTOP);
    render(
      <Screen aside={<Panel />} header={header}>
        <Text>Inhalt</Text>
      </Screen>,
    );
    expect(screen.getByText('Panel')).toBeTruthy();
    const content = screen.getByText('Inhalt').parentElement!;
    expect(content.style.paddingBottom).toBe('96px');
    act(() => report!(300));
    expect(content.style.paddingBottom).toBe('324px');
  });

  it('spec 0187, AC-004 (B10-02): on phones a panel in `aside` lies above the page head, so a full panel keeps its head, handle and ✕ in sight', () => {
    render(
      <Screen aside={<Text>Panel</Text>} header={header}>
        <Text>Inhalt</Text>
      </Screen>,
    );
    const chrome = screen.getByTestId('screen-chrome');
    let layer: HTMLElement | null = screen.getByText('Panel');
    while (layer && layer.style.zIndex === '') layer = layer.parentElement;
    expect(layer).not.toBeNull();
    expect(layer!.contains(chrome)).toBe(false);
    expect(Number(layer!.style.zIndex)).toBeGreaterThan(Number(chrome.style.zIndex));
  });

  it('without the assistant button the page ends with a small gap', () => {
    render(
      <Screen clearFab={false}>
        <Text>Inhalt</Text>
      </Screen>,
    );
    expect(screen.getByText('Inhalt').parentElement!.style.paddingBottom).toBe('24px');
  });

  it('spec 0030, REQ-007: under a tab swipe the content pans only vertically and swipes', () => {
    const onStep = vi.fn();
    render(
      <Screen header={header} tabSwipe={{ index: 0, count: 2, onStep }}>
        <Text>Inhalt</Text>
      </Screen>,
    );
    const content = screen.getByText('Inhalt').parentElement!;
    expect(content.style.touchAction).toBe('pan-y');
  });

  it('without a tab swipe the browser keeps every pan', () => {
    render(
      <Screen header={header}>
        <Text>Inhalt</Text>
      </Screen>,
    );
    expect(screen.getByText('Inhalt').parentElement!.style.touchAction).toBe('');
  });

  it('spec 0087, AC-006: a row that swipes with its view still slides away while scrolling down', () => {
    render(
      <Screen
        header={header}
        toolbar={<Text>Suche</Text>}
        toolbarSwipes
        tabSwipe={{ index: 0, count: 2, onStep: () => undefined }}
      >
        <Text>Inhalt</Text>
      </Screen>,
    );
    measureChrome(120, 60);
    layout(screen.getByText('Suche'), 50);
    const toolbar = screen.getByText('Suche').parentElement!.parentElement!;
    expect(toolbar.style.top).toBe('120px');
    // It lies over the content and swipes with it (pans only vertically, like the content).
    expect(toolbar.style.touchAction).toBe('pan-y');
    // Spec 0086: it moves with the content, under the big part's 60 px and then its own 50.
    scrollTo(scrollArea(screen.getByText('Inhalt')), 100, 100);
    expect(toolbar.style.transform).toBe('translateY(-100px)');
    scrollTo(scrollArea(screen.getByText('Inhalt')), 0);
    expect(toolbar.style.transform).toBe('translateY(0px)');
  });

  it('spec 0087, AC-007: wider screens keep the row above the content', () => {
    setWindow(...DESKTOP);
    const page = (toolbarSwipes: boolean) => (
      <Screen
        header={header}
        toolbar={<Text>Suche</Text>}
        toolbarSwipes={toolbarSwipes}
        tabSwipe={{ index: 0, count: 2, onStep: () => undefined }}
      >
        <Text>Inhalt</Text>
      </Screen>
    );
    const without = render(page(false)).container.innerHTML;
    cleanup();
    expect(render(page(true)).container.innerHTML).toBe(without);
  });

  it('spec 0056, AC-038: the tab swipe switched off (edit mode) keeps the page mounted, so its photo does not flash empty', () => {
    const swipe = { index: 1, count: 3, onStep: () => undefined };
    const page = (tabSwipe?: typeof swipe) => (
      <Screen header={header} tabSwipe={tabSwipe}>
        <Text testID="content">Inhalt</Text>
      </Screen>
    );
    const view = render(page(swipe));
    const before = screen.getByTestId('content');
    view.rerender(page(undefined));
    expect(screen.getByTestId('content')).toBe(before);
    view.rerender(page(swipe));
    expect(screen.getByTestId('content')).toBe(before);
  });

  it('spec 0106, REQ-004: a swipe that pages periods leaves the view tabs alone', () => {
    const seen: { motion: unknown; ahead: number }[] = [];
    function Tabs() {
      seen.push({
        motion: useContext(TabSwipeMotionContext),
        ahead: useContext(TabArrivalContext),
      });
      return <Text>Woche</Text>;
    }
    const swipe = { index: 1, count: 3, onStep: () => undefined };
    const { rerender } = render(
      <Screen header={header} tabs={<Tabs />} tabSwipe={{ ...swipe, pages: true }}>
        <Text>Inhalt</Text>
      </Screen>,
    );
    // The tabs' line neither follows the period swipe nor marks a tab for it.
    expect(seen.at(-1)).toEqual({ motion: undefined, ahead: 0 });
    rerender(
      <Screen header={header} tabs={<Tabs />} tabSwipe={swipe}>
        <Text>Inhalt</Text>
      </Screen>,
    );
    expect(seen.at(-1)?.motion).toMatchObject({ count: 3 });
  });

  it('spec 0056, AC-037: the page never starts lower than the header', () => {
    render(
      <Screen header={header}>
        <Text>Inhalt</Text>
      </Screen>,
    );
    const area = scrollArea(screen.getByText('Inhalt'));
    measureChrome(60, 87);
    expect(area.style.marginTop).toBe('60px');
    expect(
      area.firstElementChild instanceof HTMLElement && area.firstElementChild.style.paddingTop,
    ).toBe('0px');
  });
});

describe('ScreenHeader', () => {
  it('title as heading with kicker, line above, subtitle and buttons', () => {
    render(
      <ScreenHeader
        title="Übersicht"
        kicker="Montag"
        subtitle="3 Termine"
        above={<Text>WG</Text>}
        right={<Button label="Neu" onPress={() => undefined} />}
      />,
    );
    expect(screen.getByRole('heading', { name: 'Übersicht' })).toBeTruthy();
    expect(screen.getByTestId('screen-title').textContent).toBe('Übersicht');
    for (const text of ['Montag', '3 Termine', 'WG']) expect(screen.getByText(text)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Neu' })).toBeTruthy();
  });

  it('spec 0020, AC-008, AC-009: with titleOneLine the subtitle keeps one line on phones too, so nothing below moves', () => {
    render(
      <ScreenHeader
        title="Fr., 4. Dez."
        titleOneLine
        subtitle="Guten Morgen, Enrico (Test)"
        right={<Button label="Neu" onPress={() => undefined} />}
        testID="head"
      />,
    );
    const subtitle = screen.getByTestId('head-subtitle');
    // react-native-web's numberOfLines={1}: no wrapping, cut with "…".
    expect(subtitle.className).toContain('r-whiteSpace');
    expect(subtitle.className).toContain('r-textOverflow');
  });

  it('"Zurück" goes back', () => {
    const onBack = vi.fn();
    render(<ScreenHeader title="Rezept" onBack={onBack} testID="title" />);
    expect(screen.getByTestId('title').textContent).toBe('Rezept');
    fireEvent.click(screen.getByRole('button', { name: 'Zurück' }));
    expect(onBack).toHaveBeenCalledTimes(1);
  });

  it('spec 0010, AC-025: "‹ Kalender" names where back leads', () => {
    const onBack = vi.fn();
    render(<ScreenHeader title="Montag" onBack={onBack} backLabel="Kalender" />);
    expect(screen.queryByRole('button', { name: 'Zurück' })).toBeNull();
    const back = screen.getByRole('button', { name: 'Zurück: Kalender' });
    expect(screen.getByTestId('back-label').textContent).toBe('Kalender');
    fireEvent.click(back);
    expect(onBack).toHaveBeenCalledTimes(1);
  });

  it('spec 0086, AC-013: "‹ Kalender" stays in the bar, the small title comes beside it', () => {
    render(
      <Screen
        header={
          <ScreenHeader
            title="Einstellungen"
            kicker="November"
            onBack={() => undefined}
            backLabel="Kalender"
          />
        }
      >
        <Text>Inhalt</Text>
      </Screen>,
    );
    const bar = screen.getByTestId('screen-title-bar');
    measureChrome(120, 60);
    layout(screen.getByTestId('screen-title'), 40);
    scrollTo(scrollArea(screen.getByText('Inhalt')), 100);
    expect(within(bar).getByRole('button', { name: 'Zurück: Kalender' })).toBeTruthy();
    expect(within(bar).getByTestId('screen-title-compact').textContent).toBe('Einstellungen');
    expect(screen.getByText('November')).toBeTruthy();
  });

  it('spec 0086, AC-014: a tab’s start page without extra lines keeps its title in the bar', () => {
    render(
      <Screen
        header={<ScreenHeader title="Essen" right={<Button label="Neu" onPress={() => {}} />} />}
      >
        <Text>Inhalt</Text>
      </Screen>,
    );
    const bar = screen.getByTestId('screen-title-bar');
    expect(within(bar).getByRole('heading', { name: 'Essen' })).toBeTruthy();
    expect(screen.queryByTestId('screen-title-big')).toBeNull();
    expect(screen.queryByTestId('screen-title-compact')).toBeNull();
    const area = scrollArea(screen.getByText('Inhalt'));
    measureChrome(60, 60);
    scrollTo(area, 300);
    expect(within(bar).getByRole('heading', { name: 'Essen' })).toBeTruthy();
    expect(area.style.marginTop).toBe('60px');
  });

  describe('titleOnScroll (spec 0008, AC-019, AC-020)', () => {
    // With a big title on the page the bar's title is no heading (spec 0205, REQ-003): found by its
    // testID, shown when nothing around it is hidden.
    const shownBarTitle = () => {
      const title = screen.queryByTestId('screen-title');
      return title && !title.closest('[aria-hidden="true"]') ? title : null;
    };
    const bar = (
      <ScreenHeader
        title="Lasagne"
        titleOnScroll
        onBack={() => undefined}
        right={<Button label="Bearbeiten" onPress={() => undefined} />}
      />
    );

    it('AC-019: on phones the title appears only once the page is scrolled', () => {
      render(
        <Screen header={bar}>
          <Text>Inhalt</Text>
        </Screen>,
      );
      expect(screen.queryByRole('heading', { name: 'Lasagne' })).toBeNull();
      expect(screen.getByRole('button', { name: 'Zurück' })).toBeTruthy();
      expect(screen.getByRole('button', { name: 'Bearbeiten' })).toBeTruthy();
      layout(screen.getByRole('button', { name: 'Zurück' }), 60);
      scrollTo(scrollArea(screen.getByText('Inhalt')), 100);
      expect(screen.getByRole('heading', { name: 'Lasagne' })).toBeTruthy();
    });

    it('spec 0056, AC-036: on phones the title fades in once the big title of the page is under the bar, and out again above it', () => {
      let bigBottom = 300;
      function Page() {
        const largeTitle = useLargeTitle();
        return (
          <Text ref={largeTitle} testID="big">
            Lasagne
          </Text>
        );
      }
      const rect = vi
        .spyOn(Element.prototype, 'getBoundingClientRect')
        .mockImplementation(function (this: Element) {
          const bottom = this.getAttribute('data-testid') === 'big' ? bigBottom : 60;
          return {
            top: bottom - 30,
            bottom,
            height: 30,
            width: 390,
            left: 0,
            right: 390,
          } as DOMRect;
        });
      try {
        render(
          <Screen header={bar}>
            <Page />
          </Screen>,
        );
        const area = scrollArea(screen.getByTestId('big'));
        // Past the point where the header used to shrink, but the big title is still in sight.
        scrollTo(area, 100);
        expect(shownBarTitle()).toBeNull();
        bigBottom = 58;
        scrollTo(area, 250);
        const title = shownBarTitle()!;
        const fade = title.parentElement!.style;
        expect(fade.opacity).toBe('1');
        expect(fade.transitionProperty).toBe('opacity, filter');
        bigBottom = 120;
        scrollTo(area, 180);
        expect(shownBarTitle()).toBeNull();
        expect(fade.opacity).toBe('0');
      } finally {
        rect.mockRestore();
      }
    });

    it('spec 0056, AC-037: with a big title on the page the bar title always stands in the row, one line, so the bar keeps its height', () => {
      function Page() {
        const largeTitle = useLargeTitle();
        return (
          <Text ref={largeTitle} testID="big">
            Lasagne
          </Text>
        );
      }
      // The big title further down than the bar.
      const rect = vi
        .spyOn(Element.prototype, 'getBoundingClientRect')
        .mockImplementation(function (this: Element) {
          const bottom = this.getAttribute('data-testid') === 'big' ? 330 : 60;
          return { top: bottom - 30, bottom, height: 30, width: 390 } as DOMRect;
        });
      try {
        render(
          <Screen header={bar}>
            <Page />
          </Screen>,
        );
        // Drawn but invisible before scrolling: showing it changes nothing but its opacity.
        const title = screen.getByTestId('screen-title');
        expect(title.textContent).toBe('Lasagne');
        expect(title.parentElement!.style.opacity).toBe('0');
        // In the row of "Zurück" and the buttons, never on a line of its own below them.
        const row = title.parentElement!.parentElement!;
        expect(row.contains(screen.getByRole('button', { name: 'Zurück' }))).toBe(true);
        expect(row.contains(screen.getByRole('button', { name: 'Bearbeiten' }))).toBe(true);
      } finally {
        rect.mockRestore();
      }
    });

    it('release December: on phones the title takes the room of the `rightAtTop` buttons, they are back above', () => {
      let bigBottom = 300;
      function Page() {
        const largeTitle = useLargeTitle();
        return (
          <Text ref={largeTitle} testID="big">
            Lasagne
          </Text>
        );
      }
      const rect = vi
        .spyOn(Element.prototype, 'getBoundingClientRect')
        .mockImplementation(function (this: Element) {
          const bottom = this.getAttribute('data-testid') === 'big' ? bigBottom : 60;
          return { top: bottom - 30, bottom, height: 30, width: 390 } as DOMRect;
        });
      const heart = () => screen.queryByRole('button', { name: 'Favorit' });
      try {
        render(
          <Screen
            header={
              <ScreenHeader
                title="Lasagne"
                titleOnScroll
                rightAtTop={<Button label="Favorit" onPress={() => undefined} />}
                right={<Button label="Mehr" onPress={() => undefined} />}
              />
            }
          >
            <Page />
          </Screen>,
        );
        const area = scrollArea(screen.getByTestId('big'));
        expect(heart()).toBeTruthy();
        // Spec 0092, AC-014, AC-015: they blur out with the title coming in, not cut away.
        bigBottom = 58;
        scrollTo(area, 250);
        const fade = screen.getByText('Favorit').closest('[aria-hidden]') as HTMLElement;
        expect(shownBarTitle()).toBeTruthy();
        expect(heart()).toBeNull();
        expect(fade.getAttribute('aria-hidden')).toBe('true');
        expect(fade.style.opacity).toBe('0');
        expect(fade.style.transitionProperty).toBe('opacity, filter');
        expect(getComputedStyle(fade).pointerEvents).toBe('none');
        expect(screen.getByRole('button', { name: 'Mehr' })).toBeTruthy();
        bigBottom = 120;
        scrollTo(area, 180);
        expect(heart()).toBeTruthy();
        expect(fade.getAttribute('aria-hidden')).not.toBe('true');
        expect(fade.style.opacity).toBe('1');
      } finally {
        rect.mockRestore();
      }
    });

    it('release December: wider screens show the `rightAtTop` buttons beside the title', () => {
      setWindow(...DESKTOP);
      render(
        <ScreenHeader
          title="Lasagne"
          titleOnScroll
          rightAtTop={<Button label="Favorit" onPress={() => undefined} />}
        />,
      );
      expect(screen.getByRole('heading', { name: 'Lasagne' })).toBeTruthy();
      expect(screen.getByRole('button', { name: 'Favorit' })).toBeTruthy();
    });

    it('AC-020: wider screens show the title from the start', () => {
      setWindow(...DESKTOP);
      render(bar);
      expect(screen.getByRole('heading', { name: 'Lasagne' })).toBeTruthy();
    });

    it('with a back label the bar shows "‹ Kalender"', () => {
      const onBack = vi.fn();
      render(<ScreenHeader title="Montag" titleOnScroll onBack={onBack} backLabel="Kalender" />);
      fireEvent.click(screen.getByRole('button', { name: 'Zurück: Kalender' }));
      expect(onBack).toHaveBeenCalledTimes(1);
      expect(screen.queryByRole('button', { name: 'Zurück' })).toBeNull();
    });

    it('without back only the title', () => {
      setWindow(...DESKTOP);
      render(<ScreenHeader title="Montag" titleOnScroll testID="bar-title" />);
      expect(screen.getByTestId('bar-title').textContent).toBe('Montag');
      expect(screen.queryByRole('button')).toBeNull();
    });
  });
});

const items: NavItem[] = [
  { key: 'today', label: 'Heute', icon: 'house' },
  { key: 'recipes', label: 'Rezepte', icon: 'book-open' },
];

describe('TabBar', () => {
  /** On the web the bar stays mounted and gives way to the keyboard by a rule (spec 0168, AC-002). */
  const barShown = () => {
    const bar = screen.queryByRole('navigation');
    return bar !== null && getComputedStyle(bar).display !== 'none';
  };

  it('spec 0111, AC-008: an action entry is a round button in the bar, never a selected tab', () => {
    const onSelect = vi.fn();
    render(
      <TabBar
        items={[
          items[0]!,
          { key: 'eintragen', label: 'Training eintragen', icon: 'plus', action: true },
          items[1]!,
        ]}
        activeKey="eintragen"
        onSelect={onSelect}
      />,
    );
    expect(screen.getAllByRole('link')).toHaveLength(2);
    const action = screen.getByRole('button', { name: 'Training eintragen' });
    expect(action.getAttribute('aria-selected')).toBeNull();
    expect(screen.queryByText('Training eintragen')).toBeNull();
    fireEvent.click(action);
    expect(onSelect).toHaveBeenCalledWith('eintragen');
    expect(screen.getByTestId('tab-eintragen')).toBe(action);
  });

  it('spec 0032, AC-001, AC-002: hidden while the keyboard is open, back once it closes', () => {
    render(<TabBar items={items} activeKey="today" onSelect={() => undefined} />);
    expect(barShown()).toBe(true);
    act(() => keyboard.open(400));
    expect(barShown()).toBe(false);
    act(() => keyboard.close());
    expect(barShown()).toBe(true);
  });

  it('spec 0168, AC-002 (TS-02): stays mounted while the keyboard is open, so it comes back with the page height and not with the next render', () => {
    render(<TabBar items={items} activeKey="today" onSelect={() => undefined} />);
    act(() => keyboard.open(400));
    expect(
      screen.getByRole('navigation', { hidden: true }).hasAttribute('data-keyboard-hides'),
    ).toBe(true);
  });

  it('spec 0091, AC-004: stays while a keyboard is only expected, goes as it comes (U-09)', () => {
    vi.useFakeTimers();
    const width = Object.getOwnPropertyDescriptor(document.documentElement, 'clientWidth');
    Object.defineProperty(document.documentElement, 'clientWidth', {
      configurable: true,
      value: 390,
    });
    try {
      render(<TabBar items={items} activeKey="today" onSelect={() => undefined} />);
      act(() => expectKeyboard(1500));
      expect(barShown()).toBe(true);
      act(() => keyboard.open(400));
      expect(barShown()).toBe(false);
    } finally {
      act(() => vi.runOnlyPendingTimers());
      vi.useRealTimers();
      if (width) Object.defineProperty(document.documentElement, 'clientWidth', width);
      else Reflect.deleteProperty(document.documentElement, 'clientWidth');
    }
  });

  it('spec 0032, AC-003: 100 px less visible (browser bar) keeps it', () => {
    render(<TabBar items={items} activeKey="today" onSelect={() => undefined} />);
    act(() => keyboard.open(744));
    expect(screen.getByRole('navigation')).toBeTruthy();
  });

  it('a navigation of named links; a tap selects another', () => {
    const onSelect = vi.fn();
    render(<TabBar items={items} activeKey="today" onSelect={onSelect} />);
    expect(screen.getByRole('navigation')).toBeTruthy();
    expect(screen.getAllByRole('link')).toHaveLength(2);
    fireEvent.click(screen.getByRole('link', { name: 'Rezepte' }));
    expect(onSelect).toHaveBeenCalledWith('recipes');
    expect(screen.getByTestId('tab-today')).toBeTruthy();
  });

  // Spec 0194, REQ-013: react-native-web ignores `accessibilityState`; the link says it itself.
  it('the active tab is announced as the current page on the web', () => {
    render(
      <ThemeProvider themeId="frisch" mode="light">
        <TabBar items={items} activeKey="recipes" onSelect={() => undefined} />
      </ThemeProvider>,
    );
    expect(screen.getByRole('link', { name: 'Rezepte' }).getAttribute('aria-current')).toBe('page');
  });

  it('spec 0070, AC-045 (replaces spec 0058, AC-009/AC-010): in "Wolke" and "Markthalle" the active tab has a soft accent ground and a bold label', () => {
    for (const themeId of ['wolke', 'markthalle'] as const) {
      const view = render(
        <ThemeProvider themeId={themeId} mode="light">
          <TabBar items={items} activeKey="recipes" onSelect={() => undefined} />
        </ThemeProvider>,
      );
      const active = screen.getByTestId('tab-recipes').firstElementChild as HTMLElement;
      const idle = screen.getByTestId('tab-today').firstElementChild as HTMLElement;
      expect(active.style.backgroundColor).not.toBe('rgba(0, 0, 0, 0)');
      expect(idle.style.backgroundColor).toBe('rgba(0, 0, 0, 0)');
      const label = within(screen.getByTestId('tab-recipes')).getByText('Rezepte');
      expect(label.style.fontWeight).toBe('700');
      view.unmount();
    }
  });

  it('spec 0067 (decision 35): the agent tab has its label in its own tone; chosen it is bolder, never a pill', () => {
    const agent = {
      key: 'agent',
      label: 'AI Agent',
      icon: 'sparkles',
      tone: 'ki',
      featured: true,
    } as const;
    const { rerender } = render(
      <TabBar items={[...items, agent]} activeKey="today" onSelect={() => undefined} />,
    );
    const tab = screen.getByRole('link', { name: 'AI Agent' });
    expect(tab.textContent).toBe('AI Agent');
    const label = () =>
      within(screen.getByRole('link', { name: 'AI Agent' })).getByText('AI Agent');
    const other = within(screen.getByRole('link', { name: 'Rezepte' })).getByText('Rezepte');
    expect(label().style.color).not.toBe(other.style.color);
    const quiet = label().style.fontWeight;
    rerender(<TabBar items={[...items, agent]} activeKey="agent" onSelect={() => undefined} />);
    expect(Number(label().style.fontWeight)).toBeGreaterThan(Number(quiet || 400));
    const face = screen.getByRole('link', { name: 'AI Agent' }).firstElementChild as HTMLElement;
    expect(face.style.backgroundColor).toBe('rgba(0, 0, 0, 0)');
  });

  it('stands above the home bar', () => {
    safeArea.insets = { top: 0, right: 0, bottom: 34, left: 0 };
    render(<TabBar items={items} activeKey="today" onSelect={() => undefined} />);
    const bar = screen.getByRole('navigation');
    expect(bar.style.paddingBottom).toBe('42px');
    expect(bar.style.height).toBe('104px');
  });
});

describe('Screen restoreKey (spec 0115, REQ-005, V-10)', () => {
  const page = (restoreKey?: string) => (
    <Screen header={header} restoreKey={restoreKey}>
      <Text>Anstehend</Text>
    </Screen>
  );

  it('AC-009: a page that scrolls itself starts where it was left under the same key', () => {
    const first = render(page('test-anstehend'));
    scrollTo(scrollArea(screen.getByText('Anstehend')), 300);
    first.unmount();
    render(page('test-anstehend'));
    expect(scrollArea(screen.getByText('Anstehend')).scrollTop).toBe(300);
  });

  it('AC-010: without a key, or never scrolled, it starts at the top', () => {
    const first = render(page());
    scrollTo(scrollArea(screen.getByText('Anstehend')), 300);
    first.unmount();
    const second = render(page());
    expect(scrollArea(screen.getByText('Anstehend')).scrollTop).toBe(0);
    second.unmount();
    render(page('test-never'));
    expect(scrollArea(screen.getByText('Anstehend')).scrollTop).toBe(0);
  });

  it('AC-009: beside a swipe the page stands at its place and tells the swipe where it starts', () => {
    const first = render(page('test-beside'));
    scrollTo(scrollArea(screen.getByText('Anstehend')), 240);
    first.unmount();
    const onStart = vi.fn();
    render(
      <TabPreviewContext.Provider value={{ top: 0, inset: 100, onStart }}>
        {page('test-beside')}
      </TabPreviewContext.Provider>,
    );
    let scroller: HTMLElement | null = screen.getByText('Anstehend');
    while (scroller && scroller.scrollTop === 0) scroller = scroller.parentElement;
    expect(scroller?.scrollTop).toBe(240);
    expect(onStart).toHaveBeenCalledWith(240);
  });
});

describe('Sidebar (spec 0005, REQ-010)', () => {
  it('household button, areas and groups as links, and a footer', () => {
    const onBrandPress = vi.fn();
    const onSelect = vi.fn();
    const onShops = vi.fn();
    render(
      <Sidebar
        brand="WG"
        brandLabel="WG, Haushalt wechseln"
        onBrandPress={onBrandPress}
        items={items}
        activeKey="recipes"
        onSelect={onSelect}
        belowItems={<Button label="Assistent" onPress={() => undefined} />}
        groupsTestID="sidebar-groups"
        groups={[
          {
            key: 'manage',
            title: 'Verwalten',
            blocks: [
              [
                {
                  key: 'shops',
                  label: 'Supermärkte',
                  icon: 'store',
                  onPress: onShops,
                  active: true,
                },
              ],
              [{ key: 'members', label: 'Mitglieder', icon: 'users', onPress: () => undefined }],
            ],
            extra: <Text>Schalter</Text>,
          },
        ]}
        footer={<Text>Profil</Text>}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'WG, Haushalt wechseln' }));
    expect(onBrandPress).toHaveBeenCalledTimes(1);
    expect(screen.getByText('WG')).toBeTruthy();

    expect(within(screen.getByRole('navigation')).getAllByRole('link')).toHaveLength(4);
    fireEvent.click(screen.getByRole('link', { name: 'Heute' }));
    expect(onSelect).toHaveBeenCalledWith('today');

    const groups = screen.getByTestId('sidebar-groups');
    expect(within(groups).getByText('Verwalten')).toBeTruthy();
    const shops = within(groups).getByRole('link', { name: 'Supermärkte' });
    expect(shops.getAttribute('aria-current')).toBe('page');
    const members = within(groups).getByRole('link', { name: 'Mitglieder' });
    expect(members.getAttribute('aria-current')).toBeNull();
    fireEvent.click(shops);
    expect(onShops).toHaveBeenCalledTimes(1);
    expect(within(groups).getByText('Schalter')).toBeTruthy();

    expect(screen.getByRole('button', { name: 'Assistent' })).toBeTruthy();
    expect(screen.getByText('Profil')).toBeTruthy();
  });

  it('spec 0197 AC-017, AC-018: areas and entries are real links; ⌘-click leaves them to the browser', () => {
    const onSelect = vi.fn();
    const onShops = vi.fn();
    render(
      <Sidebar
        brand="WG"
        brandLabel="WG"
        items={items}
        itemHref={(key) => `/${key}`}
        activeKey="today"
        onSelect={onSelect}
        groupsTestID="sidebar-groups"
        groups={[
          {
            key: 'manage',
            title: 'Verwalten',
            blocks: [
              [
                {
                  key: 'shops',
                  label: 'Märkte',
                  icon: 'store',
                  href: '/maerkte',
                  onPress: onShops,
                },
              ],
            ],
          },
        ]}
      />,
    );
    // Spec 0194, REQ-013: an area is a link of the navigation, not a tab.
    const recipes = screen.getByRole('link', { name: 'Rezepte' });
    expect(recipes.tagName).toBe('A');
    expect(recipes.getAttribute('href')).toBe('/recipes');
    fireEvent.click(recipes, { metaKey: true });
    expect(onSelect).not.toHaveBeenCalled();
    fireEvent.click(recipes);
    expect(onSelect).toHaveBeenCalledWith('recipes');

    const shops = within(screen.getByTestId('sidebar-groups')).getByRole('link', {
      name: 'Märkte',
    });
    expect(shops.getAttribute('href')).toBe('/maerkte');
    fireEvent.click(shops, { ctrlKey: true });
    expect(onShops).not.toHaveBeenCalled();
    fireEvent.click(shops);
    expect(onShops).toHaveBeenCalledTimes(1);
  });

  // Spec 0194, REQ-013: the current page, as `accessibilityState` does not reach the browser.
  it('the active area is announced as the current page on the web', () => {
    render(
      <Sidebar brand="WG" brandLabel="WG" items={items} activeKey="today" onSelect={vi.fn()} />,
    );
    expect(screen.getByRole('link', { name: 'Heute' }).getAttribute('aria-current')).toBe('page');
  });

  // Spec 0110, AC-002: Sport's sidebar names "Kuschel-Nest" and "Sport", a heading, no ▾.
  it('0110 AC-002: a brand without a press is a heading with its caption and no button', () => {
    render(
      <Sidebar
        brand="Kuschel-Nest"
        brandCaption="Sport"
        brandIcon="dumbbell"
        brandLabel="Kuschel-Nest Sport"
        items={items}
        activeKey="today"
        onSelect={vi.fn()}
      />,
    );
    expect(screen.getByText('Kuschel-Nest')).toBeTruthy();
    expect(screen.getByText('Sport')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Kuschel-Nest Sport' })).toBeNull();
    expect(screen.getByRole('heading', { name: 'Kuschel-Nest Sport' })).toBeTruthy();
  });

  // Spec 0152, REQ-007: the switch to the other app beside the brand, a button of its own.
  it('0152 AC-021: an accessory beside the brand is pressable on its own', () => {
    const onBrand = vi.fn();
    const onSwitch = vi.fn();
    render(
      <Sidebar
        brand="WG"
        brandLabel="WG, Haushalt wechseln"
        onBrandPress={onBrand}
        brandAccessory={
          <Pressable accessibilityRole="button" accessibilityLabel="Zu Sport" onPress={onSwitch} />
        }
        items={items}
        activeKey="today"
        onSelect={vi.fn()}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Zu Sport' }));
    expect(onSwitch).toHaveBeenCalledTimes(1);
    expect(onBrand).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'WG, Haushalt wechseln' }));
    expect(onBrand).toHaveBeenCalledTimes(1);
  });

  it('spec 0111: the action entry of the tab bar is not in the sidebar', () => {
    render(
      <Sidebar
        brand="WG"
        brandLabel="WG"
        items={[
          ...items,
          { key: 'eintragen', label: 'Training eintragen', icon: 'plus', action: true },
        ]}
        activeKey="today"
        onSelect={vi.fn()}
      />,
    );
    expect(screen.getAllByRole('link')).toHaveLength(2);
    expect(screen.queryByText('Training eintragen')).toBeNull();
  });

  it('without groups and footer only the household and the areas', () => {
    render(
      <ThemeProvider themeId="klar" mode="dark">
        <Sidebar brand="WG" brandLabel="WG" items={items} activeKey="today" onSelect={vi.fn()} />
      </ThemeProvider>,
    );
    expect(screen.getAllByRole('link')).toHaveLength(2);
  });
});

describe('Fab', () => {
  it('a button named by its label', () => {
    const onPress = vi.fn();
    render(<Fab icon="sparkles" label="Assistent" onPress={onPress} />);
    fireEvent.click(screen.getByRole('button', { name: 'Assistent' }));
    expect(onPress).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('assistant-open')).toBeTruthy();
  });

  it('spec 0070, AC-036: carries the red circle with a number, like the bell', () => {
    render(
      <Fab
        icon="circle-plus"
        label="Auswahl, 3"
        badge="3"
        onPress={vi.fn()}
        testID="selection-fab"
      />,
    );
    expect(within(screen.getByTestId('selection-fab-badge')).getByText('3')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Auswahl, 3' })).toBeTruthy();
  });
});

describe('ComposerBar', () => {
  it('holds its input', () => {
    render(
      <ComposerBar testID="composer">
        <Text>Artikel hinzufügen</Text>
      </ComposerBar>,
    );
    expect(within(screen.getByTestId('composer')).getByText('Artikel hinzufügen')).toBeTruthy();
  });

  it('spec 0067: dense keeps the chat in view while typing (8 pt like the gaps of the composer)', () => {
    render(
      <>
        <ComposerBar testID="dense" dense>
          <Text>Nachricht</Text>
        </ComposerBar>
        <ComposerBar testID="normal">
          <Text>Nachricht</Text>
        </ComposerBar>
      </>,
    );
    const padding = (id: string) => parseFloat(screen.getByTestId(id).style.paddingTop);
    expect(padding('dense')).toBe(8);
    expect(padding('normal')).toBe(10);
  });

  it('spec 0069 (Gemini, review 0003 image 10): floating — no bar colour, no line above', () => {
    render(
      <>
        <ComposerBar testID="floating" dense floating>
          <Text>Nachricht</Text>
        </ComposerBar>
        <ComposerBar testID="bar">
          <Text>Artikel</Text>
        </ComposerBar>
      </>,
    );
    const floating = screen.getByTestId('floating').style;
    expect(floating.borderTopWidth === '' || floating.borderTopWidth === '0px').toBe(true);
    expect(['transparent', 'rgba(0, 0, 0, 0)']).toContain(floating.backgroundColor);
    expect(screen.getByTestId('bar').style.borderTopWidth).toBe('1px');
  });

  it('wider screens too', () => {
    setWindow(...DESKTOP);
    render(
      <ComposerBar testID="composer">
        <Text>Artikel hinzufügen</Text>
      </ComposerBar>,
    );
    expect(screen.getByTestId('composer')).toBeTruthy();
  });
});

/** Lets every element report a box (jsdom has no layout) and records `scroll` calls. */
function measurable(): { calls: { el: Element; top: unknown }[]; restore: () => void } {
  const calls: { el: Element; top: unknown }[] = [];
  const proto = HTMLElement.prototype as unknown as Record<string, unknown>;
  const rects = proto.getClientRects;
  const scroll = proto.scroll;
  proto.getClientRects = () => [{}];
  proto.scroll = function (this: Element, options: { top?: unknown }) {
    calls.push({ el: this, top: options.top });
  };
  return {
    calls,
    restore: () => {
      proto.getClientRects = rects;
      proto.scroll = scroll;
    },
  };
}

describe('page structure (spec 0194, REQ-013)', () => {
  it('Y11-11: the tab bar is a named navigation of links, the current one marked', () => {
    const onSelect = vi.fn();
    render(
      <TabBar label="Hauptnavigation" items={items} activeKey="recipes" onSelect={onSelect} />,
    );
    const nav = screen.getByRole('navigation', { name: 'Hauptnavigation' });
    const links = within(nav).getAllByRole('link');
    expect(links).toHaveLength(2);
    expect(screen.getByRole('link', { name: 'Rezepte' }).getAttribute('aria-current')).toBe('page');
    expect(screen.getByRole('link', { name: 'Heute' }).getAttribute('aria-current')).toBeNull();
    expect(screen.queryByRole('tab')).toBeNull();
    fireEvent.click(screen.getByRole('link', { name: 'Heute' }));
    expect(onSelect).toHaveBeenCalledWith('today');
  });

  it('Y11-11: Enter on a navigation link opens its area, in the tab bar and the sidebar', () => {
    const onSelect = vi.fn();
    render(
      <>
        <TabBar label="Hauptnavigation" items={items} activeKey="recipes" onSelect={onSelect} />
        <Sidebar
          label="Seitenleiste"
          brand="WG"
          brandLabel="WG, Haushalt wechseln"
          items={items}
          activeKey="today"
          onSelect={onSelect}
        />
      </>,
    );
    const bar = screen.getByRole('navigation', { name: 'Hauptnavigation' });
    const side = screen.getByRole('navigation', { name: 'Seitenleiste' });
    for (const link of [
      within(bar).getByRole('link', { name: 'Heute' }),
      within(side).getByRole('link', { name: 'Rezepte' }),
    ]) {
      link.focus();
      fireEvent.keyDown(link, { key: 'Enter', code: 'Enter' });
      fireEvent.keyUp(link, { key: 'Enter', code: 'Enter' });
    }
    expect(onSelect.mock.calls).toEqual([['today'], ['recipes']]);
  });

  it('Y11-11: the sidebar is a named navigation, its areas links', () => {
    render(
      <Sidebar
        label="Hauptnavigation"
        brand="WG"
        brandLabel="WG, Haushalt wechseln"
        items={items}
        activeKey="today"
        onSelect={() => undefined}
      />,
    );
    const nav = screen.getByRole('navigation', { name: 'Hauptnavigation' });
    expect(within(nav).getByRole('link', { name: 'Heute' }).getAttribute('aria-current')).toBe(
      'page',
    );
    expect(screen.queryByRole('tab')).toBeNull();
  });

  it('AC-024: a page is the main landmark, focusable for the skip link', () => {
    render(
      <Screen testID="page" header={header}>
        <Text>Inhalt</Text>
      </Screen>,
    );
    const main = screen.getByRole('main');
    expect(main).toBe(screen.getByTestId('page'));
    expect(main.getAttribute('tabindex')).toBe('-1');
  });

  it('AC-026: the page title is a heading of level 1', () => {
    render(
      <Screen testID="page" header={header}>
        <Text>Inhalt</Text>
      </Screen>,
    );
    expect(screen.getByRole('heading', { name: 'Rezepte', level: 1 })).toBeTruthy();
  });

  it('AC-025 (Y11-12): on a phone the head comes before the content in reading order', () => {
    setWindow(390, 844);
    render(
      <Screen testID="page" header={header}>
        <Text>Inhalt</Text>
      </Screen>,
    );
    const title = screen.getByRole('heading', { name: 'Rezepte' });
    const content = screen.getByText('Inhalt');
    expect(title.compareDocumentPosition(content) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('spec 0220, AC-007 (Y15-02): on a phone search and filters come before the content when tabbed through, and lie over it', () => {
    setWindow(390, 844);
    for (const toolbarSwipes of [false, true]) {
      const view = render(
        <Screen
          header={header}
          toolbar={<Text>Suche</Text>}
          toolbarSwipes={toolbarSwipes}
          tabSwipe={{ index: 0, count: 2, onStep: () => undefined }}
        >
          <Text>Inhalt</Text>
        </Screen>,
      );
      const bar = screen.getByTestId('screen-toolbar');
      const content = screen.getByText('Inhalt');
      expect(bar.compareDocumentPosition(content) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      // First in the document, it still paints over the content and under the page's head.
      expect(Number(bar.style.zIndex)).toBeGreaterThan(0);
      expect(Number(screen.getByTestId('screen-chrome').style.zIndex)).toBeGreaterThan(
        Number(bar.style.zIndex),
      );
      view.unmount();
    }
  });
});
