import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { SharedValue } from 'react-native-reanimated';

import { makeShared, sharedLog } from '../test/mocks/reanimated';
import { ChoiceChips, Menu, ViewTabs, type MenuOption } from './choice';
import type { GlidePart } from './swipe-glide';
import { TabSwipeMotionContext } from './tab-arrival';
import { arriveFromSide } from './tab-swipe-area';
import { ThemeProvider } from './theme-context';

const TABS = [
  { value: 'a', label: 'Alle' },
  { value: 'b', label: 'Favoriten' },
  { value: 'c', label: 'Zuletzt' },
] as const;
type TabValue = (typeof TABS)[number]['value'];

// react-native-web reports `onLayout` through a ResizeObserver, which jsdom lacks: this one lets a
// test say when the observed views changed size. The element sizes come from `offset*`.
const observed = new Set<Element>();
let notify: ((entries: { target: Element }[]) => void) | undefined;
class TestResizeObserver {
  constructor(callback: (entries: { target: Element }[]) => void) {
    notify = callback;
  }
  observe(node: Element) {
    observed.add(node);
  }
  unobserve(node: Element) {
    observed.delete(node);
  }
  disconnect() {
    observed.clear();
  }
}
Object.defineProperty(window, 'ResizeObserver', { configurable: true, value: TestResizeObserver });

function setBox(node: Element, box: { left?: number; width?: number }) {
  Object.defineProperty(node, 'offsetLeft', { configurable: true, value: box.left ?? 0 });
  Object.defineProperty(node, 'offsetWidth', { configurable: true, value: box.width ?? 0 });
}

/** Reports the layout of every observed view; the measurements arrive on a timer. */
function layoutAll() {
  act(() => {
    notify?.([...observed].map((target) => ({ target })));
    vi.runAllTimers();
  });
}

afterEach(() => {
  vi.useRealTimers();
});

