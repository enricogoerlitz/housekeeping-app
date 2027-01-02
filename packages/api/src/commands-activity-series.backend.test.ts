// Spec 0041: kinds, own symbol and "Merken" of activities, series with cancelled and moved
// Termine, and "Serie bearbeiten" as one apply_changes call, through the fake server and the
// other device's delta sync.
import { addDays, isoWeekday, seriesPlanEntries } from '@housekeeping/core';
import { describe, expect, it } from 'vitest';

import { H, TODAY, withBackend } from './backend-test-helpers';
import {
  createActivity,
  createActivityKind,
  deleteActivityKind,
  updateActivity,
  updateActivityKind,
} from './commands-activities';
import {
  adoptOccurrence,
  repeatPlanEntry,
  singleFromSeries,
  cancelOccurrence,
  createActivitySeries,
  deleteActivitySeries,
  editActivitySeries,
  moveOccurrence,
  restoreOccurrence,
  setOccurrenceNotes,
  type SeriesDraft,
} from './commands-activity-series';
import { deleteActivity } from './commands-places';
import { addPlanEntry } from './commands-plan';
import { ENRICO, SLOT_DINNER } from './seed/demo';
import { getData } from './store';
import type { ChangeOp } from './transport';

const fx = withBackend();
const opsOf = (index: number) => (fx.calls[index]?.args[1] ?? []) as ChangeOp[];
const kindNamed = (name: string) => getData().activityKinds.find((kind) => kind.name === name);

const weekly = (startsOn: string): SeriesDraft => ({
  activityId: 'act-bouldern',
  rule: { type: 'weekly', every: 1, weekdays: [2] },
  startsOn,
  slotId: SLOT_DINNER,
  startsAt: '18:00',
  eaterIds: [],
  guests: 0,
});

describe('kinds (REQ-001)', () => {
  it('REQ-001: the household has the default kinds', async () => {
    await fx.startEnrico();
    expect(getData().activityKinds.map((kind) => kind.name)).toEqual([
      'Geburtstag',
      'Sport',
      'Ausflug',
      'Kultur',
      'Essen gehen',
      'Treffen',
      'Reise',
      'Sonstiges',
    ]);
  });

  it('AC-001: "Bouldern" with kind "Sport" carries the kind; AC-005: an own symbol wins', async () => {
    await fx.startEnrico();
    const sport = kindNamed('Sport');
    const id = createActivity({ name: 'Bouldern draußen', kindId: sport?.id });
    updateActivity(id, { icon: 'mountain' });
    await fx.settle();
    expect(fx.server.row(H, 'activities', id)).toMatchObject({
      kind_id: sport?.id,
      icon: 'mountain',
      remembered: true,
    });
  });

  it('AC-002: "Wellness" with a symbol is there for the whole household', async () => {
    await fx.startEnrico();
    const nadja = await fx.startNadja();
    const id = createActivityKind('Wellness', 'bath');
    await fx.settle(nadja);
    expect(opsOf(0)).toEqual([
      {
        kind: 'insert',
        table: 'activity_kinds',
        row: { id, name: 'Wellness', name_key: 'wellness', icon: 'bath' },
      },
    ]);
    expect(fx.nadjaData(nadja).activityKinds).toContainEqual({
      id,
      name: 'Wellness',
      icon: 'bath',
    });
  });

  it('AC-002: a taken or empty name is refused before anything is sent', async () => {
    await fx.startEnrico();
    expect(() => createActivityKind(' sport ', 'heart')).toThrow('Gibt es schon: Sport');
    expect(() => createActivityKind('  ', 'heart')).toThrow('Name fehlt');
    const sport = kindNamed('Sport');
    if (!sport) throw new Error('fixture: no Sport');
    expect(() => updateActivityKind(sport.id, { name: 'Kultur' })).toThrow('Gibt es schon: Kultur');
    await fx.settle();
    expect(fx.calls).toEqual([]);
  });

  it('AC-003: deleting "Sport" keeps Bouldern, without a kind, here and on the other device', async () => {
    await fx.startEnrico();
    const nadja = await fx.startNadja();
    const sport = kindNamed('Sport');
    if (!sport) throw new Error('fixture: no Sport');
    updateActivityKind(sport.id, { name: 'Bewegung', icon: 'bike' });
    deleteActivityKind(sport.id);
    await fx.settle(nadja);
    expect(opsOf(1)).toEqual([{ kind: 'delete', table: 'activity_kinds', id: sport.id }]);
    const bouldern = (data: ReturnType<typeof getData>) =>
      data.activities.find((activity) => activity.id === 'act-bouldern');
    expect(bouldern(getData())?.kindId).toBeUndefined();
    expect(bouldern(fx.nadjaData(nadja))?.kindId).toBeUndefined();
    expect(fx.server.row(H, 'activities', 'act-bouldern')).toMatchObject({ kind_id: null });
  });

  it('AC-012: "Merken" off reaches the other device', async () => {
    await fx.startEnrico();
    const nadja = await fx.startNadja();
    const id = createActivity({ name: 'Autofahren', remembered: false });
    await fx.settle(nadja);
    expect(fx.nadjaData(nadja).activities.find((activity) => activity.id === id)?.remembered).toBe(
      false,
    );
  });
});

