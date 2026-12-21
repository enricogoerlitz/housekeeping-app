import { act, render, screen } from '@testing-library/react';
import { createRef } from 'react';
import { Pressable, TextInput, View, type HostInstance } from 'react-native';
import { describe, expect, it } from 'vitest';

import { KEEPS_KEYBOARD, useChatKeyboard } from './chat-keyboard';

// Spec 0075, REQ-006: in the chat only a tap or a drag down across the field sends the keyboard
// away; scrolling keeps it.

function setup(open = true) {
  const anchor = createRef<HostInstance>();
  const field = createRef<HostInstance>();
  function Chat() {
    useChatKeyboard({ anchor, field, open });
    return (
      <View>
        <View testID="area" style={{ overflowY: 'auto' } as object}>
          <View testID="text" />
          <TextInput testID="answer" />
          <View {...KEEPS_KEYBOARD}>
            <View testID="topic" />
          </View>
          <Pressable accessibilityRole="button" onPress={() => undefined}>
            <View testID="card-button" />
          </Pressable>
          <View ref={anchor} />
        </View>
        <View ref={field} testID="field">
          <TextInput testID="input" />
        </View>
      </View>
    );
  }
  const view = render(<Chat />);
  screen.getByTestId('field').getBoundingClientRect = () => ({ top: 400, bottom: 450 }) as DOMRect;
  const input = screen.getByTestId('input');
  act(() => input.focus());
  const touch = (type: string, x: number, y: number, on = 'text') =>
    act(() => {
      const event = new Event(type, { bubbles: true, cancelable: true });
      const points = [{ clientX: x, clientY: y }];
      Object.assign(event, {
        touches: type === 'touchend' ? [] : points,
        changedTouches: points,
      });
      screen.getByTestId(on).dispatchEvent(event);
    });
  return { input, touch, view };
}

describe('useChatKeyboard (spec 0075)', () => {
  it('AC-012: scrolling up and down keeps the cursor', () => {
    const { input, touch } = setup();
    touch('touchstart', 100, 100);
    touch('touchmove', 100, 380);
    touch('touchmove', 100, 60);
    touch('touchend', 100, 60);
    expect(document.activeElement).toBe(input);
  });

  it('AC-013: a tap into the chat sends the keyboard away', () => {
    const { input, touch } = setup();
    touch('touchstart', 100, 100);
    touch('touchend', 102, 101);
    expect(document.activeElement).not.toBe(input);
  });

  it('spec 0069, AC-076: a tap on a text field in the chat keeps the keyboard for it', () => {
    const { input, touch } = setup();
    touch('touchstart', 100, 100, 'answer');
    touch('touchend', 100, 100, 'answer');
    expect(document.activeElement).toBe(input);
  });

  it('AC-090: a tap on a suggestion that writes into the field keeps the keyboard, no down and up', () => {
    const { input, touch } = setup();
    touch('touchstart', 100, 100, 'topic');
    touch('touchend', 100, 100, 'topic');
    expect(document.activeElement).toBe(input);
  });

  it('spec 0173, AC-011: a tap on a button in the chat leaves the keyboard to the button, whose click lands first', () => {
    const { input, touch } = setup();
    touch('touchstart', 100, 100, 'card-button');
    touch('touchend', 100, 100, 'card-button');
    expect(document.activeElement).toBe(input);
  });

  it('AC-013: a drag from above the field down across it sends the keyboard away', () => {
    const { input, touch } = setup();
    touch('touchstart', 100, 300);
    touch('touchmove', 100, 430);
    expect(document.activeElement).toBe(input);
    touch('touchmove', 100, 452);
    expect(document.activeElement).not.toBe(input);
  });

  it('without a keyboard a tap changes nothing', () => {
    const { input, touch } = setup(false);
    touch('touchstart', 100, 100);
    touch('touchend', 100, 100);
    expect(document.activeElement).toBe(input);
  });

  it('turns the page bounce off while the chat is shown and restores it afterwards', () => {
    document.body.style.overscrollBehavior = 'auto';
    const { view } = setup(false);
    expect(document.documentElement.style.overscrollBehavior).toBe('none');
    view.unmount();
    expect(document.documentElement.style.overscrollBehavior).toBe('');
    expect(document.body.style.overscrollBehavior).toBe('auto');
  });
});
