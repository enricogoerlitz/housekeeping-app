// Spec 0187, AC-020 (C10-06): the keyboard's mechanisms answer "a text field?", "the installed
// app?", "a tap or a drag?" and "ease-out" from one definition each.
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

import { EASE_OUT, installedApp, isTextField, TAP_SLOP } from './dom-input';

const src = path.dirname(fileURLToPath(import.meta.url));
/** Copies left in a file that spec 0185 (chat-keyboard*.ts) rewrites; they move after it. */
const LATER = new Set(['chat-keyboard.ts']);

function sources(): string[] {
  return readdirSync(src).filter(
    (name) => /\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name) && name !== 'dom-input.ts',
  );
}

const input = (type: string) => Object.assign(document.createElement('input'), { type });

describe('one definition each (spec 0187, C10-06)', () => {
  it('AC-020: a text field takes typed text; switches, sliders and buttons are none', () => {
    expect(isTextField(document.createElement('textarea'))).toBe(true);
    for (const type of ['text', 'search', 'email', 'number', 'password']) {
      expect(isTextField(input(type))).toBe(true);
    }
    for (const type of ['checkbox', 'radio', 'range', 'color', 'file', 'button', 'submit']) {
      expect(isTextField(input(type))).toBe(false);
    }
    expect(isTextField(document.createElement('button'))).toBe(false);
    expect(isTextField(null)).toBe(false);
  });

  it('AC-020: the installed app is the home screen one', () => {
    expect(installedApp()).toBe(false);
    Object.defineProperty(window.navigator, 'standalone', { configurable: true, value: true });
    expect(installedApp()).toBe(true);
    Reflect.deleteProperty(window.navigator, 'standalone');
    expect(TAP_SLOP).toBe(10);
    expect(EASE_OUT).toEqual([0, 0, 0.58, 1]);
  });

  it('AC-020: no other file of the design system defines them again', () => {
    const copies = sources().filter((name) => {
      if (LATER.has(name)) return false;
      const text = readFileSync(path.join(src, name), 'utf8');
      return (
        /function isText(Field|Input)\b/.test(text) ||
        /\.standalone === true/.test(text) ||
        /const (TAP|DRAG)_SLOP = 10\b/.test(text) ||
        /\[0, 0, 0\.58, 1\]/.test(text)
      );
    });
    expect(copies).toEqual([]);
  });
});
