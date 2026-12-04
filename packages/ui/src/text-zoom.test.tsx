import { act, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { Text } from './primitives';
import { useTextZoom } from './text-zoom';

function Sample() {
  return (
    <Text testID="sample" style={useTextZoom()}>
      Antwort
    </Text>
  );
}

describe('useTextZoom on the web (spec 0075, AC-050)', () => {
  afterEach(() => vi.restoreAllMocks());

  it('AC-050: no zoom at the usual size; a larger one is read on the way back to the app', () => {
    const real = window.getComputedStyle.bind(window);
    let size = '16px';
    vi.spyOn(window, 'getComputedStyle').mockImplementation((node, pseudo) => {
      const style = real(node, pseudo);
      if ((node as HTMLElement).style.fontSize !== 'medium') return style;
      return { ...style, fontSize: size } as CSSStyleDeclaration;
    });
    render(<Sample />);
    const zoom = () => screen.getByTestId('sample').style.getPropertyValue('zoom');
    expect(zoom()).toBe('');
    size = '24px';
    act(() => void document.dispatchEvent(new Event('visibilitychange')));
    expect(zoom()).toBe('1.5');
  });
});
