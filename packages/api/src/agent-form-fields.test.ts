import {
  ARTICLE_FORM_FIELDS,
  CHORE_FORM_FIELDS,
  RECURRING_FORM_FIELDS,
  TRIP_FORM_FIELDS,
} from '@housekeeping/core';
import { describe, expect, expectTypeOf, it } from 'vitest';

import type { createArticle } from './commands-articles';
import type { createChore } from './commands-chores';
import type { createRecurringItem } from './commands-recurring';
import type { createTrip } from './commands-trips';

// Spec 0127, AC-004: a field a window's command gains fails here until the draft fills it or
// leaves it out with a reason (agent-form-seed.ts).

type Keys<T> = keyof T & string;

describe('form draft fields against the commands (spec 0127)', () => {
  it('AC-004: each command field has its draft field or a reason', () => {
    expectTypeOf<Keys<typeof TRIP_FORM_FIELDS>>().toEqualTypeOf<
      Keys<Parameters<typeof createTrip>[0]>
    >();
    expectTypeOf<Keys<typeof CHORE_FORM_FIELDS>>().toEqualTypeOf<
      Keys<Parameters<typeof createChore>[0]>
    >();
    expectTypeOf<Keys<typeof RECURRING_FORM_FIELDS>>().toEqualTypeOf<
      Keys<Parameters<typeof createRecurringItem>[0]>
    >();
    expectTypeOf<Keys<typeof ARTICLE_FORM_FIELDS>>().toEqualTypeOf<
      Keys<Parameters<typeof createArticle>[0]>
    >();
    expect(Object.keys(TRIP_FORM_FIELDS)).toContain('bagIds');
  });
});
