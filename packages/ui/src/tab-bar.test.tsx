import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { safeArea } from '../test/mocks/safe-area';
import { pointer } from '../test/setup';
import { InfiniteList } from './infinite-list';
import { Text } from './primitives';
import { Screen, ScreenHeader } from './shell';
import { TabBar, type NavItem } from './tab-bar';
import { BarRoomContext, DockHostContext, useTabBarRoom } from './tab-bar-room';
import { ThemeProvider } from './theme-context';
import { getTheme } from './themes';
import { TOOLTIP_DELAY } from './tooltip';

const items: NavItem[] = [
  { key: 'index', label: 'Übersicht', icon: 'house' },
  { key: 'rezepte', label: 'Erleben', icon: 'heart-handshake' },
  { key: 'starten', label: 'Training starten', icon: 'plus', action: true },
  { key: 'liste', label: 'Liste', icon: 'shopping-basket' },
];
const agent: NavItem = {
  key: 'agent',
  label: 'KI-Agent',
  icon: 'sparkles',
  tone: 'ki',
  featured: true,
};
const nothing = () => undefined;
const gutter = getTheme('markthalle', 'light').shape.gutter;
const mark = () => screen.getByTestId('bar-mark');

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  safeArea.insets = { top: 0, right: 0, bottom: 0, left: 0 };
  vi.useRealTimers();
});

describe('TabBar floats with icons only (spec 0227, REQ-001)', () => {
  it('AC-001, AC-002: no label to be seen, the names on links and the action, targets of 48 pt', () => {
    render(<TabBar items={items} activeKey="index" onSelect={nothing} label="Hauptnavigation" />);
    const bar = screen.getByRole('navigation', { name: 'Hauptnavigation' });
    expect(bar.textContent).toBe('');
    expect(within(bar).getAllByRole('link')).toHaveLength(3);
    expect(within(bar).getByRole('link', { name: 'Übersicht' }).getAttribute('aria-current')).toBe(
      'page',
    );
    expect(within(bar).getByRole('button', { name: 'Training starten' })).toBeTruthy();
    // As wide as the content, 60 high less the inset of 6 around the targets; five of them at 360.
    expect((bar.parentElement as HTMLElement).style.paddingLeft).toBe(`${gutter}px`);
    const row = bar.lastElementChild as HTMLElement;
    expect(row.style.height).toBe('60px');
    expect(row.style.paddingLeft).toBe('6px');
    expect((360 - 2 * gutter - 2 * 6) / 5).toBeGreaterThanOrEqual(44);
  });

  it('AC-003: a held finger shows the name until shortly after it lets go, and selects nothing', () => {
    const onSelect = vi.fn();
    render(<TabBar items={items} activeKey="index" onSelect={onSelect} />);
    const tab = screen.getByTestId('tab-rezepte');
    const touch = { identifier: 1, target: tab, pageX: 10, pageY: 10, clientX: 10, clientY: 10 };
    fireEvent.touchStart(tab, { touches: [touch], changedTouches: [touch] });
    act(() => vi.advanceTimersByTime(700));
    expect(screen.getByRole('tooltip').textContent).toBe('Erleben');
    fireEvent.touchEnd(tab, { touches: [], changedTouches: [touch] });
    fireEvent.click(tab);
    expect(onSelect).not.toHaveBeenCalled();
    act(() => vi.advanceTimersByTime(500));
    expect(screen.queryByRole('tooltip')).not.toBeNull();
    act(() => vi.advanceTimersByTime(1000));
    expect(screen.queryByRole('tooltip')).toBeNull();
  });

  it('AC-003: a resting mouse shows the name', () => {
    pointer.fine = true;
    render(<TabBar items={items} activeKey="index" onSelect={nothing} />);
    fireEvent.pointerEnter(screen.getByTestId('tab-liste'), { pointerType: 'mouse' });
    act(() => vi.advanceTimersByTime(TOOLTIP_DELAY));
    expect(screen.getByRole('tooltip').textContent).toBe('Liste');
  });
});

describe('The mark behind the chosen tab (spec 0227, REQ-002)', () => {
  it('AC-005, AC-006: stands behind the active tab, glides to the next one, and goes where no tab is active', () => {
    const { rerender } = render(<TabBar items={items} activeKey="index" onSelect={nothing} />);
    expect(mark().style.width).toBe('25%');
    expect(mark().style.transform).toBe('translateX(0%)');
    expect(mark().style.opacity).toBe('1');
    rerender(<TabBar items={items} activeKey="liste" onSelect={nothing} />);
    expect(mark().style.transform).toBe('translateX(300%)');
    expect(mark().style.transitionProperty).toContain('transform');
    // "Verwalten": it fades where it stands and comes back at its new place, without travelling.
    rerender(<TabBar items={items} activeKey="" onSelect={nothing} />);
    expect(mark().style.opacity).toBe('0');
    expect(mark().style.transform).toBe('translateX(300%)');
    rerender(<TabBar items={items} activeKey="rezepte" onSelect={nothing} />);
    expect(mark().style.transform).toBe('translateX(100%)');
    expect(mark().style.transitionProperty).not.toContain('transform');
  });

  it('AC-005: ink in "Frisch", a soft ground elsewhere, the agent’s own tone for its tab', () => {
    const ground = (themeId: 'frisch' | 'wolke' | 'markthalle', activeKey: string) => {
      const view = render(
        <ThemeProvider themeId={themeId} mode="light">
          <TabBar items={[...items, agent]} activeKey={activeKey} onSelect={nothing} />
        </ThemeProvider>,
      );
      const color = mark().style.backgroundColor;
      view.unmount();
      return color;
    };
    expect(ground('frisch', 'liste')).toBe('rgb(21, 21, 27)');
    expect(ground('markthalle', 'liste')).toBe('rgb(241, 217, 205)');
    expect(ground('wolke', 'liste')).toBe('rgb(237, 209, 216)');
    expect(ground('markthalle', 'agent')).toBe('rgb(235, 225, 238)');
  });
});