describe('series (REQ-003)', () => {
  it('AC-007, AC-014: a weekly series with people reaches the other device and its calendar', async () => {
    await fx.startEnrico();
    const nadja = await fx.startNadja();
    const start = addDays(TODAY, 1);
    const id = createActivitySeries({ ...weekly(start), eaterIds: [ENRICO], guests: 2 });
    await fx.settle(nadja);
    expect(fx.server.row(H, 'activity_series', id)).toMatchObject({
      rule: { type: 'weekly', every: 1, weekdays: [2] },
      starts_on: start,
      starts_at: '18:00:00',
      eater_ids: [ENRICO],
      guests: 2,
    });
    const other = fx.nadjaData(nadja);
    const entries = seriesPlanEntries(
      other.activitySeries,
      other.activitySeriesExceptions,
      start,
      addDays(start, 13),
    );
    expect(entries).toHaveLength(2);
    expect(entries[0]).toMatchObject({ activityId: 'act-bouldern', eaterIds: [ENRICO], guests: 2 });
  });

  it('refuses a series without weekday before anything is sent', async () => {
    await fx.startEnrico();
    expect(() =>
      createActivitySeries({ ...weekly(TODAY), rule: { type: 'weekly', every: 1, weekdays: [] } }),
    ).toThrow('Wähl mindestens einen Wochentag.');
    await fx.settle();
    expect(fx.calls).toEqual([]);
  });

  it('AC-008: cancel, move and take back a single Termin', async () => {
    await fx.startEnrico();
    const id = createActivitySeries(weekly(TODAY));
    const on = seriesPlanEntries(getData().activitySeries, [], TODAY, addDays(TODAY, 6))[0]?.series
      ?.on;
    if (!on) throw new Error('fixture: no Termin in the first week');
    cancelOccurrence(id, on);
    moveOccurrence(id, on, { date: addDays(on, 1), startsAt: '19:00' });
    await fx.settle();
    const exceptions = fx.server.rows(H, 'activity_series_exceptions');
    expect(exceptions).toEqual([
      expect.objectContaining({
        series_id: id,
        on_date: on,
        moved_to: addDays(on, 1),
        starts_at: '19:00:00',
      }),
    ]);
    restoreOccurrence(id, on);
    await fx.settle();
    expect(fx.server.rows(H, 'activity_series_exceptions')).toEqual([]);
  });

  it('AC-009: "Serie bearbeiten" ends the series, starts the new one and moves its exception in one call', async () => {
    await fx.startEnrico();
    const start = addDays(TODAY, -21);
    const id = createActivitySeries(weekly(start));
    const future = seriesPlanEntries(
      getData().activitySeries,
      [],
      addDays(TODAY, 1),
      addDays(TODAY, 7),
    )[0]?.series?.on;
    if (!future) throw new Error('fixture: no Termin next week');
    cancelOccurrence(id, future);
    await fx.settle();
    const before = fx.calls.length;
    const plan = editActivitySeries(id, { startsAt: '19:00' }, TODAY);
    await fx.settle();
    expect(plan.kind).toBe('split');
    expect(fx.calls).toHaveLength(before + 1);
    const ops = opsOf(before);
    expect(ops.map((op) => [op.kind, 'table' in op ? op.table : undefined])).toEqual([
      ['patch', 'activity_series'],
      ['insert', 'activity_series'],
      ['patch', 'activity_series_exceptions'],
    ]);
    const series = fx.server.rows(H, 'activity_series');
    expect(series.map((row) => [row.starts_at, row.ends_on])).toEqual([
      ['18:00:00', addDays(TODAY, -1)],
      ['19:00:00', null],
    ]);
    const next = series.find((row) => row.starts_at === '19:00:00');
    expect(fx.server.rows(H, 'activity_series_exceptions')[0]).toMatchObject({
      series_id: next?.id,
    });
  });

  it('AC-009: a series that has not started is changed as a whole; one without Termine refuses', async () => {
    await fx.startEnrico();
    const id = createActivitySeries(weekly(addDays(TODAY, 7)));
    expect(editActivitySeries(id, { guests: 1 }, TODAY).kind).toBe('update');
    const ended = createActivitySeries({
      ...weekly(addDays(TODAY, -30)),
      endsOn: addDays(TODAY, -2),
    });
    expect(() => editActivitySeries(ended, { guests: 1 }, TODAY)).toThrow(
      'Die Serie hat keine Termine mehr.',
    );
    await fx.settle();
    expect(fx.server.row(H, 'activity_series', id)).toMatchObject({ guests: 1 });
  });

  it('0239 AC-001: "Serie löschen" keeps the past Termine and their Notiz, on both devices', async () => {
    await fx.startEnrico();
    const nadja = await fx.startNadja();
    const start = addDays(TODAY, -21);
    const id = createActivitySeries({
      ...weekly(start),
      rule: { type: 'weekly', every: 1, weekdays: [isoWeekday(TODAY)] },
    });
    await setOccurrenceNotes(id, addDays(TODAY, -14), 'Ramen');
    await setOccurrenceNotes(id, addDays(TODAY, 7), 'Tisch');
    cancelOccurrence(id, addDays(TODAY, -7));
    cancelOccurrence(id, addDays(TODAY, 14));
    await fx.settle(nadja);
    deleteActivitySeries(id, TODAY);
    await fx.settle(nadja);
    const left = (data: ReturnType<typeof getData>) =>
      seriesPlanEntries(
        data.activitySeries.filter((series) => series.id === id),
        data.activitySeriesExceptions,
        addDays(TODAY, -60),
        addDays(TODAY, 60),
        data.seriesNotes,
      ).map((entry) => [entry.date, entry.notes]);
    const expected = [
      [start, undefined],
      [addDays(TODAY, -14), 'Ramen'],
    ];
    expect(left(getData())).toEqual(expected);
    expect(left(fx.nadjaData(nadja))).toEqual(expected);
    expect(fx.server.row(H, 'activity_series', id)?.ends_on).toBe(addDays(TODAY, -1));
    expect(fx.server.rows(H, 'activity_series_exceptions')).toHaveLength(1);
    expect(fx.server.rows(H, 'activity_series_notes')).toHaveLength(1);
  });

  it('0239 AC-002, AC-004: a Termin brought forward stays; deleted once more, the series is gone', async () => {
    await fx.startEnrico();
    const id = createActivitySeries({
      ...weekly(addDays(TODAY, -7)),
      rule: { type: 'weekly', every: 1, weekdays: [isoWeekday(TODAY)] },
    });
    moveOccurrence(id, addDays(TODAY, 7), { date: addDays(TODAY, -1) });
    moveOccurrence(id, addDays(TODAY, -7), { date: addDays(TODAY, 3), startsAt: '19:00' });
    await fx.settle();
    deleteActivitySeries(id, TODAY);
    await fx.settle();
    const days = () =>
      seriesPlanEntries(
        getData().activitySeries.filter((series) => series.id === id),
        getData().activitySeriesExceptions,
        addDays(TODAY, -60),
        addDays(TODAY, 60),
      ).map((entry) => entry.date);
    expect(days()).toEqual([addDays(TODAY, -1)]);
    expect(
      fx.server
        .rows(H, 'activity_series_exceptions')
        .map((row) => [row.on_date, row.moved_to, row.starts_at])
        .sort(),
    ).toEqual([
      [addDays(TODAY, -7), null, null],
      [TODAY, null, null],
      [addDays(TODAY, 7), addDays(TODAY, -1), null],
    ]);
    deleteActivitySeries(id, TODAY);
    await fx.settle();
    expect(fx.server.rows(H, 'activity_series')).toEqual([]);
    expect(fx.server.rows(H, 'activity_series_exceptions')).toEqual([]);
  });

  it('0239 AC-007, AC-008: another activity from a later Termin on, or from today', async () => {
    await fx.startEnrico();
    const nadja = await fx.startNadja();
    const other = createActivity({ name: 'Klettern' });
    const id = createActivitySeries({
      ...weekly(addDays(TODAY, -7)),
      rule: { type: 'weekly', every: 1, weekdays: [isoWeekday(TODAY)] },
    });
    await setOccurrenceNotes(id, addDays(TODAY, 21), 'neu hier');
    await fx.settle();
    editActivitySeries(id, { activityId: other }, addDays(TODAY, 14));
    await fx.settle(nadja);
    const days = () => {
      const data = fx.nadjaData(nadja);
      return seriesPlanEntries(
        data.activitySeries,
        data.activitySeriesExceptions,
        addDays(TODAY, -7),
        addDays(TODAY, 21),
        data.seriesNotes,
      )
        .sort((a, b) => (a.date ?? '').localeCompare(b.date ?? ''))
        .map((entry) => [entry.activityId === other ? 'neu' : 'alt', entry.notes]);
    };
    expect(days()).toEqual([
      ['alt', undefined],
      ['alt', undefined],
      ['alt', undefined],
      ['neu', undefined],
      ['neu', 'neu hier'],
    ]);
    editActivitySeries(id, { activityId: other }, TODAY);
    await fx.settle(nadja);
    expect(days().map(([name]) => name)).toEqual(['alt', 'neu', 'neu', 'neu', 'neu']);
  });

  it('0239 AC-010, AC-012: not started, the whole series; never another kind', async () => {
    await fx.startEnrico();
    const other = createActivity({ name: 'Klettern' });
    const id = createActivitySeries(weekly(addDays(TODAY, 7)));
    cancelOccurrence(id, addDays(TODAY, 14));
    await fx.settle();
    editActivitySeries(id, { activityId: other, guests: 2 }, TODAY);
    await fx.settle();
    const rows = fx.server.rows(H, 'activity_series');
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ activity_id: other, guests: 2 });
    expect(fx.server.rows(H, 'activity_series_exceptions')[0]?.series_id).toBe(rows[0]?.id);
    const now = String(rows[0]?.id);
    expect(() => editActivitySeries(now, { recipeId: 'rec-lasagne' }, TODAY)).toThrow();
    expect(fx.server.rows(H, 'activity_series')).toHaveLength(1);
  });

  it('0239 AC-008: another activity leaves a Termin brought forward to the past as it was', async () => {
    await fx.startEnrico();
    const nadja = await fx.startNadja();
    const other = createActivity({ name: 'Klettern' });
    const id = createActivitySeries({
      ...weekly(addDays(TODAY, -7)),
      rule: { type: 'weekly', every: 1, weekdays: [isoWeekday(TODAY)] },
    });
    moveOccurrence(id, addDays(TODAY, 14), { date: addDays(TODAY, -1) });
    moveOccurrence(id, addDays(TODAY, 7), { date: addDays(TODAY, 8) });
    await setOccurrenceNotes(id, addDays(TODAY, 14), 'war gut');
    await setOccurrenceNotes(id, addDays(TODAY, 7), 'Tisch');
    await fx.settle();
    editActivitySeries(id, { activityId: other }, TODAY);
    await fx.settle(nadja);
    const days = (data: ReturnType<typeof getData>) =>
      seriesPlanEntries(
        data.activitySeries,
        data.activitySeriesExceptions,
        addDays(TODAY, -7),
        addDays(TODAY, 21),
        data.seriesNotes,
      )
        .sort((a, b) => (a.date ?? '').localeCompare(b.date ?? ''))
        .map((entry) => [entry.date, entry.activityId === other ? 'neu' : 'alt', entry.notes]);
    const expected = [
      [addDays(TODAY, -7), 'alt', undefined],
      [addDays(TODAY, -1), 'alt', 'war gut'],
      [TODAY, 'neu', undefined],
      [addDays(TODAY, 8), 'neu', 'Tisch'],
      [addDays(TODAY, 21), 'neu', undefined],
    ];
    expect(days(getData())).toEqual(expected);
    expect(days(fx.nadjaData(nadja))).toEqual(expected);
  });

  it('0239 AC-001: asked for "ab heute", a series ended meanwhile keeps its past', async () => {
    await fx.startEnrico();
    const id = createActivitySeries({
      ...weekly(addDays(TODAY, -7)),
      rule: { type: 'weekly', every: 1, weekdays: [isoWeekday(TODAY)] },
    });
    await fx.settle();
    // The other device deleted it while the question stood open here.
    deleteActivitySeries(id, TODAY);
    await fx.settle();
    deleteActivitySeries(id, TODAY, { keepPast: true });
    await fx.settle();
    expect(fx.server.rows(H, 'activity_series').map((row) => row.id)).toEqual([id]);
    deleteActivitySeries(id, TODAY);
    await fx.settle();
    expect(fx.server.rows(H, 'activity_series')).toEqual([]);
  });

  it('0239 AC-010: a series deleted on the other device does not come back with another target', async () => {
    await fx.startEnrico();
    const other = createActivity({ name: 'Klettern' });
    const id = createActivitySeries(weekly(addDays(TODAY, 7)));
    await fx.settle();
    fx.server.deleteRow(H, 'activity_series', id);
    editActivitySeries(id, { activityId: other }, TODAY);
    await fx.settle();
    expect(fx.server.rows(H, 'activity_series')).toEqual([]);
    expect(getData().activitySeries).toEqual([]);
  });

  it('0239 AC-011: "Einmalig" with another activity', async () => {
    await fx.startEnrico();
    const other = createActivity({ name: 'Klettern' });
    const id = createActivitySeries({
      ...weekly(TODAY),
      rule: { type: 'weekly', every: 1, weekdays: [isoWeekday(TODAY)] },
    });
    await fx.settle();
    const entry = singleFromSeries(id, addDays(TODAY, 7), { activityId: other });
    await fx.settle();
    expect(fx.server.row(H, 'meal_plan_entries', entry)).toMatchObject({ activity_id: other });
  });

  it('"Serie löschen" takes its exceptions along; deleting the activity takes its series', async () => {
    await fx.startEnrico();
    const id = createActivitySeries(weekly(TODAY));
    cancelOccurrence(id, addDays(TODAY, 30));
    deleteActivitySeries(id, TODAY);
    const other = createActivitySeries(weekly(TODAY));
    await fx.settle();
    expect(fx.server.rows(H, 'activity_series').map((row) => row.id)).toEqual([other]);
    expect(fx.server.rows(H, 'activity_series_exceptions')).toEqual([]);
    const deletion = deleteActivity('act-bouldern');
    await deletion?.confirmed;
    await fx.settle();
    expect(getData().activitySeries).toEqual([]);
    expect(fx.server.rows(H, 'activity_series')).toEqual([]);
  });
});

