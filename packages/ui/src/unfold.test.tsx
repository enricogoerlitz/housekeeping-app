import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import { glides } from '../test/mocks/glide';
import { finishAnimations, heldAnimations } from '../test/mocks/reanimated';
import { InfoHint } from './info-hint';
import { Text } from './primitives';
import { Unfold, isUnfolding } from './unfold';

afterEach(() => {
  heldAnimations.on = false;
  heldAnimations.pending.length = 0;
  glides.length = 0;
});

function Page(props: { open: boolean }) {
  return (
    <Unfold open={props.open} testID="unfold">
      <Text>Kalender</Text>
    </Unfold>
  );
}

describe('Unfold (spec 0090, REQ-015, U-31)', () => {
  it('AC-026: folded it takes no room; opened it glides open over 260 ms of frames', () => {
    const { rerender } = render(<Page open={false} />);
    expect(screen.queryByTestId('unfold')).toBeNull();
    heldAnimations.on = true;
    act(() => rerender(<Page open />));
    expect(screen.getByText('Kalender')).toBeTruthy();
    expect(glides).toContainEqual({ duration: 260 });
    // While it glides its height is set and it clips; once open it is as high as its content.
    expect(screen.getByTestId('unfold').style.overflow).toBe('hidden');
    expect(isUnfolding()).toBe(true);
    act(() => finishAnimations());
    expect(screen.getByTestId('unfold').style.height).toBe('');
    expect(isUnfolding()).toBe(false);
  });

  it('AC-026: closed it glides shut over 200 ms and only then goes', () => {
    const { rerender } = render(<Page open />);
    heldAnimations.on = true;
    act(() => rerender(<Page open={false} />));
    expect(glides).toContainEqual({ duration: 200 });
    expect(screen.getByText('Kalender')).toBeTruthy();
    act(() => finishAnimations());
    expect(screen.queryByTestId('unfold')).toBeNull();
  });

  it('AC-026: opened from the start it stands there without gliding', () => {
    render(<Page open />);
    expect(glides).toHaveLength(0);
    expect(screen.getByTestId('unfold').style.height).toBe('');
  });

  it('AC-023: a row that comes back (arrive) mounts folded and glides open; AC-022: leaving closes in 200 ms', async () => {
    heldAnimations.on = true;
    const { rerender } = await act(async () =>
      render(
        <Unfold open arrive testID="row">
          <Text>Milch</Text>
        </Unfold>,
      ),
    );
    expect(glides).toContainEqual({ duration: 260 });
    expect(screen.getByTestId('row').style.overflow).toBe('hidden');
    act(() => finishAnimations());
    glides.length = 0;
    heldAnimations.on = true;
    act(() =>
      rerender(
        <Unfold open={false} arrive testID="row">
          <Text>Milch</Text>
        </Unfold>,
      ),
    );
    expect(glides).toContainEqual({ duration: 200 });
    act(() => finishAnimations());
    expect(screen.queryByTestId('row')).toBeNull();
  });

  it('AC-027: the text of an ⓘ glides open', () => {
    render(
      <InfoHint label="Welche Einheiten?" testID="units">
        g, kg, ml
      </InfoHint>,
    );
    fireEvent.click(screen.getByTestId('units-toggle'));
    expect(screen.getByTestId('units-text')).toBeTruthy();
    expect(glides).toContainEqual({ duration: 260 });
  });
});
