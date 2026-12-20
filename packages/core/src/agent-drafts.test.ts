import { describe, expect, it } from 'vitest';

import {
  AgentDraftSchema,
  checkCalendarDraft,
  DRAFT_LIMITS,
  draftsFeedback,
  draftsParameters,
  draftTargetKinds,
  heldDrafts,
  legacyDraftActions,
  linkedDrafts,
  linkedIds,
  parseDrafts,
  resolveDrafts,
  type DraftHousehold,
} from './agent-drafts';

const household: DraftHousehold = {
  rows: {
    recipe: [
      { id: '11111111-1111-4111-8111-111111111111', name: 'Mango-Curry' },
      { id: '22222222-2222-4222-8222-222222222222', name: 'Grünes Thai-Curry' },
      { id: '33333333-3333-4333-8333-333333333333', name: 'Kichererbsen-Curry' },
      { id: '44444444-4444-4444-8444-444444444444', name: 'Lasagne' },
    ],
    restaurant: [],
    activity: [
      { id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', name: 'DB Fahrt' },
      { id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', name: 'Bouldern' },
    ],
  },
  members: [
    { id: 'm1', name: 'Enrico' },
    { id: 'm2', name: 'Nadja' },
  ],
  slots: [
    { id: 's1', name: 'Vormittag', sort: 0 },
    { id: 's2', name: 'Mittag', sort: 1 },
    { id: 's3', name: 'Abend', sort: 2 },
  ],
};

const entry = (fields: Record<string, unknown>) => ({
  form: 'calendar_entry',
  ref: null,
  activity: null,
  restaurant: null,
  calendar_entry: {
    target: { kind: 'activity', name: 'DB Fahrt', id: null, ref: null },
    date: '2026-12-11',
    slot: null,
    starts_at: null,
    ends_at: null,
    note: null,
    notes: null,
    people: [],
    guests: null,
    cook: null,
    repeat: null,
    ...fields,
  },
});

const args = (...drafts: unknown[]) => JSON.stringify({ title: 'Bahnfahrten', drafts });

describe('the calendar entry draft (spec 0123, REQ-001)', () => {
  it('AC-001: a Zusatz of 330 characters is a problem; the rest of the draft stays', () => {
    const checked = checkCalendarDraft(
      entry({ note: 'x'.repeat(330), notes: 'Wagen 12' }).calendar_entry,
    );
    expect(checked.problems).toEqual([
      {
        field: 'note',
        value: '330 Zeichen',
        problem: 'zu lang: 330 Zeichen, höchstens 120',
        fix: 'Kurzes in note, Einzelheiten in notes (höchstens 20000 Zeichen)',
      },
    ]);
    expect(checked.entry.note).toBeUndefined();
    expect(checked.entry.notes).toBe('Wagen 12');
    expect(checked.entry.date).toBe('2026-12-11');
  });

  it('AC-001: a Notiz keeps its lines; one beyond 20 000 characters is a problem (spec 0162)', () => {
    expect(
      checkCalendarDraft(entry({ notes: 'Hin: Wagen 12\nRück: Wagen 5' }).calendar_entry).entry
        .notes,
    ).toBe('Hin: Wagen 12\nRück: Wagen 5');
    const long = checkCalendarDraft(entry({ notes: 'y'.repeat(20001) }).calendar_entry);
    expect(long.problems[0]).toMatchObject({
      field: 'notes',
      problem: 'zu lang: 20001 Zeichen, höchstens 20000',
    });
  });

  it('AC-002: times snap to five minutes (from down, until up) and say so', () => {
    const checked = checkCalendarDraft(
      entry({ starts_at: '07:12', ends_at: '11:41' }).calendar_entry,
    );
    expect(checked.entry.starts_at).toBe('07:10');
    expect(checked.entry.ends_at).toBe('11:45');
    expect(checked.problems).toEqual([]);
    expect(checked.assumed).toEqual([
      'starts_at: 07:12 → 07:10 (die App speichert 5-Minuten-Schritte)',
      'ends_at: 11:41 → 11:45 (die App speichert 5-Minuten-Schritte)',
    ]);
    expect(checkCalendarDraft(entry({ ends_at: '23:58' }).calendar_entry).entry.ends_at).toBe(
      '23:55',
    );
  });

  it('AC-002: "bis" and a time only for a restaurant or an activity', () => {
    const checked = checkCalendarDraft(
      entry({
        target: { kind: 'recipe', name: 'Lasagne', id: null, ref: null },
        starts_at: '18:00',
        ends_at: '20:00',
      }).calendar_entry,
    );
    expect(checked.problems.map((problem) => [problem.field, problem.problem])).toEqual([
      ['starts_at', 'nur bei Restaurant und Aktivität'],
      ['ends_at', 'nur bei Restaurant und Aktivität'],
    ]);
    expect(checked.entry.starts_at).toBeUndefined();
  });

  it('AC-003: a rhythm needs a day and a recipe, restaurant or activity', () => {
    const weekly = { kind: 'weekly', every: null, weekdays: [2], until: null };
    const noDay = checkCalendarDraft(entry({ date: null, repeat: weekly }).calendar_entry);
    expect(noDay.problems).toMatchObject([{ field: 'repeat', problem: 'braucht einen Tag' }]);
    expect(noDay.entry.repeat).toBeUndefined();
    const text = checkCalendarDraft(
      entry({ target: { kind: 'text', name: 'Kino', id: null, ref: null }, repeat: weekly })
        .calendar_entry,
    );
    expect(text.problems).toMatchObject([
      { field: 'repeat', problem: 'nur bei Rezept, Restaurant und Aktivität' },
    ]);
    const ok = checkCalendarDraft(entry({ repeat: weekly }).calendar_entry);
    expect(ok.entry.repeat).toEqual({ kind: 'weekly', weekdays: [2] });
    const early = checkCalendarDraft(
      entry({ repeat: { ...weekly, until: '2026-12-01' } }).calendar_entry,
    );
    expect(early.problems).toMatchObject([
      { field: 'repeat', problem: 'endet vor dem ersten Tag' },
    ]);
  });

  it('invalid formats name the field and the format', () => {
    const checked = checkCalendarDraft(
      entry({ date: 'Montag', starts_at: 'abends', guests: 500, cook: 'Nadja' }).calendar_entry,
    );
    expect(checked.problems.map((problem) => [problem.field, problem.problem])).toEqual([
      ['date', 'kein Tag wie 2026-12-14'],
      ['starts_at', 'keine Uhrzeit wie 18:30'],
      ['guests', 'eine Zahl von 0 bis 100'],
      ['cook', 'nur bei Rezepten'],
    ]);
  });

  it('the limits are those of the database (the drift test in foundry checks the migrations)', () => {
    expect(DRAFT_LIMITS).toMatchObject({
      note: 120,
      notes: 20000,
      text: 500,
      guests: 100,
      activityName: 120,
      activityAddress: 300,
      restaurantName: 200,
      restaurantAddress: 500,
      cuisine: 80,
    });
  });

  it('AC-004: the tool parameters are strict: every key required, nullable when optional', () => {
    const parameters = draftsParameters() as {
      required: string[];
      properties: {
        drafts: { items: { required: string[]; properties: Record<string, unknown> } };
      };
    };
    expect(parameters.required).toEqual(['title', 'drafts']);
    const item = parameters.properties.drafts.items;
    expect(item.required).toEqual([
      'ref',
      'form',
      'calendar_entry',
      'activity',
      'restaurant',
      // Spec 0127.
      'trip',
      'chore',
      'recurring',
      'article',
    ]);
    const calendar = JSON.stringify(item.properties.calendar_entry);
    for (const field of ['target', 'date', 'slot', 'starts_at', 'ends_at', 'note', 'notes'])
      expect(calendar).toContain(`"${field}"`);
    expect(calendar).toContain('höchstens 120 Zeichen');
    expect(JSON.stringify(parameters)).not.toMatch(/maxLength|minimum|maximum|pattern|format/);
  });
});

describe('propose_drafts (spec 0123, REQ-002)', () => {
  const activity = {
    form: 'activity',
    ref: 'a1',
    calendar_entry: null,
    restaurant: null,
    activity: { name: 'DB Fahrt', address: 'Berlin Hbf', description: null },
  };
  const onRef = (date: string) =>
    entry({ date, target: { kind: 'activity', name: null, id: null, ref: 'a1' } });

  it('AC-005: an activity draft and two entries pointing at it', () => {
    const parsed = parseDrafts(args(activity, onRef('2026-12-14'), onRef('2026-12-20')));
    expect(parsed.problems).toEqual([]);
    expect(parsed.drafts.map((draft) => [draft.form, draft.line])).toEqual([
      ['activity', 1],
      ['calendar_entry', 2],
      ['calendar_entry', 3],
    ]);
    const without = { ...household, rows: { ...household.rows, activity: [] } };
    const resolved = resolveDrafts(parsed.drafts, without);
    expect(resolved.map((draft) => draft.target)).toEqual([
      {
        status: 'new',
        kind: 'activity',
        name: 'DB Fahrt',
        ref: 'a1',
        create: { name: 'DB Fahrt', address: 'Berlin Hbf' },
        similar: [],
      },
      {
        status: 'new',
        kind: 'activity',
        name: 'DB Fahrt',
        ref: 'a1',
        create: { name: 'DB Fahrt', address: 'Berlin Hbf' },
        similar: [],
      },
    ]);
    expect(resolved.every((draft) => draft.ready)).toBe(true);
    const feedback = draftsFeedback(parsed.drafts, resolved);
    expect(feedback[0]).toEqual({
      draft: 1,
      form: 'activity',
      ref: 'a1',
      name: 'DB Fahrt',
      status: 'new',
      note: 'wird beim Übernehmen neu angelegt',
    });
    expect(feedback[1]).toMatchObject({ draft: 2, status: 'new', ref: 'a1', date: '2026-12-14' });
    for (const draft of parsed.drafts) expect(AgentDraftSchema.safeParse(draft).success).toBe(true);
  });

  // Spec 0127, AC-007: an activity nobody plans now stands on its own (third case of AC-006 replaced).
  it('AC-006: a ref into nothing, a draft without its form', () => {
    const parsed = parseDrafts(
      args(
        { ...activity, ref: 'a2' },
        {
          form: 'calendar_entry',
          ref: null,
          calendar_entry: null,
          activity: null,
          restaurant: null,
        },
        onRef('2026-12-14'),
      ),
    );
    expect(parsed.problems).toEqual([
      {
        draft: 2,
        field: 'calendar_entry',
        problem: 'fehlt',
        fix: 'Füll das Objekt calendar_entry (passend zu form), die anderen null.',
      },
    ]);
    const [place, only] = parsed.drafts;
    expect(place).toMatchObject({ form: 'activity', ref: 'a2' });
    expect(only?.form === 'calendar_entry' && only.problems).toEqual([
      {
        field: 'target.ref',
        value: 'a1',
        problem: 'kein Entwurf mit diesem ref',
        fix: 'ref eines activity- oder restaurant-Entwurfs dieses Aufrufs, sonst target.name',
      },
    ]);
    expect(resolveDrafts(parsed.drafts, household)[0]?.open).toEqual(['target']);
  });

  it('AC-006: nothing usable is no card, with the reason', () => {
    expect(parseDrafts('{"drafts": "x"}')).toEqual({ drafts: [], problems: [] });
    expect(parseDrafts('kaputt').drafts).toEqual([]);
    const many = parseDrafts(
      args(...Array.from({ length: DRAFT_LIMITS.drafts + 1 }, () => onRef('2026-12-14'))),
    );
    expect(many.problems.at(-1)).toMatchObject({
      field: 'drafts',
      problem: 'mehr als 20 Entwürfe',
    });
  });

  it('AC-008: the exact name in another spelling is linked', () => {
    const parsed = parseDrafts(
      args(entry({ target: { kind: 'activity', name: 'db fahrt', id: null, ref: null } })),
    );
    const [resolved] = resolveDrafts(parsed.drafts, household);
    expect(resolved?.target).toEqual({
      status: 'linked',
      kind: 'activity',
      id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
      name: 'DB Fahrt',
    });
    expect(heldDrafts(resolveDrafts(parsed.drafts, household), new Set())).toEqual([]);
  });

  it('AC-009: three curries hold the card once; sent again unchanged it stands', () => {
    const parsed = parseDrafts(
      args(entry({ target: { kind: 'recipe', name: 'Curry', id: null, ref: null } })),
    );
    const resolved = resolveDrafts(parsed.drafts, household);
    expect(resolved[0]?.target).toEqual({
      status: 'ambiguous',
      kind: 'recipe',
      name: 'Curry',
      candidates: ['Mango-Curry', 'Grünes Thai-Curry', 'Kichererbsen-Curry'],
    });
    expect(resolved[0]?.ready).toBe(false);
    const held = heldDrafts(resolved, new Set());
    expect(held).toEqual(['recipe:curry']);
    expect(heldDrafts(resolved, new Set(held))).toEqual([]);
  });

  it('AC-010: a new name near an existing one holds once; an existing one is linked', () => {
    const near = parseDrafts(
      args(entry({ target: { kind: 'activity', name: 'DB Hinfahrt', id: null, ref: null } })),
    );
    const resolved = resolveDrafts(near.drafts, household);
    expect(resolved[0]?.target).toMatchObject({ status: 'new', similar: ['DB Fahrt'] });
    expect(heldDrafts(resolved, new Set())).toEqual(['activity:db hinfahrt']);
    const twice = parseDrafts(args(activity, onRef('2026-12-14')));
    const [linked] = resolveDrafts(twice.drafts, household);
    expect(linked?.target).toMatchObject({ status: 'linked', name: 'DB Fahrt' });
    expect(linked?.assumed).toContain(
      'target: „DB Fahrt“ gibt es schon – verknüpft statt neu angelegt',
    );
    expect(draftsFeedback(twice.drafts, resolveDrafts(twice.drafts, household))[0]).toMatchObject({
      status: 'linked',
      note: 'gibt es schon, wird nicht neu angelegt',
    });
  });

  it('AC-025: a free text named exactly like an activity holds once and names it', () => {
    const parsed = parseDrafts(
      args(entry({ target: { kind: 'text', name: 'db fahrt', id: null, ref: null } })),
    );
    expect(draftTargetKinds(parsed.drafts)).toEqual(['recipe', 'restaurant', 'activity']);
    const resolved = resolveDrafts(parsed.drafts, household);
    expect(resolved[0]?.target).toEqual({
      status: 'text',
      text: 'db fahrt',
      existing: { kind: 'activity', name: 'DB Fahrt' },
    });
    const held = heldDrafts(resolved, new Set());
    expect(held).toEqual(['text:db fahrt']);
    expect(heldDrafts(resolved, new Set(held))).toEqual([]);
    expect(draftsFeedback(parsed.drafts, resolved)[0]).toMatchObject({
      status: 'text',
      exists: { kind: 'activity', name: 'DB Fahrt' },
    });
    const other = parseDrafts(
      args(entry({ target: { kind: 'text', name: 'Kino', id: null, ref: null } })),
    );
    const plain = resolveDrafts(other.drafts, household);
    expect(plain[0]?.target).toEqual({ status: 'text', text: 'Kino' });
    expect(heldDrafts(plain, new Set())).toEqual([]);
  });

  it('AC-010: a new place near several existing ones stays new with them as similar names', () => {
    const near = {
      ...household,
      rows: {
        ...household.rows,
        activity: [
          { id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', name: 'DB Fahrt' },
          { id: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc', name: 'DB Fahrt Rückweg' },
        ],
      },
    };
    const parsed = parseDrafts(
      args(
        { ...activity, activity: { name: 'DB Hinfahrt', address: null, description: null } },
        onRef('2026-12-14'),
      ),
    );
    expect(resolveDrafts(parsed.drafts, near)[0]?.target).toMatchObject({
      status: 'new',
      similar: ['DB Fahrt', 'DB Fahrt Rückweg'],
    });
  });

  it('AC-011: people, cook and Tageszeit resolved; unknown ones are problems with the names', () => {
    const parsed = parseDrafts(
      args(
        entry({
          target: { kind: 'recipe', name: 'Lasagne', id: null, ref: null },
          people: ['nadja', 'Paula'],
          slot: 'Brunch',
          cook: 'Enrico',
        }),
      ),
    );
    const [resolved] = resolveDrafts(parsed.drafts, household);
    expect(resolved?.people).toEqual([{ id: 'm2', name: 'Nadja' }]);
    expect(resolved?.cook).toEqual({ id: 'm1', name: 'Enrico' });
    expect(resolved?.problems).toEqual([
      {
        field: 'people',
        value: 'Paula',
        problem: 'kein Mitglied heißt so',
        fix: 'Namen genau wie in household_values: Enrico, Nadja',
      },
      {
        field: 'slot',
        value: 'Brunch',
        problem: 'diese Tageszeit gibt es nicht',
        fix: 'eine von: Vormittag, Mittag, Abend; oder null (nach Uhrzeit)',
      },
    ]);
    // Without a Tageszeit the time decides, as in the app; without one the evening.
    expect(resolved?.slot).toEqual({ id: 's3', name: 'Abend' });
    const timed = resolveDrafts(parseDrafts(args(entry({ starts_at: '07:10' }))).drafts, household);
    expect(timed[0]?.slot).toEqual({ id: 's1', name: 'Vormittag' });
  });

  it('AC-012: an id of another household is no hint; a foreign name is new', () => {
    const parsed = parseDrafts(
      args(
        entry({
          target: {
            kind: 'activity',
            name: 'Segeln',
            id: 'ffffffff-ffff-4fff-8fff-ffffffffffff',
            ref: null,
          },
        }),
      ),
    );
    const resolved = resolveDrafts(parsed.drafts, household);
    expect(resolved[0]?.target).toMatchObject({ status: 'new', name: 'Segeln', similar: [] });
    expect(JSON.stringify(draftsFeedback(parsed.drafts, resolved))).not.toContain('ffffffff');
    // The card keeps an id only where the check linked it in the household.
    const card = linkedDrafts(parsed.drafts, linkedIds(resolved));
    expect(JSON.stringify(card)).not.toContain('ffffffff');
    const db = parseDrafts(
      args(entry({ target: { kind: 'activity', name: 'db fahrt', id: null, ref: null } })),
    ).drafts;
    const linked = linkedDrafts(db, linkedIds(resolveDrafts(db, household)));
    expect(linked[0]?.form === 'calendar_entry' && linked[0].entry.target).toEqual({
      kind: 'activity',
      name: 'db fahrt',
      id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
    });
  });

  it('a recipe that is not there is a problem, never created', () => {
    const parsed = parseDrafts(
      args(entry({ target: { kind: 'recipe', name: 'Pizza', id: null, ref: null } })),
    );
    const resolved = resolveDrafts(parsed.drafts, household);
    expect(resolved[0]?.target).toEqual({ status: 'open', kind: 'recipe', name: 'Pizza' });
    expect(resolved[0]?.problems[0]).toMatchObject({
      field: 'target',
      problem: 'kein Rezept heißt genau so',
    });
    expect(heldDrafts(resolved, new Set())).toEqual(['recipe:pizza']);
  });

  it('free text is planned as it is', () => {
    const parsed = parseDrafts(
      args(entry({ target: { kind: 'text', name: 'Kino', id: null, ref: null }, starts_at: null })),
    );
    expect(resolveDrafts(parsed.drafts, household)[0]).toMatchObject({
      target: { status: 'text', text: 'Kino' },
      ready: true,
    });
  });

  it('the kinds a call needs, each once', () => {
    const parsed = parseDrafts(
      args(
        entry({ target: { kind: 'recipe', name: 'Lasagne', id: null, ref: null } }),
        entry({}),
        entry({}),
      ),
    );
    expect(draftTargetKinds(parsed.drafts)).toEqual(['recipe', 'activity']);
  });
});

describe('older apps (spec 0123, REQ-006)', () => {
  it('AC-022: drafts become plan lines of the collect card', () => {
    const parsed = parseDrafts(
      args(
        {
          form: 'activity',
          ref: 'a1',
          calendar_entry: null,
          restaurant: null,
          activity: { name: 'DB Fahrt', address: 'Berlin Hbf', description: null },
        },
        entry({
          target: { kind: 'activity', name: null, id: null, ref: 'a1' },
          starts_at: '13:35',
          note: 'Wagen 12',
        }),
        entry({ target: { kind: 'text', name: 'Kino', id: null, ref: null }, date: null }),
      ),
    );
    expect(legacyDraftActions(parsed.drafts)).toEqual([
      {
        kind: 'plan',
        target: 'activity',
        name: 'DB Fahrt',
        address: 'Berlin Hbf',
        date: '2026-12-11',
        time: '13:35',
        note: 'Wagen 12',
      },
      { kind: 'plan', target: 'text', name: 'Kino' },
    ]);
  });
});