describe('ViewTabs (spec 0005, D1)', () => {
  it('spec 0227, Nachtrag: a row drawn anew has its line in the first frame, at the known places', () => {
    vi.useFakeTimers();
    const row = (value: TabValue) => (
      <ViewTabs
        options={[...TABS]}
        value={value}
        onChange={() => undefined}
        label="Neu gezeichnet"
        testID="redrawn"
      />
    );
    const first = render(row('a'));
    TABS.forEach((tab, at) =>
      setBox(screen.getByTestId(`redrawn-${tab.value}`), { left: at * 100, width: 60 }),
    );
    layoutAll();
    first.unmount();
    // Another page's row, as after a swipe in "Erleben": nothing has reported a layout yet.
    render(row('b'));
    const line = screen.getByTestId('redrawn-line');
    expect(line.style.width).toBe('60px');
    expect(line.parentElement).toBe(screen.getByRole('tablist'));
  });

  it('a tab list named by its label; the active tab is selected and takes the Tab key', () => {
    render(<ViewTabs options={[...TABS]} value="b" onChange={() => undefined} label="Ansicht" />);
    const list = screen.getByRole('tablist', { name: 'Ansicht' });
    const tabs = within(list).getAllByRole('tab');
    expect(tabs.map((tab) => tab.getAttribute('aria-selected'))).toEqual([
      'false',
      'true',
      'false',
    ]);
    expect(tabs.map((tab) => tab.getAttribute('tabindex'))).toEqual(['-1', '0', '-1']);
  });

  it('review 03.12., finding 43: a short tab ("Alle") reaches out sideways for the finger', () => {
    render(<ViewTabs options={[...TABS]} value="a" onChange={() => undefined} label="Ansicht" />);
    const tab = screen.getAllByRole('tab')[0] as HTMLElement;
    const area = tab.querySelector('[data-hit-area]') as HTMLElement | null;
    expect(area?.style.left).toBe('-8px');
    expect(area?.style.right).toBe('-8px');
  });

  it('a tap on a tab chooses it', () => {
    const onChange = vi.fn();
    render(
      <ViewTabs options={[...TABS]} value="a" onChange={onChange} label="Ansicht" testID="v" />,
    );
    fireEvent.click(screen.getByTestId('v-c'));
    expect(onChange).toHaveBeenCalledWith('c');
  });

  it('arrow keys move and wrap, Home and End jump, and the focus follows', () => {
    const onChange = vi.fn();
    render(
      <ViewTabs<TabValue> options={[...TABS]} value="a" onChange={onChange} label="Ansicht" />,
    );
    const list = screen.getByRole('tablist');
    fireEvent.keyDown(list, { key: 'ArrowRight' });
    expect(document.activeElement).toBe(screen.getByRole('tab', { name: 'Favoriten' }));
    fireEvent.keyDown(list, { key: 'ArrowLeft' });
    expect(document.activeElement).toBe(screen.getByRole('tab', { name: 'Zuletzt' }));
    fireEvent.keyDown(list, { key: 'End' });
    fireEvent.keyDown(list, { key: 'Home' });
    fireEvent.keyDown(list, { key: 'Enter' });
    expect(onChange.mock.calls).toEqual([['b'], ['c'], ['c'], ['a']]);
  });

  it('review 03.12., finding 18: tabs that do not fit fade out at the edge where more follow', () => {
    vi.useFakeTimers();
    const options = [...TABS, { value: 'd', label: 'Archiv' } as const];
    render(
      <ViewTabs
        options={options}
        value="a"
        onChange={() => undefined}
        label="Ansicht"
        testID="v"
      />,
    );
    const list = screen.getByRole('tablist');
    const content = list.parentElement as HTMLElement;
    const scroller = content.parentElement as HTMLElement;
    setBox(scroller, { width: 200 });
    setBox(content, { width: 380 });
    layoutAll();
    const style = scroller.getAttribute('style') ?? '';
    expect(style).toContain(
      'mask-image: linear-gradient(to right, transparent 0px, rgb(0, 0, 0) 0px',
    );
    expect(style).toContain('transparent 100%');
  });

  it('AC-024: a chosen tab that is cut off scrolls into view, a visible one does not', () => {
    vi.useFakeTimers();
    const options = [...TABS, { value: 'd', label: 'Archiv' } as const];
    const { rerender } = render(
      <ViewTabs
        options={options}
        value="a"
        onChange={() => undefined}
        label="Ansicht"
        testID="v"
      />,
    );
    const list = screen.getByRole('tablist');
    const scroller = list.parentElement?.parentElement as HTMLElement;
    const scroll = vi.fn();
    Object.defineProperty(scroller, 'scroll', { configurable: true, value: scroll });
    setBox(scroller, { width: 200 });
    options.forEach((option, index) => {
      setBox(screen.getByTestId(`v-${option.value}`), { left: index * 100, width: 80 });
    });
    layoutAll();
    expect(scroll).not.toHaveBeenCalled();

    // "Archiv" spans 300–380 in a 200 wide viewport: scroll so it ends 16 before the edge.
    rerender(
      <ViewTabs
        options={options}
        value="d"
        onChange={() => undefined}
        label="Ansicht"
        testID="v"
      />,
    );
    expect(scroll).toHaveBeenLastCalledWith({ top: 0, left: 196, behavior: 'smooth' });

    // Scrolled to 196, "Alle" (0–80) is cut off on the left.
    Object.defineProperty(scroller, 'scrollLeft', { configurable: true, value: 196 });
    fireEvent.scroll(scroller);
    rerender(
      <ViewTabs
        options={options}
        value="a"
        onChange={() => undefined}
        label="Ansicht"
        testID="v"
      />,
    );
    expect(scroll).toHaveBeenLastCalledWith({ top: 0, left: 0, behavior: 'smooth' });
  });

  describe('spec 0089, REQ-004: the line glides to the chosen tab', () => {
    const tabs = (value: TabValue) => (
      <ViewTabs
        options={[...TABS]}
        value={value}
        onChange={() => undefined}
        label="Ansicht"
        testID="v"
      />
    );
    const measureTabs = () => {
      TABS.forEach((option, index) => {
        setBox(screen.getByTestId(`v-${option.value}`), {
          left: index * 100,
          width: 60 + index * 10,
        });
      });
      layoutAll();
    };

    it('before the tabs are measured the line stands under the chosen tab', () => {
      render(tabs('b'));
      expect(within(screen.getByTestId('v-b')).getByTestId('v-line')).toBeTruthy();
    });

    it('AC-009: once measured, one line moves from tab to tab and takes the width of the word', () => {
      vi.useFakeTimers();
      const { rerender } = render(tabs('a'));
      measureTabs();
      const line = () => screen.getByTestId('v-line');
      expect(within(screen.getByTestId('v-a')).queryByTestId('v-line')).toBeNull();
      expect(line().style.transform).toBe('translateX(0px)');
      expect(line().style.width).toBe('60px');
      rerender(tabs('c'));
      // The mock's animated styles follow on the next render; the glide itself jumps to its end.
      rerender(tabs('c'));
      expect(line().style.transform).toBe('translateX(200px)');
      expect(line().style.width).toBe('80px');
    });

    it('AC-009: on its way between two tabs the line stretches across both (the finger half way)', () => {
      vi.useFakeTimers();
      // The stand-in's shared values are plain objects with the same get/set.
      const shared = (value: number) => makeShared(value) as unknown as SharedValue<number>;
      const motion = {
        offset: shared(-195),
        width: shared(390),
        index: shared(0),
        parts: new Set<GlidePart>(),
        count: 3,
      };
      render(
        <TabSwipeMotionContext.Provider value={motion}>{tabs('a')}</TabSwipeMotionContext.Provider>,
      );
      measureTabs();
      const line = screen.getByTestId('v-line');
      // Half way from "Alle" (0–60) to "Favoriten" (100–170): left a quarter, right three quarters.
      expect(line.style.transform).toBe('translateX(25px)');
      expect(line.style.width).toBe(`${60 + 110 * 0.75 - 25}px`);
    });

    it('spec 0236, AC-003: after the release it glides with the content, stretched, not laid out', () => {
      vi.useFakeTimers();
      const shared = (value: number) => makeShared(value) as unknown as SharedValue<number>;
      const parts = new Set<GlidePart>();
      const motion = {
        offset: shared(-195),
        width: shared(390),
        index: shared(0),
        parts,
        count: 3,
      };
      const view = () => (
        <TabSwipeMotionContext.Provider value={motion}>{tabs('a')}</TabSwipeMotionContext.Provider>
      );
      const { rerender, unmount } = render(view());
      measureTabs();
      const line = screen.getByTestId('v-line');
      const [part] = [...parts];
      expect(part?.node()).toBe(line);
      // Half way the line is 117.5 wide; it keeps that while the browser draws its way.
      part?.hold?.(true);
      expect(part?.style(-195)).toEqual({ transform: 'translateX(25px) scaleX(1)' });
      expect(part?.style(-390)).toEqual({ transform: `translateX(100px) scaleX(${70 / 117.5})` });
      motion.offset.set(-390);
      rerender(view());
      expect(line.style.width).toBe('117.5px');
      part?.hold?.(false);
      rerender(view());
      expect(line.style.width).toBe('70px');
      unmount();
      expect(parts.size).toBe(0);
    });

    describe('spec 0186, REQ-006 (N10-07): a window whose tabs follow its swiped content', () => {
      const shared = (value: number) => makeShared(value) as unknown as SharedValue<number>;
      const motion = () => ({
        offset: shared(0),
        width: shared(390),
        index: shared(0),
        parts: new Set<GlidePart>(),
        count: 3,
      });
      const view = (moving: ReturnType<typeof motion>, value: TabValue) => (
        <TabSwipeMotionContext.Provider value={moving}>
          {tabs(value)}
        </TabSwipeMotionContext.Provider>
      );
      afterEach(() => {
        sharedLog.on = false;
        sharedLog.values = [];
      });

      it('AC-007: the tab a swipe brought keeps the line where the content took it, no glide back', () => {
        vi.useFakeTimers();
        // Long past for every test after this one: the arrival it leaves has expired there.
        vi.setSystemTime(new Date(2000, 0, 1));
        const moving = motion();
        const { rerender } = render(view(moving, 'a'));
        measureTabs();
        // The content stands one tab on; the swipe reported its new tab (no TabArrivalContext).
        moving.offset.set(-390);
        arriveFromSide(1);
        sharedLog.on = true;
        rerender(view(moving, 'b'));
        // A glide would start one tab back, under "Alle".
        expect(sharedLog.values).not.toContain(-1);
      });

      it('AC-007: a tap on a tab still glides the line there', () => {
        vi.useFakeTimers();
        const moving = motion();
        const { rerender } = render(view(moving, 'a'));
        measureTabs();
        sharedLog.on = true;
        rerender(view(moving, 'b'));
        expect(sharedLog.values).toContain(-1);
      });
    });
  });
});

