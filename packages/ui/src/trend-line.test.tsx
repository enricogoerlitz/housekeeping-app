import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { TrendLine } from './trend-line';

// Spec 0133, REQ-004: the weight line on „Körper“.

const labels = { min: '81,9', max: '83', start: '1.10.', end: '5.12.' };

describe('TrendLine', () => {
  it('AC-015: one image for screen readers, labelled with what it shows, with its four labels', () => {
    render(
      <TrendLine
        points={[
          { x: 0, y: 83 },
          { x: 35, y: 82.4 },
          { x: 65, y: 81.9 },
        ]}
        labels={labels}
        label="Gewicht von 83 auf 81,9 kg, 1.10. bis 5.12."
        color="lime"
        testID="line"
      />,
    );
    const line = screen.getByTestId('line');
    expect(line.getAttribute('role')).toBe('img');
    expect(line.getAttribute('aria-label')).toBe('Gewicht von 83 auf 81,9 kg, 1.10. bis 5.12.');
    for (const text of ['83', '81,9', '1.10.', '5.12.']) expect(line.textContent).toContain(text);
  });

  it('AC-016: a single point draws nothing', () => {
    render(<TrendLine points={[{ x: 0, y: 83 }]} labels={labels} label="Gewicht" testID="line" />);
    expect(screen.queryByTestId('line')).toBeNull();
  });
});
