import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { glides } from '../test/mocks/glide';
import { Text } from './primitives';
import {
  FilterBar,
  FilterSection,
  unfoldedPanelMaxHeight,
  type FilterBarProps,
} from './filter-bar';

/** The window width react-native-web reads (jsdom has none, i.e. a phone). */
function setWindowWidth(width: number) {
  Object.defineProperty(document.documentElement, 'clientWidth', {
    configurable: true,
    value: width,
  });
  act(() => {
    window.dispatchEvent(new Event('resize'));
  });
}

afterEach(() => setWindowWidth(0));

function renderBar(props: Partial<FilterBarProps> = {}) {
  const onReset = vi.fn();
  render(
    <FilterBar
      search={<Text>Suchfeld</Text>}
      filterLabel="Filter"
      activeCount={0}
      sort={<Text>Sortierung</Text>}
      chips={<Text>Vegan</Text>}
      panel={<Text>Alle Filterfelder</Text>}
      panelTitle="Rezepte filtern"
      resetLabel="Zurücksetzen"
      onReset={onReset}
      applyLabel="8 Rezepte zeigen"
      collapseLabel="Einklappen"
      testID="bar"
      {...props}
    />,
  );
  return { onReset, filter: screen.getByTestId('bar-filter') };
}

describe('FilterBar (spec 0005, REQ-007)', () => {
  it('shows search, filter button, sort and chips; the panel stays closed', () => {
    const { filter } = renderBar();
    expect(screen.getByText('Suchfeld')).toBeTruthy();
    expect(screen.getByText('Sortierung')).toBeTruthy();
    expect(screen.getByText('Vegan')).toBeTruthy();
    expect(filter).toBe(screen.getByRole('button', { name: 'Filter' }));
    expect(filter.getAttribute('aria-pressed')).toBe('false');
    expect(screen.queryByText('Alle Filterfelder')).toBeNull();
  });

  it('spec 0180, AC-023 (S8-13): "Filter" opens a window, so the search field gives up its cursor', () => {
    const { filter } = renderBar({ activeCount: 2 });
    expect(filter.dataset.keepsField).toBeUndefined();
  });

  it('review 03.12., finding 36: below desktop width the view switch stands beside the search; no chip peeks out under it', () => {
    renderBar({ trailing: <Text testID="switch">Ansicht</Text> });
    const search = screen.getByTestId('bar-search-row');
    expect(search.contains(screen.getByTestId('switch'))).toBe(true);
    expect(search.contains(screen.getByText('Suchfeld'))).toBe(true);
    expect(screen.getByTestId('bar-row').contains(screen.getByTestId('switch'))).toBe(false);
  });

  it('Enrico 08.12.: beside the view switch the search row stands above the chip row, so the suggestions under the field show', () => {
    renderBar({ trailing: <Text testID="switch">Ansicht</Text> });
    const search = screen.getByTestId('bar-search-row');
    const row = screen.getByTestId('bar-row');
    expect(Number(search.style.zIndex)).toBeGreaterThan(Number(row.style.zIndex || 0));
  });

  it('spec 0038: on the desktop the view switch stands at the end of the row, outside the chips that scroll', () => {
    setWindowWidth(1440);
    renderBar({ trailing: <Text testID="switch">Ansicht</Text> });
    const row = screen.getByTestId('bar-row');
    const end = screen.getByTestId('switch');
    expect(row.lastElementChild?.contains(end)).toBe(true);
    expect(row.firstElementChild?.contains(screen.getByText('Vegan'))).toBe(true);
    expect(row.firstElementChild?.contains(end)).toBe(false);
  });

  it('the filter button is highlighted while a filter is on', () => {
    const { filter } = renderBar({ filterLabel: 'Filter (1)', activeCount: 1 });
    expect(filter).toBe(screen.getByRole('button', { name: 'Filter (1)' }));
    expect(filter.getAttribute('aria-pressed')).toBe('true');
  });

  it('phone: the panel is a window; its button only closes it, reset resets', () => {
    const { filter, onReset } = renderBar();
    fireEvent.click(filter);
    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getByRole('heading', { name: 'Rezepte filtern' })).toBeTruthy();
    expect(within(dialog).getByText('Alle Filterfelder')).toBeTruthy();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Zurücksetzen' }));
    expect(onReset).toHaveBeenCalledTimes(1);
    act(() => {
      fireEvent.click(within(dialog).getByRole('button', { name: '8 Rezepte zeigen' }));
    });
    expect(screen.queryByText('Alle Filterfelder')).toBeNull();
    expect(onReset).toHaveBeenCalledTimes(1);
  });

  it('phone: closing the window closes the panel', () => {
    const { filter } = renderBar();
    fireEvent.click(filter);
    act(() => {
      fireEvent.click(screen.getByTestId('bar-panel-close'));
    });
    expect(screen.queryByText('Alle Filterfelder')).toBeNull();
  });

  describe('wide screens', () => {
    it('the panel unfolds below the row, no window; "Einklappen" folds it', () => {
      setWindowWidth(1200);
      const { filter, onReset } = renderBar();
      fireEvent.click(filter);
      expect(screen.queryByRole('dialog')).toBeNull();
      expect(within(screen.getByTestId('bar-panel')).getByText('Alle Filterfelder')).toBeTruthy();
      fireEvent.click(screen.getByRole('button', { name: 'Zurücksetzen' }));
      expect(onReset).toHaveBeenCalledTimes(1);
      fireEvent.click(screen.getByRole('button', { name: 'Einklappen' }));
      expect(screen.queryByTestId('bar-panel')).toBeNull();
    });

    it('the filter button toggles the panel', () => {
      setWindowWidth(1200);
      const { filter } = renderBar();
      fireEvent.click(filter);
      expect(screen.getByTestId('bar-panel')).toBeTruthy();
      fireEvent.click(filter);
      expect(screen.queryByTestId('bar-panel')).toBeNull();
    });

    it('Escape folds the unfolded panel (spec 0008, platforms); other keys do not', () => {
      setWindowWidth(1200);
      const { filter } = renderBar();
      fireEvent.click(filter);
      fireEvent.keyDown(document, { key: 'Enter' });
      expect(screen.getByTestId('bar-panel')).toBeTruthy();
      fireEvent.keyDown(document, { key: 'Escape' });
      expect(screen.queryByTestId('bar-panel')).toBeNull();
    });
  });
});

