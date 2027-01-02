// Spec 0237, REQ-002, REQ-003: a Termin of a series goes on the shopping list like any plan entry.
// It becomes an entry of its own in the same call, so the list knows where the items come from.
import { addDays, seriesEntryId, seriesPlanEntries } from '@housekeeping/core';
import { describe, expect, it } from 'vitest';

import { H, TODAY, withBackend } from './backend-test-helpers';
import {
  addPlanEntryOf,
  createActivitySeries,
  deleteActivitySeries,
  moveOccurrence,
  plannedEntryOf,
  setOccurrenceNotes,
  singleFromSeries,
} from './commands-activity-series';
import { addPlannedToList, pantryCheckRows } from './commands-shopping';
import { markVisitNotDone, rateVisit } from './commands-visits';
import { ENRICO, NADJA, SLOT_DINNER } from './seed/demo';
import { getData, snapshot } from './store';
import { TransportError, type ChangeOp } from './transport';

const fx = withBackend();

/** "Lasagne" every Friday for two; TODAY is a Friday. */
async function lasagneFridays(): Promise<{ seriesId: string; terminId: string }> {
  await fx.startEnrico();
  const seriesId = createActivitySeries({
    recipeId: 'rec-lasagne',
    rule: { type: 'weekly', every: 1, weekdays: [5] },
    startsOn: TODAY,
    slotId: SLOT_DINNER,
    eaterIds: [ENRICO, NADJA],
    guests: 0,
  });
  await fx.settle();
  fx.clearCalls();
  return { seriesId, terminId: seriesEntryId(seriesId, TODAY) };
}
const lasagneEntries = () =>
  getData().planEntries.filter(
    (entry) =>
      entry.recipeId === 'rec-lasagne' && entry.date === TODAY && entry.series === undefined,
  );
const termine = (seriesId: string) =>
  seriesPlanEntries(
    getData().activitySeries,
    getData().activitySeriesExceptions,
    TODAY,
    addDays(TODAY, 13),
  )
    .filter((entry) => entry.series?.seriesId === seriesId)
    .map((entry) => entry.date);
/** The entries behind "Lasagne" on the list, without the sample one of today. */
const entryIdsOnList = () =>
  new Set(
    getData().items.flatMap((item) =>
      item.contributions.flatMap((c) =>
        c.source.kind === 'recipe' &&
        c.source.recipeId === 'rec-lasagne' &&
        c.source.entryId !== 'plan-2'
          ? [c.source.entryId]
          : [],
      ),
    ),
  );

describe('a Termin of a series on the shopping list (spec 0237)', () => {
  it('AC-006, AC-010: the pantry check knows a Termin like an entry, for its people', async () => {
    const { terminId } = await lasagneFridays();
    const rows = pantryCheckRows([terminId]);
    expect(rows.length).toBeGreaterThan(0);
    const direct = pantryCheckRows([], [{ recipeId: 'rec-lasagne', portions: 2 }]);
    expect(rows.map((row) => [row.name, row.amount])).toEqual(
      direct.map((row) => [row.name, row.amount]),
    );
    expect(rows[0]?.sources[0]).toContain('(Fr)');
  });

  it('AC-006: list and entry come in one call; the other Fridays stay in the series', async () => {
    const { seriesId, terminId } = await lasagneFridays();
    const before = lasagneEntries().length;
    addPlannedToList(pantryCheckRows([terminId]));
    await fx.settle();

    const writes = fx.calls.filter((call) => call.fn === 'applyChanges');
    expect(writes).toHaveLength(1);
    expect(fx.calls).toHaveLength(1);
    const kinds = (writes[0]?.args[1] as ChangeOp[]).map((op) => ('kind' in op ? op.kind : ''));
    expect(kinds).toContain('replace_entry_contributions');

    expect(lasagneEntries()).toHaveLength(before + 1);
    const entry = lasagneEntries().at(-1);
    expect(entry).toMatchObject({ eaterIds: [ENRICO, NADJA], portions: 2, slotId: SLOT_DINNER });
    expect(fx.server.row(H, 'meal_plan_entries', entry?.id ?? '')).toBeDefined();
    expect(entryIdsOnList()).toEqual(new Set([entry?.id]));
    expect(termine(seriesId)).toEqual([addDays(TODAY, 7)]);
  });

  it('AC-006: from the window of the Termin, with its id at the recipe', async () => {
    const { seriesId, terminId } = await lasagneFridays();
    addPlannedToList(
      pantryCheckRows([], [{ recipeId: 'rec-lasagne', portions: 2, entryId: terminId }]),
    );
    await fx.settle();
    expect(entryIdsOnList()).toEqual(new Set([lasagneEntries().at(-1)?.id]));
    expect(termine(seriesId)).toEqual([addDays(TODAY, 7)]);
  });

  it('AC-006, AC-013: a Termin moved to an earlier day is planned, shopped for and rated like the others', async () => {
    const { seriesId } = await lasagneFridays();
    const friday = addDays(TODAY, 7);
    moveOccurrence(seriesId, friday, { date: addDays(friday, -1) });
    await fx.settle();
    const terminId = seriesEntryId(seriesId, friday);
    expect(plannedEntryOf(terminId)).toMatchObject({ date: addDays(friday, -1), portions: 2 });
    expect(pantryCheckRows([terminId]).length).toBeGreaterThan(0);
    addPlannedToList(pantryCheckRows([terminId]));
    await fx.settle();
    expect(plannedEntryOf(terminId)).toBeUndefined();
    expect(getData().planEntries).toContainEqual(
      expect.objectContaining({ recipeId: 'rec-lasagne', date: addDays(friday, -1) }),
    );
  });

  it('"Einmalig" works on a Termin moved to an earlier day', async () => {
    const { seriesId } = await lasagneFridays();
    const friday = addDays(TODAY, 7);
    moveOccurrence(seriesId, friday, { date: addDays(friday, -1) });
    await fx.settle();
    const entryId = singleFromSeries(seriesId, friday, {});
    expect(getData().planEntries.find((entry) => entry.id === entryId)?.date).toBe(
      addDays(friday, -1),
    );
  });

  it('AC-007: "Rückgängig" takes the items away and gives the Termin back to the series', async () => {
    const { seriesId, terminId } = await lasagneFridays();
    const before = lasagneEntries().length;
    const restore = snapshot();
    addPlannedToList(pantryCheckRows([terminId]));
    await fx.settle();
    restore();
    await fx.settle();
    expect(entryIdsOnList()).toEqual(new Set());
    expect(lasagneEntries()).toHaveLength(before);
    expect(termine(seriesId)).toEqual([TODAY, addDays(TODAY, 7)]);
    expect(fx.server.rows(H, 'activity_series_exceptions')).toEqual([]);
  });

  it('AC-008: refused by the server, neither items nor an entry stay, the Termin is back', async () => {
    const { seriesId, terminId } = await lasagneFridays();
    const items = getData().items;
    const before = lasagneEntries().length;
    fx.server.failNext('apply_changes', new TransportError('permanent', 'boom', 400));
    addPlannedToList(pantryCheckRows([terminId]));
    await fx.settle();
    expect(getData().items).toEqual(items);
    expect(lasagneEntries()).toHaveLength(before);
    expect(termine(seriesId)).toEqual([TODAY, addDays(TODAY, 7)]);
  });

  it('a series deleted meanwhile: the ingredients still come, without an entry', async () => {
    const { seriesId, terminId } = await lasagneFridays();
    const rows = pantryCheckRows([terminId]);
    const before = lasagneEntries().length;
    deleteActivitySeries(seriesId, TODAY);
    expect(addPlannedToList(rows)).toBe(rows.length);
    await fx.settle();
    expect(lasagneEntries()).toHaveLength(before);
    expect(entryIdsOnList()).toEqual(new Set([undefined]));
  });
});

