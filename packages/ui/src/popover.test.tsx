import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import { Text } from './primitives';
import { Popover } from './popover';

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

function renderPopover() {
  render(
    <Popover
      label="2026"
      accessibilityLabel="Zeitraum: 2026"
      icon="calendar-days"
      title="Zeitraum"
      doneLabel="Fertig"
      testID="period"
    >
      <Text>Jahre und Monate</Text>
    </Popover>,
  );
  return screen.getByTestId('period');
}

describe('Popover (spec 0100, Entscheidung 1)', () => {
  it('the trigger is a button with the choice that says it opens a closed window', () => {
    const trigger = renderPopover();
    expect(trigger.getAttribute('role')).toBe('button');
    expect(trigger.getAttribute('aria-label')).toBe('Zeitraum: 2026');
    expect(trigger.getAttribute('aria-haspopup')).toBe('dialog');
    expect(trigger.getAttribute('aria-expanded')).toBe('false');
    expect(within(trigger).getByText('2026')).toBeTruthy();
    expect(screen.queryByText('Jahre und Monate')).toBeNull();
  });

  describe('wide screens: a panel at the button', () => {
    it('opens with its content; "Fertig" closes it and gives the focus back', async () => {
      setWindowWidth(1200);
      const trigger = renderPopover();
      fireEvent.click(trigger);
      const panel = await screen.findByTestId('period-panel');
      expect(panel.getAttribute('role')).toBe('dialog');
      expect(panel.getAttribute('aria-label')).toBe('Zeitraum');
      expect(within(panel).getByText('Jahre und Monate')).toBeTruthy();
      expect(trigger.getAttribute('aria-expanded')).toBe('true');
      fireEvent.click(within(panel).getByRole('button', { name: 'Fertig' }));
      expect(trigger.getAttribute('aria-expanded')).toBe('false');
      expect(document.activeElement).toBe(trigger);
    });

    it('a tap outside or Escape closes it', async () => {
      setWindowWidth(1200);
      const trigger = renderPopover();
      fireEvent.click(trigger);
      await screen.findByTestId('period-panel');
      fireEvent.click(screen.getByTestId('period-backdrop'));
      expect(trigger.getAttribute('aria-expanded')).toBe('false');
      fireEvent.click(trigger);
      await screen.findByTestId('period-panel');
      fireEvent.keyUp(document.body, { key: 'Escape' });
      expect(trigger.getAttribute('aria-expanded')).toBe('false');
    });
  });

  it('spec 0187, AC-012 (B10-12): phone: a small window with the title and ✕ like "Filter", no "Fertig"; ✕ closes it', async () => {
    const trigger = renderPopover();
    fireEvent.click(trigger);
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByRole('heading', { name: 'Zeitraum' })).toBeTruthy();
    expect(within(dialog).getByText('Jahre und Monate')).toBeTruthy();
    expect(within(dialog).queryByRole('button', { name: 'Fertig' })).toBeNull();
    act(() => {
      fireEvent.click(screen.getByTestId('period-panel-close'));
    });
    expect(screen.queryByText('Jahre und Monate')).toBeNull();
    expect(trigger.getAttribute('aria-expanded')).toBe('false');
  });
});
