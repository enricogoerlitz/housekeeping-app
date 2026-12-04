import { fireEvent, render, screen } from '@testing-library/react';
import { Pressable, Text } from 'react-native';
import { describe, expect, it, vi } from 'vitest';

import { linkPress, pressInLink } from './link-press';

function Card(props: { onOpen: () => void }) {
  return (
    <Pressable
      testID="card"
      accessibilityRole="button"
      {...linkPress('/rezept/lasagne', props.onOpen)}
    >
      <Text>Lasagne</Text>
    </Pressable>
  );
}

describe('linkPress (spec 0074, AC-007)', () => {
  it('AC-007: a card is a real link to its page, so the browser offers "open in new tab"', () => {
    render(<Card onOpen={vi.fn()} />);
    const card = screen.getByTestId('card');
    expect(card.tagName).toBe('A');
    expect(card.getAttribute('href')).toBe('/rezept/lasagne');
  });

  it('AC-007: a plain click opens in the app; Cmd, Ctrl or the middle button leave it to the browser', () => {
    const onOpen = vi.fn();
    render(<Card onOpen={onOpen} />);
    const card = screen.getByTestId('card');
    expect(fireEvent.click(card, { metaKey: true })).toBe(true);
    expect(fireEvent.click(card, { ctrlKey: true })).toBe(true);
    expect(onOpen).not.toHaveBeenCalled();
    // A plain click: the app opens it and the browser does not follow the link.
    expect(fireEvent.click(card)).toBe(false);
    expect(onOpen).toHaveBeenCalledTimes(1);
  });
});

describe('pressInLink (spec 0074, AC-008)', () => {
  it('AC-008: the heart inside a list row toggles; neither the app nor the browser opens the entry', () => {
    const onOpen = vi.fn();
    const onToggle = vi.fn();
    render(
      <Pressable testID="row" {...linkPress('/rezept/lasagne', onOpen)}>
        <Pressable
          testID="heart"
          accessibilityRole="button"
          aria-label="Als Favorit markieren"
          onPress={pressInLink(onToggle)}
        />
      </Pressable>,
    );
    // False: the browser does not follow the link around the heart.
    expect(fireEvent.click(screen.getByTestId('heart'))).toBe(false);
    expect(onToggle).toHaveBeenCalledTimes(1);
    expect(onOpen).not.toHaveBeenCalled();
  });
});