/** A page in the tabs: the room of the bar around it, as the frame of an experience sets it. */
function Page(props: { children: React.ReactNode }) {
  return (
    <BarRoomContext.Provider value={useTabBarRoom()}>{props.children}</BarRoomContext.Provider>
  );
}
const scrollerOf = (node: Element): HTMLElement => {
  for (let at = node.parentElement; at; at = at.parentElement) {
    const { overflowY } = getComputedStyle(at);
    if (overflowY === 'auto' || overflowY === 'scroll') return at;
  }
  throw new Error('no scroll area');
};
const end = (area: Element) => area.querySelector<HTMLElement>('[data-bar-room="end"]');

describe('The page runs on under the bar (spec 0227, REQ-003)', () => {
  it('AC-008: a page keeps the bar’s room at the end of what it scrolls', () => {
    safeArea.insets = { top: 0, right: 0, bottom: 34, left: 0 };
    render(
      <Page>
        <Screen header={<ScreenHeader title="Haushalt" />}>
          <Text>Glühbirne tauschen</Text>
        </Screen>
      </Page>,
    );
    expect(end(scrollerOf(screen.getByText('Glühbirne tauschen')))?.style.height).toBe('94px');
  });

  it('AC-008: a list that scrolls the page keeps it too', () => {
    render(
      <Page>
        <Screen header={<ScreenHeader title="Artikel" />} scroll={false} style={{ flex: 1 }}>
          <InfiniteList
            data={['Kaffee']}
            keyExtractor={(name) => name}
            renderItem={(name) => <Text>{name}</Text>}
          />
        </Screen>
      </Page>,
    );
    expect(end(scrollerOf(screen.getByText('Kaffee')))?.style.height).toBe('72px');
  });

  it('AC-008: a page without the bar keeps no room', () => {
    render(
      <Screen header={<ScreenHeader title="Kochen" />}>
        <Text>Schritt 1</Text>
      </Screen>,
    );
    expect(document.querySelector('[data-bar-room]')).toBeNull();
  });

  it('AC-016: the room goes with the keyboard, as the bar does', () => {
    render(
      <Page>
        <Screen header={<ScreenHeader title="Haushalt" />}>
          <Text>Anstehend</Text>
        </Screen>
      </Page>,
    );
    expect(end(document.body)?.hasAttribute('data-keyboard-hides')).toBe(true);
  });

  it('AC-014, AC-016: a floating footer shares one pane of glass with the bar, whose part goes with the keyboard', () => {
    const docks: boolean[] = [];
    const view = render(
      <Page>
        <DockHostContext.Provider value={(docked) => docks.push(docked)}>
          <Screen
            header={<ScreenHeader title="Einkaufsliste" />}
            footerFloats
            footer={<Text>Was fehlt?</Text>}
          >
            <Text>Bananen</Text>
          </Screen>
        </DockHostContext.Provider>
      </Page>,
    );
    const dock = screen.getByTestId('bar-dock');
    expect(dock.textContent).toBe('Was fehlt?');
    const part = dock.querySelector<HTMLElement>('[data-bar-room="dock"]');
    expect(part?.style.height).toBe('60px');
    expect(part?.hasAttribute('data-keyboard-hides')).toBe(true);
    // What is left of the room lies below what glides with the keyboard, and goes with it too.
    const below = dock.parentElement?.nextElementSibling as HTMLElement;
    expect(below.dataset.barRoom).toBe('below');
    expect(below.style.height).toBe('4px');
    expect(dock.style.marginBottom).toBe('8px');
    expect(below.hasAttribute('data-keyboard-hides')).toBe(true);
    // The bar is told, and told again when the page goes.
    expect(docks).toEqual([true]);
    view.unmount();
    expect(docks).toEqual([true, false]);
  });

  it('AC-014: docked, the bar draws no glass of its own; what stands in it lies above the icons', () => {
    const { rerender } = render(<TabBar items={items} activeKey="liste" onSelect={nothing} />);
    const glass = () => screen.getByTestId('bar-glass').style;
    expect(glass().opacity).toBe('1');
    // Into the page's glass it fades; when that is gone it is there at once.
    rerender(<TabBar items={items} activeKey="liste" onSelect={nothing} docked />);
    expect(glass().opacity).toBe('0');
    expect(glass().transitionDuration).toBe('200ms');
    rerender(<TabBar items={items} activeKey="index" onSelect={nothing} />);
    expect(glass().opacity).toBe('1');
    expect(glass().transitionDuration).toBe('');
    rerender(
      <TabBar items={items} activeKey="liste" onSelect={nothing} inside={<Text>0:23</Text>} />,
    );
    expect(screen.getByRole('navigation').textContent).toBe('0:23');
  });
});
