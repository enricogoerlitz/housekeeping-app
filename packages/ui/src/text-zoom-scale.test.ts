import { describe, expect, it } from 'vitest';

import { textZoom } from './text-zoom-scale';

describe('system text size (spec 0075, AC-050)', () => {
  it('AC-050: follows a larger text of the browser, iOS or Android; the largest counts', () => {
    expect(textZoom({ browser: 16, ios: 17, android: 16 })).toBe(1);
    expect(textZoom({ browser: 20, ios: undefined, android: 16 })).toBe(1.25);
    expect(textZoom({ browser: 16, ios: 23, android: 16 })).toBe(1.35);
    expect(textZoom({ browser: 16, ios: undefined, android: 20.8 })).toBe(1.3);
  });

  it('AC-050: never smaller than designed, at most twice, and 1 without a value', () => {
    // Safari on the Mac answers 13 px for its system body text.
    expect(textZoom({ browser: 16, ios: 13, android: 16 })).toBe(1);
    expect(textZoom({ browser: 9, ios: undefined, android: undefined })).toBe(1);
    expect(textZoom({ browser: 16, ios: 53, android: 16 })).toBe(2);
    expect(textZoom({ browser: Number.NaN, ios: undefined, android: undefined })).toBe(1);
  });
});