describe('ChoiceChips', () => {
  const MEALS = [
    { value: 'mittag', label: 'Mittag' },
    { value: 'abend', label: 'Abend', detail: '18 Uhr' },
  ];

  it('a radio group named by its label: exactly the chosen chip is checked', () => {
    const onChange = vi.fn();
    render(
      <ChoiceChips
        options={MEALS}
        value="mittag"
        onChange={onChange}
        label="Mahlzeit"
        testID="m"
      />,
    );
    const group = screen.getByRole('radiogroup', { name: 'Mahlzeit' });
    const radios = within(group).getAllByRole('radio');
    expect(radios.map((radio) => radio.getAttribute('aria-checked'))).toEqual(['true', 'false']);
    expect(screen.getByRole('radio', { name: 'Abend 18 Uhr' })).toBe(screen.getByTestId('m-abend'));
    fireEvent.click(radios[1] as HTMLElement);
    expect(onChange).toHaveBeenCalledWith('abend');
  });

  it('spec 0137, AC-022: a person chip shows her colour as a dot', () => {
    render(
      <ChoiceChips
        options={[
          { value: 'all', label: 'Alle' },
          { value: 'me', label: 'Nur ich', dot: 'lime' },
        ]}
        value="all"
        onChange={() => undefined}
        label="Personen"
        testID="p"
      />,
    );
    expect(screen.getByTestId('p-me-dot')).toBeTruthy();
    expect(screen.queryByTestId('p-all-dot')).toBeNull();
  });

  it('disabled: the chosen value still shows, nothing changes', () => {
    const onChange = vi.fn();
    render(
      <ChoiceChips
        options={MEALS}
        value="abend"
        onChange={onChange}
        label="Mahlzeit"
        disabled
        hint="Offline"
        fill
      />,
    );
    const radios = screen.getAllByRole('radio');
    expect(radios.map((radio) => radio.getAttribute('aria-disabled'))).toEqual(['true', 'true']);
    expect(screen.getByRole('radio', { name: 'Abend 18 Uhr' }).getAttribute('aria-checked')).toBe(
      'true',
    );
    fireEvent.click(radios[0] as HTMLElement);
    expect(onChange).not.toHaveBeenCalled();
  });
});

