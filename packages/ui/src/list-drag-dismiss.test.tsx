import { act, fireEvent, render, screen } from '@testing-library/react';
import { View } from 'react-native';
import { describe, expect, it } from 'vitest';

import { useListDragDismiss } from './list-drag-dismiss';

function List() {
  const drag = useListDragDismiss();
  return <View testID="cards" {...drag} />;
}

describe('useListDragDismiss (spec 0070, AC-010)', () => {
  const touch = (node: HTMLElement, type: 'touchStart' | 'touchMove', y: number) =>
    act(() => {
      const point = { pageX: 100, pageY: y, clientX: 100, clientY: y, force: 0, identifier: 1 };
      fireEvent[type](node, { touches: [point], changedTouches: [point] });
    });

  it('AC-010: dragging any list (the activities too) puts the keyboard away; AC-011: a tiny move does not', () => {
    const input = document.createElement('input');
    document.body.appendChild(input);
    render(<List />);
    const cards = screen.getByTestId('cards');
    input.focus();
    touch(cards, 'touchStart', 400);
    touch(cards, 'touchMove', 395);
    expect(document.activeElement).toBe(input);
    touch(cards, 'touchMove', 360);
    expect(document.activeElement).not.toBe(input);
    input.remove();
  });
});
