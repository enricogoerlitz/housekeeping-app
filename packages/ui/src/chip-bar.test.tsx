import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { ChipBar } from './chip-bar';
import { Button, Chip } from './controls';

describe('ChipBar (spec 0101)', () => {
  function renderBar() {
    render(
      <ChipBar
        chips={
          <>
            <Chip label="Alle" selected onPress={() => undefined} />
            <Chip label="Beispiel-Nadja mit langem Namen" onPress={() => undefined} />
          </>
        }
        trailing={<Button label="Neuer Prompt" onPress={() => undefined} />}
        testID="bar"
      />,
    );
  }

  it('AC-011: the chips scroll inside a clip of their own that ends before the action', () => {
    renderBar();
    const clip = screen.getByTestId('bar-chips');
    expect(clip.style.overflowX).toBe('hidden');
    expect(clip.style.flexGrow).toBe('1');
    expect(clip.style.minWidth).toBe('0px');
    expect(clip.contains(screen.getByRole('button', { name: 'Neuer Prompt' }))).toBe(false);
    expect(clip.textContent).toContain('Beispiel-Nadja mit langem Namen');
  });

  it('AC-011: a hairline stands between the chips and the action, which never shrinks', () => {
    renderBar();
    const row = screen.getByTestId('bar');
    const [clip, line, action] = Array.from(row.children) as HTMLElement[];
    expect(clip).toBe(screen.getByTestId('bar-chips'));
    expect(line?.getAttribute('aria-hidden')).toBe('true');
    expect(line?.style.width).toBe('1px');
    expect(action?.style.flexShrink).toBe('0');
    expect(action?.textContent).toBe('Neuer Prompt');
  });
});
