import { fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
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

describe('Stepper (spec 0213, REQ-007: focus and value at the limit, D14-05, Y14-03)', () => {
  function Counter(props: { start: number }) {
    const [value, setValue] = useState(props.start);
    return (
      <Stepper
        less={{
          label: 'Enrico weniger',
          disabled: value <= 1,
          onPress: () => setValue((current) => Math.max(1, current - 1)),
        }}
        more={{
          label: 'Enrico mehr',
          disabled: value >= 9,
          onPress: () => setValue((current) => Math.min(9, current + 1)),
        }}
        valueText={`Enrico ${value}×`}
        testID="turns"
      >
        <Text>{`Enrico ${value}×`}</Text>
      </Stepper>
    );
  }

  it('AC-016: the button that reaches the limit hands the focus to the other one', () => {
    render(<Counter start={2} />);
    const less = screen.getByTestId('turns-minus');
    less.focus();
    fireEvent.click(less);
    expect(document.activeElement).toBe(screen.getByTestId('turns-plus'));
  });

  it('AC-016: the new value is announced after a press', () => {
    vi.useFakeTimers();
    render(<Counter start={2} />);
    fireEvent.click(screen.getByTestId('turns-plus'));
    vi.advanceTimersByTime(100);
    expect(screen.getByTestId('announcer').textContent).toBe('Enrico 3×');
    vi.useRealTimers();
  });

  it('AC-017: a press without the focus on the button leaves the focus where it is', () => {
    render(
      <>
        <input data-testid="field" />
        <Counter start={2} />
      </>,
    );
    const field = screen.getByTestId('field');
    field.focus();
    fireEvent.click(screen.getByTestId('turns-minus'));
    expect(document.activeElement).toBe(field);
  });
});

describe('Stepper without valueText (spec 0213, REQ-007)', () => {
  function Weeks() {
    const [value, setValue] = useState(2);
    return (
      <Stepper
        less={{ label: 'Wochen weniger', disabled: value <= 1, onPress: () => setValue(value - 1) }}
        more={{ label: 'Wochen mehr', onPress: () => setValue(value + 1) }}
        testID="weeks"
      >
        <Text>{String(value)}</Text>
      </Stepper>
    );
  }

  it('AC-016: every counter keeps the focus at its limit', () => {
    render(<Weeks />);
    const less = screen.getByTestId('weeks-minus');
    less.focus();
    fireEvent.click(less);
    expect(document.activeElement).toBe(screen.getByTestId('weeks-plus'));
  });
});