describe('FilterSection (spec 0036, REQ-003)', () => {
  it('AC-005: never wider than the panel, so its chips wrap inside it; never squeezed in a column (spec 0037)', () => {
    render(
      <FilterSection title="Küche" testID="part">
        <Text>Vietnamesisch 1</Text>
      </FilterSection>,
    );
    const part = screen.getByTestId('part');
    expect(part.textContent).toContain('Küche');
    expect(getComputedStyle(part).maxWidth).toBe('100%');
    expect(getComputedStyle(part).flexShrink).toBe('0');
    const chips = part.lastElementChild as HTMLElement;
    expect(getComputedStyle(chips).flexWrap).toBe('wrap');
  });

  it('AC-007 (0095): a footer, e.g. "Mehr anzeigen (5)", stands below the chips, outside their row', () => {
    render(
      <FilterSection title="Küche" footer={<Text>Mehr anzeigen (5)</Text>} testID="part">
        <Text>Vietnamesisch 1</Text>
      </FilterSection>,
    );
    const part = screen.getByTestId('part');
    const footer = part.lastElementChild as HTMLElement;
    expect(footer.textContent).toBe('Mehr anzeigen (5)');
    expect(getComputedStyle(footer.previousElementSibling as HTMLElement).flexWrap).toBe('wrap');
  });
});

describe('FilterBar help (spec 0070, AC-048)', () => {
  it('AC-048: "ⓘ" in the panel shows how the filter words are written, a second tap hides it', () => {
    setWindowWidth(1200);
    const { filter } = renderBar({ help: <Text>küche: Italienisch, Deutsch</Text> });
    fireEvent.click(filter);
    expect(screen.queryByText('küche: Italienisch, Deutsch')).toBeNull();
    const info = screen.getByRole('button', { name: 'Filterwörter zeigen' });
    fireEvent.click(info);
    expect(screen.getByText('küche: Italienisch, Deutsch')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Filterwörter ausblenden' }));
    expect(screen.queryByText('küche: Italienisch, Deutsch')).toBeNull();
  });
});

describe('unfoldedPanelMaxHeight (spec 0070, AC-006)', () => {
  it('AC-006: the unfolded panel ends above the window bottom, with room for its buttons', () => {
    expect(unfoldedPanelMaxHeight(560, 230)).toBe(560 - 230 - 72);
  });

  it('AC-006: a very short window still shows a usable part, which scrolls', () => {
    expect(unfoldedPanelMaxHeight(400, 380)).toBe(160);
  });
});

describe('FilterBar help glides (spec 0090, U-31 Runde 2)', () => {
  it('AC-035: the filter words fold open over 260 ms of frames', () => {
    glides.length = 0;
    renderBar({ help: <Text>küche: Italienisch, Deutsch</Text> });
    fireEvent.click(screen.getByTestId('bar-filter'));
    fireEvent.click(screen.getByTestId('bar-help'));
    expect(glides).toContainEqual({ duration: 260 });
  });
});
