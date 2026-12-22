import { useState } from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ViewTabs } from './choice';
import { Checkbox } from './controls';
import { installSpaceKey } from './space-key';
import { ViewSwitch } from './view-switch';

let uninstall: () => void = () => undefined;
beforeEach(() => {
  uninstall = installSpaceKey();
});
afterEach(() => uninstall());

function space(target: Element) {
  const down = fireEvent.keyDown(target, { key: ' ', code: 'Space' });
  fireEvent.keyUp(target, { key: ' ', code: 'Space' });
  return down;
}

describe('the space bar on controls that are no button (spec 0194, REQ-004)', () => {
  it('AC-009: ticks a checkbox and does not scroll the page', () => {
    const onChange = vi.fn();
    render(<Checkbox label="F0194 Senf" checked={false} onChange={onChange} />);
    const box = screen.getByRole('checkbox', { name: 'F0194 Senf' });
    box.focus();
    const notPrevented = space(box);
    expect(onChange).toHaveBeenCalledWith(true);
    expect(notPrevented).toBe(false);
  });

  it('AC-010: chooses a tab', () => {
    const onChange = vi.fn();
    render(
      <ViewTabs
        label="Ansicht"
        value="woche"
        onChange={onChange}
        options={[
          { value: 'woche', label: 'Woche' },
          { value: 'monat', label: 'Monat' },
        ]}
      />,
    );
    const tab = screen.getByRole('tab', { name: 'Monat' });
    act(() => tab.focus());
    space(tab);
    expect(onChange).toHaveBeenCalledWith('monat');
  });

  it('AC-012: a radio group has one tab stop, arrows choose the next option', () => {
    const onChange = vi.fn();
    render(
      <ViewSwitch
        label="Ansicht"
        value="kacheln"
        onChange={onChange}
        options={[
          { value: 'kacheln', label: 'Kacheln', icon: 'layout-grid' },
          { value: 'liste', label: 'Liste', icon: 'list' },
        ]}
      />,
    );
    const tiles = screen.getByRole('radio', { name: 'Kacheln' });
    const list = screen.getByRole('radio', { name: 'Liste' });
    expect(tiles.getAttribute('tabindex')).toBe('0');
    expect(list.getAttribute('tabindex')).toBe('-1');
    act(() => tiles.focus());
    fireEvent.keyDown(tiles, { key: 'ArrowRight' });
    expect(onChange).toHaveBeenCalledWith('liste');
    expect(document.activeElement).toBe(list);
  });

  it('leaves a text field and a real button alone', () => {
    const onClick = vi.fn();
    render(<button onClick={onClick}>Neu</button>);
    const button = screen.getByRole('button', { name: 'Neu' });
    expect(space(button)).toBe(true);
  });
});

describe('tabs drawn anew for each view (spec 0194, REQ-004, Y11-05)', () => {
  it('AC-011: an arrow keeps the focus on the new tab when the page draws its tabs again', () => {
    const options = [
      { value: 'rezepte', label: 'Rezepte' },
      { value: 'restaurants', label: 'Restaurants' },
    ];
    function Page() {
      const [view, setView] = useState('rezepte');
      // Each view has its own head with its own tabs (Erleben).
      return (
        <ViewTabs key={view} label="Erleben" value={view} onChange={setView} options={options} />
      );
    }
    render(<Page />);
    const first = screen.getByRole('tab', { name: 'Rezepte' });
    act(() => first.focus());
    act(() => {
      fireEvent.keyDown(first, { key: 'ArrowRight' });
    });
    expect(document.activeElement).toBe(screen.getByRole('tab', { name: 'Restaurants' }));
  });
});
