import { describe, expect, it } from 'vitest';

import { pagedList, PAGE_STEP } from './paged-list';

describe('pagedList (spec 0162, REQ-007)', () => {
  const items = Array.from({ length: 12 }, (_, i) => i);

  it('AC-019: 12 items show 5 first, then 10, then all 12; "Mehr anzeigen" goes with the last', () => {
    expect(PAGE_STEP).toBe(5);
    expect(pagedList(items, 0)).toMatchObject({ shown: items.slice(0, 5), hasMore: true });
    expect(pagedList(items, 1)).toMatchObject({ shown: items.slice(0, 10), hasMore: true });
    expect(pagedList(items, 2)).toMatchObject({ shown: items, hasMore: false });
  });

  it('AC-020: 5 or fewer items have no "Mehr anzeigen"', () => {
    expect(pagedList(items.slice(0, 5), 0)).toMatchObject({
      shown: items.slice(0, 5),
      hasMore: false,
    });
    expect(pagedList([], 0)).toMatchObject({ shown: [], hasMore: false });
  });
});
