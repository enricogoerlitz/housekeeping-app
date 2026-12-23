import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { GoalBar, LineChart, ShareBar, WeekBars } from './charts';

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

  it('0138 AC-036: a goal line with its label', () => {
    render(
      <LineChart
        series={[
          {
            key: 'enrico',
            points: [
              { x: 0, y: 70 },
              { x: 9, y: 80 },
            ],
          },
        ]}
        goals={[{ key: 'g1', value: 90, color: 'lime', label: 'Ziel 90' }]}
        labels={{ ...labels, max: '90' }}
        label="Gewicht"
        testID="chart"
      />,
    );
    expect(screen.getByTestId('chart').textContent).toContain('Ziel 90');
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

describe('GoalBar (spec 0138)', () => {
  it('AC-020, AC-030: a progress bar with its label and value', () => {
    render(
      <GoalBar
        segments={[
          { key: 'enrico', value: 3, color: 'lime' },
          { key: 'nadja', value: 2, color: 'blue' },
        ]}
        max={10}
        label="Gemeinsam 10 × pro Monat: 5 von 10"
        testID="bar"
      />,
    );
    const bar = screen.getByTestId('bar');
    expect(bar.getAttribute('role')).toBe('progressbar');
    expect(bar.getAttribute('aria-label')).toBe('Gemeinsam 10 × pro Monat: 5 von 10');
    expect(bar.getAttribute('aria-valuenow')).toBe('50');
    expect(screen.getByTestId('bar-enrico')).toBeTruthy();
    expect(screen.getByTestId('bar-nadja')).toBeTruthy();
  });
});

describe('ShareBar (spec 0233, REQ-007)', () => {
  it('AC-018: parts as shares of the largest row, empty ones left out, hidden from readers', () => {
    render(
      <ShareBar
        parts={[
          { key: 'flash', value: 0 },
          { key: 'top', value: 3, pale: true },
        ]}
        max={12}
        color="blue"
        testID="bar"
      />,
    );
    expect(screen.getByTestId('bar').getAttribute('aria-hidden')).toBe('true');
    expect(screen.queryByTestId('bar-flash')).toBeNull();
    expect(screen.getByTestId('bar-top').style.width).toBe('25%');
  });

  it('never runs over its row and draws nothing without a value', () => {
    render(<ShareBar parts={[{ key: 'top', value: 5 }]} max={0} testID="full" />);
    expect(screen.getByTestId('full-top').style.width).toBe('100%');
    render(<ShareBar parts={[]} max={4} testID="none" />);
    expect(screen.getByTestId('none').childElementCount).toBe(0);
  });
});