describe('series of recipes and restaurants (spec 0071, REQ-007)', () => {
  const pizzaFridays = (startsOn: string): SeriesDraft => ({
    recipeId: 'rec-lasagne',
    rule: { type: 'weekly', every: 1, weekdays: [5] },
    startsOn,
    slotId: SLOT_DINNER,
    eaterIds: [ENRICO],
    guests: 1,
  });

  it('REQ-007: "Lasagne" every Friday is one insert and shows its Termine as recipe entries', async () => {
    await fx.startEnrico();
    const id = createActivitySeries(pizzaFridays(TODAY));
    await fx.settle();
    expect(fx.server.row(H, 'activity_series', id)).toMatchObject({
      recipe_id: 'rec-lasagne',
      activity_id: null,
    });
    const termine = seriesPlanEntries(
      getData().activitySeries,
      getData().activitySeriesExceptions,
      TODAY,
      addDays(TODAY, 13),
    ).filter((entry) => entry.series?.seriesId === id);
    expect(termine).toHaveLength(2);
    expect(termine[0]).toMatchObject({ kind: 'recipe', recipeId: 'rec-lasagne', portions: 2 });
  });

  it('REQ-007: "Übernehmen" makes one Termin a real entry and takes it out of the series, in one call', async () => {
    await fx.startEnrico();
    const id = createActivitySeries(pizzaFridays(TODAY));
    await fx.settle();
    const [first] = seriesPlanEntries(
      getData().activitySeries,
      [],
      TODAY,
      addDays(TODAY, 6),
    ).filter((entry) => entry.series?.seriesId === id);
    if (!first?.series) throw new Error('fixture');
    fx.clearCalls();

    const entryId = adoptOccurrence(id, first.series.on);
    await fx.settle();
    expect(fx.calls.filter((call) => call.fn === 'applyChanges')).toHaveLength(1);
    expect(getData().planEntries.find((entry) => entry.id === entryId)).toMatchObject({
      kind: 'recipe',
      recipeId: 'rec-lasagne',
      date: first.date,
      slotId: SLOT_DINNER,
      eaterIds: [ENRICO],
      guests: 1,
    });
    const after = seriesPlanEntries(
      getData().activitySeries,
      getData().activitySeriesExceptions,
      TODAY,
      addDays(TODAY, 6),
    ).filter((entry) => entry.series?.seriesId === id);
    expect(after).toEqual([]);
  });
});