const SORT: MenuOption<'recent' | 'name' | 'rating'>[] = [
  { value: 'recent', label: 'Zuletzt' },
  { value: 'name', label: 'Name' },
  { value: 'rating', label: 'Bewertung', disabled: true, hint: 'Noch keine Bewertungen' },
];

function renderSort(onChange = vi.fn(), value: 'recent' | 'name' | 'rating' | undefined = 'name') {
  render(
    <Menu
      label="Name"
      accessibilityLabel="Sortierung: Name"
      icon="arrow-up-down"
      options={SORT}
      value={value}
      onChange={onChange}
      testID="sort"
    />,
  );
  return { onChange, trigger: screen.getByTestId('sort') };
}

async function openMenu(trigger: HTMLElement) {
  fireEvent.click(trigger);
  return screen.findByRole('menu');
}

describe('Menu (spec 0010, spec 0019 REQ-004)', () => {
  it('review 0031: a greyed-out option says why on the web', async () => {
    const { trigger } = renderSort();
    const menu = await openMenu(trigger);
    const rating = within(menu).getByRole('menuitemradio', { name: 'Bewertung' });
    expect(rating.getAttribute('aria-description')).toBe('Noch keine Bewertungen');
  });

  it('review 03.12., finding 13: disabled, the button itself is greyed out, says why and opens nothing', async () => {
    render(
      <Menu
        trigger="create"
        label="Neu"
        accessibilityLabel="Neu anlegen"
        disabled
        hint="Offline – zum Bearbeiten brauchst du Netz"
        options={SORT}
        onChange={() => undefined}
        testID="neu"
      />,
    );
    const trigger = screen.getByTestId('neu');
    expect(trigger.getAttribute('aria-disabled')).toBe('true');
    expect(trigger.getAttribute('aria-description')).toBe(
      'Offline – zum Bearbeiten brauchst du Netz',
    );
    fireEvent.click(trigger);
    await act(async () => {
      await Promise.resolve();
    });
    expect(screen.queryByRole('menu')).toBeNull();
  });

  it('spec 0217, AC-005 (T15-03): a finger on the trigger leaves the cursor in the field, so the keyboard goes first', () => {
    const { trigger } = renderSort();
    expect(trigger.getAttribute('data-keeps-field')).toBe('true');
  });

  it('spec 0217, AC-006: without a keyboard it opens at once', async () => {
    const { trigger } = renderSort();
    const menu = await openMenu(trigger);
    expect(menu).toBeTruthy();
  });

  it('the trigger is a button that says it opens a closed menu', () => {
    const { trigger } = renderSort();
    expect(trigger.getAttribute('role')).toBe('button');
    expect(trigger.getAttribute('aria-label')).toBe('Sortierung: Name');
    expect(trigger.getAttribute('aria-haspopup')).toBe('menu');
    expect(trigger.getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByRole('menu')).toBeNull();
  });

  it('opens at its trigger: a choice marks the current entry, a disabled one says why', async () => {
    const { trigger } = renderSort();
    const menu = await openMenu(trigger);
    expect(menu.getAttribute('aria-label')).toBe('Sortierung: Name');
    expect(trigger.getAttribute('aria-expanded')).toBe('true');
    const items = within(menu).getAllByRole('menuitemradio');
    expect(items.map((item) => item.getAttribute('aria-checked'))).toEqual([
      'false',
      'true',
      'false',
    ]);
    expect(items[2]?.getAttribute('aria-disabled')).toBe('true');
    expect(within(menu).getByText('Noch keine Bewertungen')).toBeTruthy();
  });

  it('a long entry gets the wide menu, so it stays on one line ("Einen Tag später · Di 15.12.")', async () => {
    render(
      <Menu
        label="Später"
        accessibilityLabel="Später"
        options={[{ value: 'plus1', label: 'Einen Tag später · Di 15.12.' }]}
        onChange={vi.fn()}
      />,
    );
    const menu = await openMenu(screen.getByRole('button', { name: 'Später' }));
    expect(menu.style.width).toBe('260px');
  });

  it('AC-010: opened by mouse or finger, no entry takes the focus', async () => {
    const { trigger } = renderSort();
    const menu = await openMenu(trigger);
    await act(() => new Promise<void>((resolve) => requestAnimationFrame(() => resolve())));
    expect(menu.contains(document.activeElement)).toBe(false);
  });

  it('choosing an entry reports it, closes the menu and gives the focus back', async () => {
    const { trigger, onChange } = renderSort();
    await openMenu(trigger);
    fireEvent.click(screen.getByTestId('sort-recent'));
    expect(onChange).toHaveBeenCalledWith('recent');
    expect(trigger.getAttribute('aria-expanded')).toBe('false');
    expect(document.activeElement).toBe(trigger);
  });

  it('a disabled entry cannot be chosen', async () => {
    const { trigger, onChange } = renderSort();
    await openMenu(trigger);
    fireEvent.click(screen.getByTestId('sort-rating'));
    expect(onChange).not.toHaveBeenCalled();
  });

  it('a tap outside closes without choosing', async () => {
    const { trigger, onChange } = renderSort();
    await openMenu(trigger);
    const backdrop = screen
      .getAllByRole('button', { name: 'Sortierung: Name' })
      .find((button) => button !== trigger);
    fireEvent.click(backdrop as HTMLElement);
    expect(onChange).not.toHaveBeenCalled();
    expect(trigger.getAttribute('aria-expanded')).toBe('false');
  });

  it('Escape closes only the menu, stops there and focuses the trigger', async () => {
    const { trigger } = renderSort();
    await openMenu(trigger);
    const below = vi.fn();
    document.addEventListener('keyup', below);
    fireEvent.keyUp(document.body, { key: 'a' });
    expect(trigger.getAttribute('aria-expanded')).toBe('true');
    fireEvent.keyUp(document.body, { key: 'Escape' });
    document.removeEventListener('keyup', below);
    expect(trigger.getAttribute('aria-expanded')).toBe('false');
    expect(document.activeElement).toBe(trigger);
    expect(below).toHaveBeenCalledTimes(1);
  });

  it('Escape closes the menu from the moment it is on screen', async () => {
    const { trigger } = renderSort();
    // The observer runs right after the menu is drawn, before React's passive effects.
    const pressed = new Promise<void>((resolve) => {
      const observer = new MutationObserver(() => {
        if (!document.querySelector('[role="menu"]')) return;
        observer.disconnect();
        document.body.dispatchEvent(new KeyboardEvent('keyup', { key: 'Escape', bubbles: true }));
        resolve();
      });
      observer.observe(document.body, { childList: true, subtree: true });
    });
    // As in a browser: without act, which would run the effects at once.
    trigger.click();
    await pressed;
    await waitFor(() => expect(trigger.getAttribute('aria-expanded')).toBe('false'));
  });

  it('AC-011: opened with the keyboard, the current entry gets the focus', async () => {
    const { trigger } = renderSort();
    act(() => trigger.focus());
    await openMenu(trigger);
    await waitFor(() => expect(document.activeElement).toBe(screen.getByTestId('sort-name')));
  });

  it('keyboard: arrows move and wrap, Home and End jump; Space picks the focused choice', async () => {
    const { trigger, onChange } = renderSort();
    const menu = await openMenu(trigger);
    const item = (value: string) => screen.getByTestId(`sort-${value}`);
    act(() => item('recent').focus());
    fireEvent.keyDown(menu, { key: 'ArrowUp' });
    expect(document.activeElement).toBe(item('rating'));
    fireEvent.keyDown(menu, { key: 'ArrowDown' });
    expect(document.activeElement).toBe(item('recent'));
    fireEvent.keyDown(menu, { key: 'End' });
    expect(document.activeElement).toBe(item('rating'));
    fireEvent.keyDown(menu, { key: 'Home' });
    expect(document.activeElement).toBe(item('recent'));
    fireEvent.keyDown(menu, { key: 'x' });
    fireEvent.keyUp(menu, { key: 'ArrowDown' });
    expect(onChange).not.toHaveBeenCalled();
    fireEvent.keyDown(menu, { key: 'ArrowDown' });
    fireEvent.keyUp(menu, { key: ' ' });
    expect(onChange).toHaveBeenCalledWith('name');
    expect(trigger.getAttribute('aria-expanded')).toBe('false');
  });

  it('keyboard: Space on a disabled entry picks nothing', async () => {
    const { trigger, onChange } = renderSort();
    const menu = await openMenu(trigger);
    act(() => screen.getByTestId('sort-rating').focus());
    fireEvent.keyUp(menu, { key: ' ' });
    expect(onChange).not.toHaveBeenCalled();
  });

  it('without a value it is a list of actions behind an icon (spec 0010)', async () => {
    const onChange = vi.fn();
    render(
      <Menu
        trigger="icon"
        label="Mehr"
        accessibilityLabel="Weitere Aktionen"
        options={[
          { value: 'copy', label: 'Kopieren' },
          { value: 'delete', label: 'Löschen' },
        ]}
        onChange={onChange}
        testID="more"
      />,
    );
    const trigger = screen.getByRole('button', { name: 'Weitere Aktionen' });
    expect(screen.queryByText('Mehr')).toBeNull();
    const menu = await openMenu(trigger);
    const items = within(menu).getAllByRole('menuitem');
    expect(items.map((item) => item.getAttribute('aria-checked'))).toEqual([null, null]);
    act(() => items[0]?.focus());
    // Space on an action is the pressable's own, not the menu's.
    fireEvent.keyUp(menu, { key: ' ' });
    expect(onChange).not.toHaveBeenCalled();
    fireEvent.click(items[1] as HTMLElement);
    expect(onChange).toHaveBeenCalledWith('delete');
  });

  it('spec 0075, AC-064: in "Wolke" the ⋯ sits on the same soft bubble as the other icon buttons', () => {
    render(
      <ThemeProvider themeId="wolke" mode="light">
        <Menu
          trigger="icon"
          label="Mehr"
          accessibilityLabel="Mehr zum Chat"
          options={[{ value: 'copy', label: 'Kopieren' }]}
          onChange={vi.fn()}
        />
      </ThemeProvider>,
    );
    const trigger = screen.getByRole('button', { name: 'Mehr zum Chat' });
    expect(trigger.style.borderTopLeftRadius).toBe('48% 55%');
    expect(trigger.style.backgroundColor).toBe('rgb(248, 220, 227)');
  });

  it('spec 0069, AC-071: the icon of a card in the chat is 44 pt to tap', () => {
    render(
      <Menu
        trigger="icon"
        iconSize={44}
        label="Mehr"
        accessibilityLabel="Mehr zu Lasagne"
        options={[{ value: 'plan', label: 'Einplanen' }]}
        onChange={vi.fn()}
      />,
    );
    const { width, height } = getComputedStyle(
      screen.getByRole('button', { name: 'Mehr zu Lasagne' }),
    );
    expect([width, height]).toEqual(['44px', '44px']);
  });

  it('without a value the first entry gets the keyboard focus', async () => {
    render(
      <Menu
        trigger="icon"
        icon="pencil"
        label="Mehr"
        accessibilityLabel="Weitere Aktionen"
        options={[
          { value: 'copy', label: 'Kopieren' },
          { value: 'delete', label: 'Löschen' },
        ]}
        onChange={() => undefined}
        testID="more"
      />,
    );
    const trigger = screen.getByRole('button', { name: 'Weitere Aktionen' });
    act(() => trigger.focus());
    await openMenu(trigger);
    await waitFor(() => expect(document.activeElement).toBe(screen.getByTestId('more-copy')));
  });

  it('AC-002 (spec 0076): a long menu of actions stands in named groups, its hint once above', async () => {
    const onChange = vi.fn();
    render(
      <Menu
        trigger="create"
        label="Neu"
        accessibilityLabel="Neu anlegen"
        hint="Offline"
        options={[
          { value: 'recipe', label: 'Rezept', group: 'Erleben' },
          { value: 'restaurant', label: 'Restaurant', group: 'Erleben' },
          { value: 'trip', label: 'Reise', group: 'Verwalten', disabled: true },
        ]}
        onChange={onChange}
        testID="new"
      />,
    );
    const menu = await openMenu(screen.getByRole('button', { name: 'Neu anlegen' }));
    expect(within(menu).getAllByText('Erleben')).toHaveLength(1);
    expect(within(menu).getAllByText('Verwalten')).toHaveLength(1);
    expect(within(menu).getAllByText('Offline')).toHaveLength(1);
    expect(within(menu).getAllByRole('menuitem')).toHaveLength(3);
    fireEvent.click(screen.getByTestId('new-trip'));
    expect(onChange).not.toHaveBeenCalled();
    fireEvent.click(screen.getByTestId('new-restaurant'));
    expect(onChange).toHaveBeenCalledWith('restaurant');
  });
});

