// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';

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

  it('spec 0203, AC-012 (T12-03, A12-05): Enter, arrows and Backspace typed in a field are editing, not navigation; Tab and Escape still count', () => {
    const modality = inputModality();
    for (const key of ['Enter', 'ArrowLeft', 'Backspace', ' ']) {
      modality.pointer();
      modality.key({ key, target: { tagName: 'INPUT' } });
      expect(modality.keyboard(), key).toBe(false);
    }
    for (const key of ['Tab', 'Escape']) {
      modality.pointer();
      modality.key({ key, target: { tagName: 'TEXTAREA' } });
      expect(modality.keyboard(), key).toBe(true);
    }
  });

  it('spec 0203, AC-012 (T12-03): a tap before the first question counts, also when nothing asked about the modality yet', async () => {
    vi.resetModules();
    const fresh = await import('./input-modality');
    document.dispatchEvent(new Event('pointerdown'));
    expect(fresh.lastInputWasKeyboard()).toBe(false);
  });
});