describe('"bis" of a series (spec 0096, REQ-001)', () => {
  it('AC-006: every Termin of "Bouldern" 18:00–20:00 shows both; "Übernehmen" and a move keep "bis"', async () => {
    await fx.startEnrico();
    const id = createActivitySeries({ ...weekly(TODAY), endsAt: '20:00' });
    await fx.settle();
    expect(fx.server.row(H, 'activity_series', id)?.ends_at).toBe('20:00:00');
    const termine = seriesPlanEntries(getData().activitySeries, [], TODAY, addDays(TODAY, 13));
    expect(termine.length).toBeGreaterThan(0);
    for (const termin of termine)
      expect(termin).toMatchObject({ startsAt: '18:00', endsAt: '20:00' });
    const [first, second] = termine;
    if (!first?.series || !second?.series) throw new Error('fixture');

    const entryId = adoptOccurrence(id, first.series.on);
    expect(getData().planEntries.find((entry) => entry.id === entryId)).toMatchObject({
      startsAt: '18:00',
      endsAt: '20:00',
    });
    moveOccurrence(id, second.series.on, { date: addDays(second.series.on, 1), endsAt: '21:00' });
    const moved = seriesPlanEntries(
      getData().activitySeries,
      getData().activitySeriesExceptions,
      TODAY,
      addDays(TODAY, 14),
    ).find((entry) => entry.date === addDays(second.series?.on ?? '', 1));
    expect(moved).toMatchObject({ startsAt: '18:00', endsAt: '21:00' });
  });

  it('AC-006: "Serie bearbeiten" changes "bis"; a planned entry repeated keeps its "bis"', async () => {
    await fx.startEnrico();
    const id = createActivitySeries(weekly(addDays(TODAY, 1)));
    editActivitySeries(id, { endsAt: '19:30' }, TODAY);
    expect(getData().activitySeries.find((series) => series.id === id)?.endsAt).toBe('19:30');

    const entryId = addPlanEntry({
      date: addDays(TODAY, 2),
      slotId: SLOT_DINNER,
      kind: 'activity',
      activityId: 'act-bouldern',
      startsAt: '10:00',
      endsAt: '12:00',
      eaterIds: [ENRICO],
    });
    const seriesId = repeatPlanEntry(entryId, { type: 'weekly', every: 1, weekdays: [1] });
    expect(getData().activitySeries.find((series) => series.id === seriesId)).toMatchObject({
      startsAt: '10:00',
      endsAt: '12:00',
    });
  });
});

