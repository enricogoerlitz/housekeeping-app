import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { LineChart, WeekBars } from './charts';

// Spec 0137 (Entscheidung 12): the lines of „Fortschritt“ and the bars per week.

const labels = { min: '45', max: '80', start: '23.11.', end: '2.12.' };

describe('LineChart', () => {
  it('AC-030: one image with what it shows, its labels, a line per person', () => {
    render(
      <LineChart
        series={[
          {
            key: 'enrico',
            color: 'lime',
            points: [
              { x: 0, y: 72.5 },
              { x: 9, y: 80 },
            ],
          },
          { key: 'nadja', color: 'blue', points: [{ x: 8, y: 45 }] },
        ]}
        labels={labels}
        label="Gewicht: Enrico von 72,5 auf 80 kg, Nadja 45 kg"
        testID="chart"
      />,
    );
    const chart = screen.getByTestId('chart');
    expect(chart.getAttribute('role')).toBe('img');
    expect(chart.getAttribute('aria-label')).toBe(
      'Gewicht: Enrico von 72,5 auf 80 kg, Nadja 45 kg',
    );
    for (const text of ['45', '80', '23.11.', '2.12.']) expect(chart.textContent).toContain(text);
  });

  it('under two points in all draws nothing', () => {
    render(
      <LineChart
        series={[{ key: 'a', points: [{ x: 0, y: 1 }] }]}
        labels={labels}
        label="x"
        testID="chart"
      />,
    );
    expect(screen.queryByTestId('chart')).toBeNull();
  });
});

describe('WeekBars', () => {
  it('AC-032: one image with what it shows, the top of the axis and the weeks', () => {
    render(
      <WeekBars
        series={[
          { key: 'enrico', color: 'lime', values: [30, 140] },
          { key: 'nadja', color: 'blue', values: [0, 60] },
        ]}
        weeks={['KW 49', 'jetzt']}
        format={(value) => `${value}`}
        label="Minuten je Woche"
        testID="bars"
      />,
    );
    const bars = screen.getByTestId('bars');
    expect(bars.getAttribute('role')).toBe('img');
    expect(bars.getAttribute('aria-label')).toBe('Minuten je Woche');
    for (const text of ['200', 'KW 49', 'jetzt']) expect(bars.textContent).toContain(text);
  });
});
