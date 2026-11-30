import { describe, expect, it } from 'vitest';

import { markPhotoShown, photoFadeMs } from './photo-fade';

describe('photoFadeMs (spec 0070, AC-041)', () => {
  it('AC-041: a photo fades in the first time only; shown again (after a tab swipe) it stands at once', () => {
    const source = { uri: 'https://example.test/lasagne.jpg' };
    expect(photoFadeMs(source)).toBe(120);
    markPhotoShown(source);
    expect(photoFadeMs({ uri: 'https://example.test/lasagne.jpg' })).toBe(0);
    expect(photoFadeMs({ uri: 'https://example.test/curry.jpg' })).toBe(120);
  });

  it('AC-041: a bundled image (a number) never fades', () => {
    expect(photoFadeMs(7)).toBe(0);
  });
});