describe('a planned entry becomes a series (spec 0070, AC-050)', () => {
  it('AC-050: "Lasagne" on a Friday repeated weekly is one call: the series starts there, the entry goes', async () => {
    await fx.startEnrico();
    const friday = addDays(TODAY, (5 - new Date(`${TODAY}T12:00:00Z`).getUTCDay() + 7) % 7 || 7);
    const entryId = addPlanEntry({
      date: friday,
      slotId: SLOT_DINNER,
      kind: 'recipe',
      recipeId: 'rec-lasagne',
      eaterIds: [ENRICO],
      guests: 1,
    });
    await fx.settle();
    fx.clearCalls();

    const seriesId = repeatPlanEntry(entryId, { type: 'weekly', every: 1, weekdays: [5] });
    await fx.settle();
    expect(fx.calls.filter((call) => call.fn === 'applyChanges')).toHaveLength(1);
    expect(getData().planEntries.some((entry) => entry.id === entryId)).toBe(false);
    expect(getData().activitySeries.find((series) => series.id === seriesId)).toMatchObject({
      recipeId: 'rec-lasagne',
      startsOn: friday,
      slotId: SLOT_DINNER,
      eaterIds: [ENRICO],
      guests: 1,
    });
    expect(fx.server.rows(H, 'meal_plan_entries').some((row) => row.id === entryId)).toBe(false);
  });

  it('AC-050: an entry without a day or of free text cannot repeat', async () => {
    await fx.startEnrico();
    const noted = addPlanEntry({
      date: null,
      slotId: SLOT_DINNER,
      kind: 'recipe',
      recipeId: 'rec-lasagne',
      eaterIds: [],
      guests: 0,
    });
    const text = addPlanEntry({
      date: TODAY,
      slotId: SLOT_DINNER,
      kind: 'text',
      text: 'Pizza',
      eaterIds: [],
      guests: 0,
    });
    const weekly = { type: 'weekly' as const, every: 1, weekdays: [1] };
    expect(() => repeatPlanEntry(noted, weekly)).toThrow();
    expect(() => repeatPlanEntry(text, weekly)).toThrow();
  });
});

