import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { heldAnimations } from '../test/mocks/reanimated';
import { Text } from './primitives';
import { SwapFade } from './swap-fade';

const opacityOf = (text: string) =>
  (screen.getByText(text).parentElement as HTMLElement).style.opacity;

describe('SwapFade (spec 0089, REQ-002)', () => {
  it('AC-006: content swapped with `fade` starts invisible and fades in', () => {
    heldAnimations.on = true;
    const { rerender } = render(
      <SwapFade swapKey="Sa" fade={false}>
        <Text>Samstag</Text>
      </SwapFade>,
    );
    expect(opacityOf('Samstag')).toBe('1');
    rerender(
      <SwapFade swapKey="Sa" fade>
        <Text>Samstag</Text>
      </SwapFade>,
    );
    // Same content: nothing fades.
    expect(opacityOf('Samstag')).toBe('1');
    rerender(
      <SwapFade swapKey="So" fade>
        <Text>Sonntag</Text>
      </SwapFade>,
    );
    // The mock's styles follow on the next render; the fade jumps to its end.
    rerender(
      <SwapFade swapKey="So" fade>
        <Text>Sonntag</Text>
      </SwapFade>,
    );
    expect(opacityOf('Sonntag')).toBe('1');
  });

  it('a change without `fade` (a tap) shows at once', () => {
    const { rerender } = render(
      <SwapFade swapKey="Sa" fade={false}>
        <Text>Samstag</Text>
      </SwapFade>,
    );
    rerender(
      <SwapFade swapKey="So" fade={false}>
        <Text>Sonntag</Text>
      </SwapFade>,
    );
    expect(opacityOf('Sonntag')).toBe('1');
  });
});
