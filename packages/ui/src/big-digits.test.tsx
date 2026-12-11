import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { BigDigits, bigDigitsSize } from './big-digits';

describe('BigDigits (spec 0131, REQ-007)', () => {
  it('fills a phone across, keeps to a third of a low window, and stops at 260', () => {
    expect(bigDigitsSize(390, 844)).toBe(140);
    expect(bigDigitsSize(1440, 500)).toBe(150);
    expect(bigDigitsSize(2560, 1440)).toBe(260);
    expect(bigDigitsSize(150, 200)).toBe(72);
  });

  it('shows the time in tabular digits with its own name for screen readers', () => {
    render(
      <BigDigits color="#C9F03A" accessibilityLabel="Noch 23 Sekunden" testID="digits">
        0:23
      </BigDigits>,
    );
    const digits = screen.getByTestId('digits');
    expect(digits.textContent).toBe('0:23');
    expect(digits.getAttribute('aria-label')).toBe('Noch 23 Sekunden');
    expect(digits.style.fontVariant || digits.style.fontVariantNumeric).toContain('tabular-nums');
  });
});
