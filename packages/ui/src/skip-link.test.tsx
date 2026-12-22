import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { Text } from './primitives';
import { Screen } from './shell';
import { SkipLink } from './skip-link';

describe('SkipLink (spec 0194, REQ-013, Y11-11)', () => {
  it('AC-024: the first stop, it hands the focus to the shown page', () => {
    render(
      <>
        <SkipLink label="Zum Inhalt" />
        <div style={{ display: 'none' }}>
          <Screen testID="hidden">
            <Text>Andere Seite</Text>
          </Screen>
        </div>
        <Screen testID="page">
          <Text>Inhalt</Text>
        </Screen>
      </>,
    );
    const link = screen.getByRole('link', { name: 'Zum Inhalt' });
    fireEvent.click(link);
    expect(document.activeElement).toBe(screen.getByTestId('page'));
  });

  it('AC-024: Enter follows the link (a link drawn as a div gets no click from the browser)', () => {
    render(
      <>
        <SkipLink label="Zum Inhalt" />
        <Screen testID="page">
          <Text>Inhalt</Text>
        </Screen>
      </>,
    );
    const link = screen.getByRole('link', { name: 'Zum Inhalt' });
    link.focus();
    fireEvent.keyDown(link, { key: 'Enter', code: 'Enter' });
    fireEvent.keyUp(link, { key: 'Enter', code: 'Enter' });
    expect(document.activeElement).toBe(screen.getByTestId('page'));
  });
});
