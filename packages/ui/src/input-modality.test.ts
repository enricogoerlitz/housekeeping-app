import { describe, expect, it } from 'vitest';

import { inputModality } from './input-modality';

describe('input modality (spec 0194, REQ-002, A11-09, Z11-10)', () => {
  it('AC-004: a tap or a click after typing makes the next focus a pointer focus', () => {
    const modality = inputModality();
    // The tap that opened the window, then letters typed in its field.
    modality.pointer();
    modality.key({ key: 'a', target: { tagName: 'INPUT' } });
    expect(modality.keyboard()).toBe(false);
    modality.pointer();
    expect(modality.keyboard()).toBe(false);
  });

  it('AC-005: Tab, arrows, Enter, Escape and Space are the keyboard', () => {
    const modality = inputModality();
    modality.pointer();
    for (const key of ['Tab', 'ArrowDown', 'Enter', 'Escape', ' ']) {
      modality.pointer();
      modality.key({ key, target: { tagName: 'DIV' } });
      expect(modality.keyboard(), key).toBe(true);
    }
  });

  it('AC-004: typing a letter in a field does not count as keyboard navigation', () => {
    const modality = inputModality();
    modality.pointer();
    modality.key({ key: 'x', target: { tagName: 'TEXTAREA' } });
    expect(modality.keyboard()).toBe(false);
  });

  it('before any input the browser decides (keyboard)', () => {
    expect(inputModality().keyboard()).toBe(true);
  });
});
