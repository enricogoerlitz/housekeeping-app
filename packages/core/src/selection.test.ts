// Spec 0070, REQ-002: a row of the "Auswahl" shows when its item is planned next.
import { describe, expect, it } from 'vitest';

import { selectionPlannedLabel } from './selection';
import type { MealPlanEntry, SelectionItem } from './types';

const entry = (partial: Partial<MealPlanEntry> & Pick<MealPlanEntry, 'id'>): MealPlanEntry => ({
  date: null,
  slotId: 'slot-abend',
  kind: 'recipe',
  eaterIds: [],
  guests: 0,
  portions: 2,
  variants: [],
  sort: 0,
  ...partial,
});

const lasagne: Pick<SelectionItem, 'kind' | 'itemId'> = { kind: 'recipe', itemId: 'rec-lasagne' };
const today = '2026-12-01';

describe('selectionPlannedLabel', () => {
  it('AC-031: names the next day on or after today', () => {
    const entries = [
      entry({ id: 'e1', date: '2026-12-05', recipeId: 'rec-lasagne' }),
      entry({ id: 'e2', date: '2026-12-03', recipeId: 'rec-lasagne' }),
      entry({ id: 'e3', date: '2026-11-28', recipeId: 'rec-lasagne' }),
    ];
    expect(selectionPlannedLabel(entries, lasagne, today)).toBe('eingeplant Do 3.12.');
  });

  it('AC-031: today counts', () => {
    const entries = [entry({ id: 'e1', date: today, recipeId: 'rec-lasagne' })];
    expect(selectionPlannedLabel(entries, lasagne, today)).toBe('eingeplant Di 1.12.');
  });

  it('AC-031: planned without a day reads "vorgemerkt"', () => {
    const entries = [entry({ id: 'e1', date: null, recipeId: 'rec-lasagne' })];
    expect(selectionPlannedLabel(entries, lasagne, today)).toBe('vorgemerkt');
  });

  it('AC-031: past days, other items and other kinds are not planned', () => {
    const entries = [
      entry({ id: 'e1', date: '2026-11-30', recipeId: 'rec-lasagne' }),
      entry({ id: 'e2', date: '2026-12-03', recipeId: 'rec-curry' }),
      entry({ id: 'e3', date: '2026-12-03', kind: 'restaurant', restaurantId: 'rec-lasagne' }),
    ];
    expect(selectionPlannedLabel(entries, lasagne, today)).toBeUndefined();
  });

  it('AC-031: restaurants and activities match their own id', () => {
    const entries = [
      entry({ id: 'e1', date: '2026-12-04', kind: 'restaurant', restaurantId: 'res-1' }),
      entry({ id: 'e2', date: '2026-12-02', kind: 'activity', activityId: 'act-1' }),
    ];
    expect(selectionPlannedLabel(entries, { kind: 'restaurant', itemId: 'res-1' }, today)).toBe(
      'eingeplant Fr 4.12.',
    );
    expect(selectionPlannedLabel(entries, { kind: 'activity', itemId: 'act-1' }, today)).toBe(
      'eingeplant Mi 2.12.',
    );
  });
});