describe('a series becomes single again (spec 0097, REQ-002)', () => {
  const tomorrow = addDays(TODAY, 1);
  const weekday = ((new Date(`${tomorrow}T12:00:00Z`).getUTCDay() + 6) % 7) + 1;
  const series = (startsOn: string): SeriesDraft => ({
    ...weekly(startsOn),
    rule: { type: 'weekly', every: 1, weekdays: [weekday] },
  });
  const termine = (id: string) =>
    seriesPlanEntries(
      getData().activitySeries,
      getData().activitySeriesExceptions,
      addDays(TODAY, -30),
      addDays(TODAY, 30),
    )
      .filter((entry) => entry.series?.seriesId === id)
      .map((entry) => entry.date);

  it("AC-005, AC-007: tomorrow becomes a single entry with the form's people; earlier Termine stay, later go, in one call", async () => {
    await fx.startEnrico();
    const id = createActivitySeries(series(addDays(tomorrow, -14)));
    cancelOccurrence(id, addDays(tomorrow, 14));
    await fx.settle();
    fx.clearCalls();

    const entryId = singleFromSeries(id, tomorrow, { eaterIds: [ENRICO], startsAt: '19:00' });
    await fx.settle();
    expect(fx.calls.filter((call) => call.fn === 'applyChanges')).toHaveLength(1);
    expect(getData().planEntries.find((entry) => entry.id === entryId)).toMatchObject({
      kind: 'activity',
      activityId: 'act-bouldern',
      date: tomorrow,
      startsAt: '19:00',
      eaterIds: [ENRICO],
    });
    expect(termine(id)).toEqual([addDays(tomorrow, -14), addDays(tomorrow, -7)]);
    expect(getData().activitySeries.find((candidate) => candidate.id === id)?.endsOn).toBe(TODAY);
    expect(getData().activitySeriesExceptions.some((exception) => exception.seriesId === id)).toBe(
      false,
    );
    expect(fx.server.row(H, 'activity_series', id)?.ends_on).toBe(TODAY);
  });

  it('AC-006: a series that starts with this Termin is gone; only the single entry stays', async () => {
    await fx.startEnrico();
    const id = createActivitySeries(series(tomorrow));
    await fx.settle();
    const entryId = singleFromSeries(id, tomorrow, {});
    await fx.settle();
    expect(getData().activitySeries.some((candidate) => candidate.id === id)).toBe(false);
    expect(fx.server.rows(H, 'activity_series').some((row) => row.id === id)).toBe(false);
    expect(getData().planEntries.find((entry) => entry.id === entryId)?.date).toBe(tomorrow);
  });

  it('refuses a Termin that is not there before anything is sent', async () => {
    await fx.startEnrico();
    const id = createActivitySeries(series(tomorrow));
    await fx.settle();
    fx.clearCalls();
    expect(() => singleFromSeries(id, addDays(tomorrow, 1), {})).toThrow(
      'Diesen Termin gibt es nicht mehr.',
    );
    expect(fx.calls.filter((call) => call.fn === 'applyChanges')).toHaveLength(0);
  });
});

