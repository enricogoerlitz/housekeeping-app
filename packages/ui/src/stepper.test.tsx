import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { Text } from './primitives';
import { Stepper } from './stepper';

describe('Stepper (spec 0176, REQ-001: a counter keeps the field, F7-03)', () => {
  it('AC-001: "−" and "+" are marked, so a tap leaves the cursor and the keyboard in the field', () => {
    render(
      <Stepper
        less={{ label: 'Eine Woche weniger', onPress: () => undefined }}
        more={{ label: 'Eine Woche mehr', onPress: () => undefined }}
        testID="weeks"
      >
        <Text>jede Woche</Text>
      </Stepper>,
    );
    expect(screen.getByTestId('weeks-minus').dataset.keepsField).toBe('true');
    expect(screen.getByTestId('weeks-plus').dataset.keepsField).toBe('true');
  });

  it('AC-001: each button counts its way, names itself and stops when disabled', () => {
    const less = vi.fn();
    const more = vi.fn();
    render(
      <Stepper
        less={{ label: 'Eine Woche weniger', onPress: less, disabled: true }}
        more={{ label: 'Eine Woche mehr', onPress: more }}
        testID="weeks"
      >
        <Text testID="weeks-value">jede Woche</Text>
      </Stepper>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Eine Woche mehr' }));
    fireEvent.click(screen.getByRole('button', { name: 'Eine Woche weniger' }));
    expect(more).toHaveBeenCalledTimes(1);
    expect(less).not.toHaveBeenCalled();
    expect(screen.getByTestId('weeks-value').textContent).toBe('jede Woche');
  });
});