describe('"Reste" of a Termin of a series (spec 0237, REQ-004)', () => {
  it('AC-016: one call makes the Termin an entry and plans its leftovers on it', async () => {
    const { seriesId, terminId } = await lasagneFridays();
    const before = lasagneEntries().length;
    const id = addPlanEntryOf({
      date: addDays(TODAY, 1),
      slotId: SLOT_DINNER,
      kind: 'leftovers',
      leftoversOfEntryId: terminId,
      eaterIds: [ENRICO],
    });
    await fx.settle();
    expect(fx.calls.filter((call) => call.fn === 'applyChanges')).toHaveLength(1);
    expect(lasagneEntries()).toHaveLength(before + 1);
    expect(fx.server.row(H, 'meal_plan_entries', id)?.leftovers_of_entry_id).toBe(
      lasagneEntries().at(-1)?.id,
    );
    expect(termine(seriesId)).toEqual([addDays(TODAY, 7)]);
  });
});

describe('a Termin with a Notiz (spec 0162, AC-004; spec 0237)', () => {
  it('AC-013, AC-021: the stars take the Notiz over too', async () => {
    const { seriesId, terminId } = await lasagneFridays();
    await setOccurrenceNotes(seriesId, TODAY, 'mit Salat');
    const termin = plannedEntryOf(terminId);
    if (!termin) throw new Error('fixture');
    rateVisit(termin, 4);
    await fx.settle();
    expect(lasagneEntries().at(-1)).toMatchObject({ notes: 'mit Salat', ratings: { [ENRICO]: 4 } });
    expect(fx.server.rows(H, 'activity_series_notes')).toEqual([]);
  });

  it('AC-021: "Nicht gemacht" and "Auf die Liste" take the Notiz over to the entry', async () => {
    const { seriesId, terminId } = await lasagneFridays();
    await setOccurrenceNotes(seriesId, TODAY, 'mit Salat');
    addPlannedToList(pantryCheckRows([terminId]));
    await setOccurrenceNotes(seriesId, addDays(TODAY, 7), 'ohne Käse');
    const next = plannedEntryOf(seriesEntryId(seriesId, addDays(TODAY, 7)));
    if (!next) throw new Error('fixture');
    markVisitNotDone(next);
    await fx.settle();
    expect(lasagneEntries().at(-1)?.notes).toBe('mit Salat');
    expect(getData().planEntries.at(-1)).toMatchObject({ notes: 'ohne Käse', notDone: true });
    expect(fx.server.rows(H, 'activity_series_notes')).toEqual([]);
  });
});
