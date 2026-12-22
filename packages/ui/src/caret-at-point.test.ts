// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';

import { caretAtPoint } from './caret-at-point';

const field = (value: string, kind: 'input' | 'textarea' = 'textarea') => {
  const node = document.createElement(kind);
  node.value = value;
  document.body.append(node);
  return node;
};
const copy = () => document.querySelector<HTMLElement>('[data-caret-copy]');

afterEach(() => {
  Reflect.deleteProperty(document, 'caretRangeFromPoint');
  Reflect.deleteProperty(document, 'caretPositionFromPoint');
  document.body.replaceChildren();
});

describe('caretAtPoint (spec 0183, REQ-002)', () => {
  it('AC-002: asks the hit test on a copy of the text laid over the field, which goes again', () => {
    const node = field('Im Anhang\nsind PDFs\n');
    let seen: { text: string | null | undefined; white: string } | undefined;
    Object.defineProperty(document, 'caretRangeFromPoint', {
      configurable: true,
      value: () => {
        const laid = copy();
        seen = { text: laid?.textContent, white: laid?.style.whiteSpace ?? '' };
        return laid?.firstChild ? { startContainer: laid.firstChild, startOffset: 4 } : null;
      },
    });
    expect(caretAtPoint(node, 10, 10)).toBe(4);
    expect(seen).toEqual({ text: 'Im Anhang\nsind PDFs\n​', white: 'pre-wrap' });
    expect(copy()).toBeNull();
  });

  it('never beyond the text: the mark after it counts as its end', () => {
    const node = field('Milch', 'input');
    Object.defineProperty(document, 'caretRangeFromPoint', {
      configurable: true,
      value: () => {
        const laid = copy();
        expect(laid?.style.whiteSpace).toBe('pre');
        return laid?.firstChild ? { startContainer: laid.firstChild, startOffset: 6 } : null;
      },
    });
    expect(caretAtPoint(node, 10, 10)).toBe(5);
  });

  it('with caretPositionFromPoint, and on the copy itself: its start or its end', () => {
    const node = field('Milch');
    Object.defineProperty(document, 'caretPositionFromPoint', {
      configurable: true,
      value: (x: number) => {
        const laid = copy();
        return laid ? { offsetNode: laid, offset: x > 50 ? 1 : 0 } : null;
      },
    });
    expect(caretAtPoint(node, 80, 10)).toBe(5);
    expect(caretAtPoint(node, 20, 10)).toBe(0);
  });

  it('undefined without a hit test, outside the copy, or without a hit', () => {
    const node = field('Milch');
    expect(caretAtPoint(node, 10, 10)).toBeUndefined();
    Object.defineProperty(document, 'caretRangeFromPoint', {
      configurable: true,
      value: () => ({ startContainer: document.body, startOffset: 0 }),
    });
    expect(caretAtPoint(node, 10, 10)).toBeUndefined();
    Object.defineProperty(document, 'caretRangeFromPoint', {
      configurable: true,
      value: () => null,
    });
    expect(caretAtPoint(node, 10, 10)).toBeUndefined();
    expect(copy()).toBeNull();
  });
});