describe('spec 0173, REQ-002: choice chips leave the cursor in the field', () => {
  it('AC-004: each option is marked', () => {
    render(
      <ChoiceChips
        options={[
          { value: 'a', label: 'Einmalig' },
          { value: 'b', label: 'Wöchentlich' },
        ]}
        value="a"
        onChange={() => undefined}
        label="Rhythmus"
        testID="rhythm"
      />,
    );
    expect(screen.getByTestId('rhythm-b').dataset.keepsField).toBe('true');
  });
});

describe('spec 0176, REQ-002: tabs leave the cursor in the field (E7-01)', () => {
  it('AC-004: each tab is marked, so a tab in a window keeps the field and its keyboard', () => {
    render(
      <ViewTabs
        options={[...TABS]}
        value="a"
        onChange={() => undefined}
        label="Ansicht"
        testID="tabs"
      />,
    );
    for (const tab of screen.getAllByRole('tab')) expect(tab.dataset.keepsField).toBe('true');
  });
});

describe('Menu at its button while the window moves (spec 0178, REQ-011)', () => {
  it('AC-017: the window sinks with the leaving keyboard: the menu goes along with its button', async () => {
    const { trigger } = renderSort();
    let top = 200;
    trigger.getBoundingClientRect = () =>
      ({ top, bottom: top + 36, left: 20, right: 120, height: 36, width: 100 }) as DOMRect;
    const menu = await openMenu(trigger);
    await waitFor(() => expect(menu.style.top).toBe(`${200 + 36 + 6}px`));
    top = 320;
    await waitFor(() => expect(menu.style.top).toBe(`${320 + 36 + 6}px`));
  });

  it('AC-018: the tap sends the keyboard away: the menu opens below its button, where it has room once the keyboard is gone', async () => {
    const shown = {
      height: 300,
      width: 390,
      scale: 1,
      addEventListener() {},
      removeEventListener() {},
    };
    Object.defineProperty(window, 'visualViewport', { value: shown, configurable: true });
    act(() => {
      window.dispatchEvent(new Event('resize'));
    });
    try {
      const { trigger } = renderSort();
      trigger.getBoundingClientRect = () =>
        ({ top: 200, bottom: 236, left: 20, right: 120, height: 36, width: 100 }) as DOMRect;
      const menu = await openMenu(trigger);
      await waitFor(() => expect(menu.style.top).toBe(`${200 + 36 + 6}px`));
    } finally {
      Reflect.deleteProperty(window, 'visualViewport');
      act(() => {
        window.dispatchEvent(new Event('resize'));
      });
    }
  });
});
