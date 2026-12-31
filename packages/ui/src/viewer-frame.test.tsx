import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { finishAnimations, heldAnimations } from '../test/mocks/reanimated';
import { openBackLayers } from './back-layer';
import { Sheet } from './overlay';
import { Text } from './primitives';
import { ViewerFrame } from './viewer-frame';

/** The window of an entry, then the viewer opened from it. */
function open(onClose = vi.fn(), below = vi.fn()) {
  const entry = (viewer: boolean) => (
    <Sheet visible size="m" title="Konzert" onClose={below}>
      <Text>Eintrag</Text>
      {viewer ? (
        <ViewerFrame
          title="Ticket"
          detail="1 / 3"
          closeLabel="Schließen"
          onClose={onClose}
          testID="viewer"
        >
          <Text>Seite</Text>
        </ViewerFrame>
      ) : null}
    </Sheet>
  );
  render(entry(false)).rerender(entry(true));
  return { onClose, below };
}

afterEach(() => {
  heldAnimations.on = false;
  heldAnimations.pending.length = 0;
  cleanup();
});

describe('ViewerFrame (spec 0238, REQ-002)', () => {
  it('AC-007: fills the screen with its title, the detail and the content', () => {
    open();
    expect(screen.getByText('Ticket')).toBeTruthy();
    expect(screen.getByText('1 / 3')).toBeTruthy();
    expect(screen.getByText('Seite')).toBeTruthy();
    expect(screen.getByRole('dialog', { name: 'Ticket' })).toBeTruthy();
  });

  it('AC-008: ✕ closes only the viewer, once it has faded out', () => {
    const { onClose, below } = open();
    heldAnimations.on = true;
    fireEvent.click(screen.getByTestId('viewer-close'));
    expect(onClose).not.toHaveBeenCalled();
    act(() => finishAnimations());
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(below).not.toHaveBeenCalled();
  });

  it('AC-008: Back is taken by the viewer, not by the window below', () => {
    const { onClose, below } = open();
    act(() => openBackLayers().at(-1)?.back());
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(below).not.toHaveBeenCalled();
  });

  it('AC-008: Escape closes only the viewer', () => {
    const { onClose, below } = open();
    fireEvent.keyUp(document, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(below).not.toHaveBeenCalled();
  });
});