describe('the Notiz of a Termin (spec 0162, REQ-001, REQ-003)', () => {
  const NOTES = '**Vorsätze**\n- mehr Sport';
  const weekdayOf = (date: string) => new Date(`${date}T12:00:00Z`).getUTCDay();
  const termine = (seriesId: string, from: string, to: string) =>
    seriesPlanEntries(
      getData().activitySeries,
      getData().activitySeriesExceptions,
      from,
      to,
      getData().seriesNotes,
    ).filter((termin) => termin.series?.seriesId === seriesId);
  const yearly = (startsOn: string): SeriesDraft => ({
    activityId: 'act-bouldern',
    rule: { type: 'yearly' },
    startsOn,
    slotId: SLOT_DINNER,
    eaterIds: [],
    guests: 0,
  });

  it('AC-001: a Notiz at one Termin is only there, at the server and on the other device', async () => {
    await fx.startEnrico();
    const nadja = await fx.startNadja();
    const first = addDays(TODAY, 10);
    const id = createActivitySeries(yearly(first));
    await fx.settle();
    fx.clearCalls();
    await setOccurrenceNotes(id, first, NOTES);
    await fx.settle(nadja);
    expect(opsOf(0)).toEqual([
      {
        kind: 'insert',
        table: 'activity_series_notes',
        row: expect.objectContaining({ series_id: id, on_date: first, notes: NOTES }),
      },
    ]);
    const [one, two] = termine(id, first, addDays(first, 366));
    expect([one?.date, one?.notes]).toEqual([first, NOTES]);
    expect(two?.series?.on.slice(5)).toBe(first.slice(5));
    expect(two?.notes).toBeUndefined();
    expect(fx.nadjaData(nadja).seriesNotes).toEqual([
      expect.objectContaining({ seriesId: id, on: first, notes: NOTES }),
    ]);
    // The series itself never carries a Notiz any more (Entscheidung 4).
    expect(fx.server.row(H, 'activity_series', id)?.notes ?? null).toBeNull();
  });

  it('AC-002: a moved Termin keeps its Notiz', async () => {
    await fx.startEnrico();
    const first = addDays(TODAY, 3);
    const id = createActivitySeries({
      ...weekly(first),
      rule: { type: 'weekly', every: 1, weekdays: [weekdayOf(first) || 7] },
    });
    await setOccurrenceNotes(id, first, NOTES);
    moveOccurrence(id, first, { date: addDays(first, 1) });
    await fx.settle();
    const moved = termine(id, first, addDays(first, 2));
    expect(moved.map((termin) => [termin.date, termin.notes])).toEqual([
      [addDays(first, 1), NOTES],
    ]);
  });

  it('AC-003: an emptied Notiz deletes the row; nothing changed sends nothing', async () => {
    await fx.startEnrico();
    const first = addDays(TODAY, 10);
    const id = createActivitySeries(yearly(first));
    await setOccurrenceNotes(id, first, NOTES);
    await fx.settle();
    fx.clearCalls();
    await setOccurrenceNotes(id, first, ` ${NOTES} `);
    await fx.settle();
    expect(fx.calls).toEqual([]);
    await setOccurrenceNotes(id, first, '  \n ');
    await fx.settle();
    expect(opsOf(0)).toEqual([
      expect.objectContaining({ kind: 'delete', table: 'activity_series_notes' }),
    ]);
    expect(getData().seriesNotes).toEqual([]);
    expect(fx.server.rows(H, 'activity_series_notes')).toEqual([]);
  });

  it('AC-004: "Übernehmen" and "Einmalig" give the new entry the Notiz of the Termin, in one call', async () => {
    await fx.startEnrico();
    const id = createActivitySeries(weekly(addDays(TODAY, -21)));
    await fx.settle();
    const [first, second, third] = termine(id, addDays(TODAY, 1), addDays(TODAY, 22));
    if (!first?.series || !second?.series || !third?.series) throw new Error('fixture');
    await setOccurrenceNotes(id, first.series.on, NOTES);
    await setOccurrenceNotes(id, second.series.on, 'zweite');
    await setOccurrenceNotes(id, third.series.on, 'dritte');
    await fx.settle();
    fx.clearCalls();

    const adopted = adoptOccurrence(id, first.series.on);
    await fx.settle();
    expect(fx.calls.filter((call) => call.fn === 'applyChanges')).toHaveLength(1);
    expect(fx.server.row(H, 'meal_plan_entries', adopted)?.notes).toBe(NOTES);
    const single = singleFromSeries(id, second.series.on, {});
    await fx.settle();
    expect(fx.server.row(H, 'meal_plan_entries', single)?.notes).toBe('zweite');
    // The Notizen of both Termine are gone with them; the later Termin went with the series' end.
    expect(getData().seriesNotes).toEqual([]);
    expect(fx.server.rows(H, 'activity_series_notes')).toEqual([]);
  });

  it('AC-004: "Einmalig" with a Notiz typed in the form takes that one', async () => {
    await fx.startEnrico();
    const first = addDays(TODAY, 10);
    const id = createActivitySeries(yearly(first));
    await setOccurrenceNotes(id, first, NOTES);
    const single = singleFromSeries(id, first, { notes: 'neu' });
    await fx.settle();
    expect(fx.server.row(H, 'meal_plan_entries', single)?.notes).toBe('neu');
    expect(fx.server.rows(H, 'activity_series_notes')).toEqual([]);
  });

  it('AC-005: "Serie bearbeiten" (split) moves the Notizen from today on to the new series, in one call', async () => {
    await fx.startEnrico();
    const id = createActivitySeries(weekly(addDays(TODAY, -21)));
    const [past] = termine(id, addDays(TODAY, -21), addDays(TODAY, -1));
    const [future] = termine(id, addDays(TODAY, 1), addDays(TODAY, 7));
    if (!past?.series || !future?.series) throw new Error('fixture');
    await setOccurrenceNotes(id, past.series.on, 'war gut');
    await setOccurrenceNotes(id, future.series.on, NOTES);
    await fx.settle();
    fx.clearCalls();
    const plan = editActivitySeries(id, { startsAt: '19:00' }, TODAY);
    await fx.settle();
    expect(plan.kind).toBe('split');
    expect(fx.calls.filter((call) => call.fn === 'applyChanges')).toHaveLength(1);
    const next = getData().activitySeries.find((series) => series.startsAt === '19:00');
    expect(termine(next?.id ?? '', addDays(TODAY, 1), addDays(TODAY, 7))[0]?.notes).toBe(NOTES);
    expect(termine(id, past.series.on, past.series.on)[0]?.notes).toBe('war gut');
    expect(
      fx.server.rows(H, 'activity_series_notes').map((row) => [row.series_id, row.notes]),
    ).toEqual(
      expect.arrayContaining([
        [id, 'war gut'],
        [next?.id, NOTES],
      ]),
    );
  });

  it('AC-006: deleting the series takes its Notizen along, here and at the server', async () => {
    await fx.startEnrico();
    const nadja = await fx.startNadja();
    const first = addDays(TODAY, 10);
    const id = createActivitySeries(yearly(first));
    await setOccurrenceNotes(id, first, NOTES);
    await fx.settle(nadja);
    expect(fx.nadjaData(nadja).seriesNotes).toHaveLength(1);
    deleteActivitySeries(id, TODAY);
    await fx.settle(nadja);
    expect(getData().seriesNotes).toEqual([]);
    expect(fx.server.rows(H, 'activity_series_notes')).toEqual([]);
    expect(fx.nadjaData(nadja).seriesNotes).toEqual([]);
  });

  it('AC-012: a series deleted on another device: "Die Serie gibt es nicht mehr."', async () => {
    await fx.startEnrico();
    const first = addDays(TODAY, 10);
    const id = createActivitySeries(yearly(first));
    await fx.settle();
    // Deleted elsewhere, not pulled yet: the server refuses.
    fx.server.deleteRow(H, 'activity_series', id);
    await expect(setOccurrenceNotes(id, first, NOTES)).rejects.toThrow(
      'Die Serie gibt es nicht mehr.',
    );
    await fx.settle();
    // Known here already: refused before anything is sent.
    expect(getData().activitySeries.some((series) => series.id === id)).toBe(false);
    fx.clearCalls();
    expect(() => setOccurrenceNotes(id, first, NOTES)).toThrow('Die Serie gibt es nicht mehr.');
    expect(fx.calls).toEqual([]);
  });

  it('AC-014: a Notiz too long or with control characters is refused before anything is sent', async () => {
    await fx.startEnrico();
    const first = addDays(TODAY, 10);
    const id = createActivitySeries(yearly(first));
    await fx.settle();
    fx.clearCalls();
    expect(() => setOccurrenceNotes(id, first, 'a'.repeat(20001))).toThrow(
      'Höchstens 20.000 Zeichen',
    );
    expect(() => setOccurrenceNotes(id, first, 'a\u0007b')).toThrow('Ohne Steuerzeichen');
    await fx.settle();
    expect(fx.calls).toEqual([]);
    await setOccurrenceNotes(id, first, 'a'.repeat(20000));
    await fx.settle();
    expect(fx.server.rows(H, 'activity_series_notes')[0]?.notes).toHaveLength(20000);
  });

  it('REQ-001: "Wiederholen" puts the Notiz of the entry on the first Termin, not on the series', async () => {
    await fx.startEnrico();
    const day = addDays(TODAY, 1);
    const entryId = addPlanEntry({
      date: day,
      slotId: SLOT_DINNER,
      kind: 'activity',
      activityId: 'act-bouldern',
      notes: NOTES,
      eaterIds: [ENRICO],
    });
    await fx.settle();
    fx.clearCalls();
    const seriesId = repeatPlanEntry(entryId, {
      type: 'weekly',
      every: 1,
      weekdays: [weekdayOf(day) || 7],
    });
    await fx.settle();
    expect(fx.calls.filter((call) => call.fn === 'applyChanges')).toHaveLength(1);
    expect(fx.server.row(H, 'activity_series', seriesId)?.notes ?? null).toBeNull();
    expect(termine(seriesId, day, addDays(day, 7)).map((termin) => termin.notes)).toEqual([
      NOTES,
      undefined,
    ]);
  });

  it('REQ-001: a new series with a Notiz (Hinzufügen, KI-Agent) puts it on its first Termin', async () => {
    await fx.startEnrico();
    const start = addDays(TODAY, 1);
    const id = createActivitySeries({
      ...weekly(start),
      rule: { type: 'weekly', every: 1, weekdays: [weekdayOf(addDays(start, 2)) || 7] },
      notes: ' Kletterschuhe ',
    });
    await fx.settle();
    expect(termine(id, start, addDays(start, 9)).map((termin) => termin.notes)).toEqual([
      'Kletterschuhe',
      undefined,
    ]);
    expect(fx.server.rows(H, 'activity_series_notes')).toEqual([
      expect.objectContaining({ series_id: id, on_date: addDays(start, 2) }),
    ]);
    expect(() => createActivitySeries({ ...weekly(TODAY), notes: 'a'.repeat(20001) })).toThrow(
      'Höchstens 20.000 Zeichen',
    );
  });
});
