import { describe, expect, it } from 'vitest';

import {
  entriesToPass,
  layerLeftByBack,
  withLayerEntry,
  withoutEntriesFrom,
  type LayerEntry,
} from './back-layers';

const entry = (key: string, index: number): LayerEntry => ({ key, index, layer: index });

describe('layerLeftByBack (spec 0190)', () => {
  const entries = [entry('a', 4), entry('b', 5)];

  it('AC-001: a Back from the top layer’s entry left that layer', () => {
    expect(layerLeftByBack(entries, 'b', 4)).toBe(entries[1]);
    // A Back of several steps at once (the browser's history menu) still closes only the top one.
    expect(layerLeftByBack(entries, 'b', 2)).toBe(entries[1]);
  });

  it('AC-002: a Back from another entry is the router’s', () => {
    // From a page opened over the layer (its entry buried): back onto the layer's entry.
    expect(layerLeftByBack(entries, 'page', 5)).toBeUndefined();
    expect(layerLeftByBack(entries, undefined, 4)).toBeUndefined();
    expect(layerLeftByBack([], 'b', 4)).toBeUndefined();
  });

  it('a Forward from the top entry (into an entry left behind) closes nothing', () => {
    expect(layerLeftByBack(entries, 'b', 6)).toBeUndefined();
  });

  it('an entry whose layer already closed is still left, to be passed over', () => {
    const stale: LayerEntry[] = [{ key: 'a', index: 4, layer: undefined }];
    expect(layerLeftByBack(stale, 'a', 3)).toBe(stale[0]);
  });
});

describe('withLayerEntry / withoutEntriesFrom', () => {
  it('a new entry replaces every entry at or after its index (the browser dropped them)', () => {
    const entries = [entry('a', 4), entry('b', 5), entry('c', 6)];
    expect(withLayerEntry(entries, entry('d', 5)).map((one) => one.key)).toEqual(['a', 'd']);
  });

  it('a page pushed by the router drops the entries it replaced', () => {
    const entries = [entry('a', 4), entry('b', 5)];
    expect(withoutEntriesFrom(entries, 5).map((one) => one.key)).toEqual(['a']);
    expect(withoutEntriesFrom(entries, 6)).toBe(entries);
  });
});

describe('entriesToPass (spec 0190, AC-005)', () => {
  it('counts the entries stacked right below and at the current one', () => {
    // Page at 3, a window's entry at 4, a question at 5.
    expect(entriesToPass([4, 5], 5)).toBe(2);
    expect(entriesToPass([5, 4], 5)).toBe(2);
  });

  it('stops at a gap: an entry below another page is not this page’s', () => {
    // A layer at 2 under the page at 3 (it opened a page over itself), the current entry at 4.
    expect(entriesToPass([2, 4], 4)).toBe(1);
    expect(entriesToPass([2], 4)).toBe(0);
  });

  it('only those above a window’s own entry, for its ✕', () => {
    expect(entriesToPass([4, 5, 6], 6, 4)).toBe(2);
  });

  it('nothing when the current entry is none of them', () => {
    expect(entriesToPass([], 5)).toBe(0);
    expect(entriesToPass([4], 5)).toBe(0);
  });
});
