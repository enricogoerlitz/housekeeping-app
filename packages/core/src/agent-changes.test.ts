import { describe, expect, it } from 'vitest';

import {
  CHANGE_ENTITIES,
  CHANGE_FIELDS,
  CHANGE_LIMITS,
  changeProblems,
  checkChangeValue,
  parseChangeEntries,
} from './agent-changes';

const ID = '6f1c0f5e-0000-4000-8000-000000000001';
const change = (entity: string, fields: [string, string][], extra: object = {}) =>
  parseChangeEntries({
    mode: 'change',
    entity,
    entries: [
      { id: ID, name: 'Lasagne', fields: fields.map(([field, value]) => ({ field, value })) },
    ],
    ...extra,
  });

describe('spec 0069 REQ-006: what propose_changes takes', () => {
  it('AC-010: a value per field, as the app takes it', () => {
    const { entries, refused } = change('recipe', [
      ['servings', '4'],
      ['tags', ' schnell , Ofen,'],
      ['course', 'Main'],
      ['ingredient_amount', 'Spinat=450 g'],
      ['ingredient_group', 'Kartoffeln = Beilage/Kartoffelsalat'],
      ['my_stars', '4,5'],
      ['favorite', 'Ja'],
      ['notes', ''],
    ]);
    expect(refused).toEqual([]);
    expect(entries).toEqual([
      {
        kind: 'change_entry',
        entity: 'recipe',
        id: ID,
        name: 'Lasagne',
        fields: [
          { field: 'servings', value: '4' },
          { field: 'tags', value: 'schnell, Ofen' },
          { field: 'course', value: 'main' },
          { field: 'ingredient_amount', value: 'Spinat = 450 g' },
          { field: 'ingredient_group', value: 'Kartoffeln = Beilage/Kartoffelsalat' },
          { field: 'my_stars', value: '4.5' },
          { field: 'favorite', value: 'ja' },
          { field: 'notes', value: '' },
        ],
      },
    ]);
  });

  it('an unknown field drops out, a wrong or oversized value stays to fix; both are named', () => {
    const { entries, refused } = change('restaurant', [
      ['household_id', 'x'],
      ['constructor', 'x'],
      ['price_level', '9'],
      ['website', 'javascript:alert(1)'],
      ['notes', 'x'.repeat(CHANGE_LIMITS.value + 1)],
      ['name', ''],
      ['cuisine', 'Thai'],
    ]);
    // Spec 0103, AC-001: replaces "drops out alone" of spec 0069 for values of known fields.
    expect(entries[0]?.fields).toEqual([
      { field: 'price_level', value: '9', problem: 'Eine Zahl von 1 bis 4' },
      { field: 'website', value: 'javascript:alert(1)', problem: 'Ein Link mit https://' },
      {
        field: 'notes',
        value: 'x'.repeat(CHANGE_LIMITS.value),
        problem: 'Höchstens 2000 Zeichen',
      },
      { field: 'name', value: '', problem: 'Darf nicht leer sein' },
      { field: 'cuisine', value: 'Thai' },
    ]);
    expect(refused.map((entry) => `${entry.field} ${entry.reason}`)).toEqual([
      'household_id unknown_field',
      'constructor unknown_field',
      'price_level invalid_value',
      'website invalid_value',
      'notes invalid_value',
      'name invalid_value',
    ]);
  });

  it('a change needs the id that was read, creating takes none', () => {
    const entry = { id: null, name: 'Zoo', fields: [{ field: 'kind', value: 'Ausflug' }] };
    expect(parseChangeEntries({ mode: 'change', entity: 'activity', entries: [entry] })).toEqual({
      entries: [],
      refused: [{ name: 'Zoo', reason: 'id_missing' }],
    });
    const made = parseChangeEntries({
      mode: 'create',
      entity: 'activity',
      entries: [{ ...entry, id: ID }],
    });
    expect(made.entries).toEqual([
      { kind: 'create_entry', entity: 'activity', name: 'Zoo', fields: entry.fields },
    ]);
  });

  it('a recipe or a Termin is not created here; broken input gives nothing', () => {
    for (const entity of ['recipe', 'calendar', 'household', 'profiles'])
      expect(
        parseChangeEntries({ mode: 'create', entity, entries: [{ name: 'x', fields: [] }] })
          .entries,
      ).toEqual([]);
    for (const raw of [undefined, null, [], 'x', { mode: 'delete', entity: 'recipe' }])
      expect(parseChangeEntries(raw).entries).toEqual([]);
  });

  it(`at most ${CHANGE_LIMITS.entries} entries, more are counted as left out`, () => {
    const entries = Array.from({ length: CHANGE_LIMITS.entries + 2 }, (_, n) => ({
      id: ID,
      name: `Rezept ${n}`,
      fields: [{ field: 'servings', value: '2' }],
    }));
    const result = parseChangeEntries({ mode: 'change', entity: 'recipe', entries });
    expect(result.entries).toHaveLength(CHANGE_LIMITS.entries);
    expect(result.refused.map((entry) => entry.reason)).toEqual(['too_many', 'too_many']);
  });

  it('REQ-006: every kind has its fields, the new ones of 0077, 0079 and 0080 too', () => {
    for (const entity of CHANGE_ENTITIES)
      expect(Object.keys(CHANGE_FIELDS[entity]).length).toBeGreaterThan(3);
    expect(CHANGE_FIELDS.recipe).toHaveProperty('ingredient_group');
    expect(CHANGE_FIELDS.calendar).toHaveProperty('my_stars');
    expect(change('trip', [['kind', 'urlaub']]).entries[0]?.fields).toEqual([
      { field: 'kind', value: 'Urlaub' },
    ]);
    expect(change('chore', [['recurrence', 'alle 2 Wochen Sa']]).entries).toHaveLength(1);
    expect(change('chore', [['recurrence', 'ab und zu']]).entries[0]?.fields).toEqual([
      { field: 'recurrence', value: 'ab und zu', problem: 'Diesen Rhythmus verstehe ich nicht' },
    ]);
  });
});

describe('spec 0103: proposals with wrong values stay to fix', () => {
  it('AC-001: a trip from a ticket with a German date keeps the value and says what is wrong', () => {
    const { entries, refused } = parseChangeEntries({
      mode: 'create',
      entity: 'trip',
      entries: [
        {
          id: null,
          name: 'München',
          fields: [
            { field: 'kind', value: 'Bahnreise' },
            { field: 'from_on', value: '20. Dezember' },
            { field: 'to_on', value: '2026-12-23' },
            { field: 'people', value: 'Enrico, Nadja' },
          ],
        },
      ],
    });
    expect(entries[0]?.fields).toEqual([
      { field: 'kind', value: 'Bahnreise', problem: 'Eins von: Reise, Urlaub' },
      { field: 'from_on', value: '20. Dezember', problem: 'Ein Tag wie 24.12.2026' },
      { field: 'to_on', value: '2026-12-23' },
      { field: 'people', value: 'Enrico, Nadja' },
    ]);
    expect(refused).toEqual([
      { name: 'München', field: 'kind', reason: 'invalid_value' },
      { name: 'München', field: 'from_on', reason: 'invalid_value' },
    ]);
  });

  it('AC-001: a change whose only value is wrong still makes a line to fix', () => {
    const { entries, refused } = change('recipe', [['servings', 'drei']]);
    expect(entries).toEqual([
      {
        kind: 'change_entry',
        entity: 'recipe',
        id: ID,
        name: 'Lasagne',
        fields: [{ field: 'servings', value: 'drei', problem: 'Eine Zahl von 1 bis 100' }],
      },
    ]);
    expect(refused).toEqual([{ name: 'Lasagne', field: 'servings', reason: 'invalid_value' }]);
  });

  it('AC-016: a Termin or a recipe to create is refused with the reason', () => {
    expect(
      parseChangeEntries({
        mode: 'create',
        entity: 'calendar',
        entries: [{ id: null, name: 'Pho Saigon', fields: [] }],
      }),
    ).toEqual({ entries: [], refused: [], invalid: 'not_creatable' });
    expect(parseChangeEntries({ mode: 'create', entity: 'household' }).invalid).toBe(
      'unknown_entity',
    );
  });

  it('AC-004: the check of one value, as the card uses it after an edit', () => {
    expect(checkChangeValue('trip', 'from_on', ' 2026-12-20 ')).toEqual({ value: '2026-12-20' });
    expect(checkChangeValue('trip', 'from_on', '20.12.')).toEqual({
      problem: 'Ein Tag wie 24.12.2026',
    });
    expect(checkChangeValue('trip', 'from_on', '31.02.2026')).toEqual({
      problem: 'Ein Tag wie 24.12.2026',
    });
    expect(checkChangeValue('trip', 'people', '')).toEqual({ problem: 'Darf nicht leer sein' });
    expect(checkChangeValue('recipe', 'ingredient_amount', 'Spinat')).toEqual({
      problem: 'Zutat und Wert: „Spinat = 450 g“',
    });
    expect(checkChangeValue('recipe', 'household_id', 'x')).toEqual({
      problem: 'Dieses Feld gibt es nicht',
    });
  });
});

describe('spec 0103 follow-up: German days in "Angaben korrigieren"', () => {
  it('AC-002: "20.12.2026", "20.12.26" and "1.6.2027" are days, kept as JJJJ-MM-TT', () => {
    expect(checkChangeValue('trip', 'from_on', '20.12.2026')).toEqual({ value: '2026-12-20' });
    expect(checkChangeValue('trip', 'to_on', ' 20.12.26 ')).toEqual({ value: '2026-12-20' });
    expect(checkChangeValue('chore', 'next_due_on', '1.6.2027')).toEqual({ value: '2027-06-01' });
  });

  it('AC-002: "20.12." is the next such day from today, else not a day', () => {
    expect(checkChangeValue('trip', 'from_on', '20.12.', '2026-12-07')).toEqual({
      value: '2026-12-20',
    });
    expect(checkChangeValue('trip', 'from_on', '05.01.', '2026-12-07')).toEqual({
      value: '2027-01-05',
    });
    expect(checkChangeValue('trip', 'from_on', '07.12.', '2026-12-07')).toEqual({
      value: '2026-12-07',
    });
    expect(checkChangeValue('trip', 'from_on', '30.02.', '2026-12-07')).toEqual({
      problem: 'Ein Tag wie 24.12.2026',
    });
  });

  it('a German day from the agent goes into the card as JJJJ-MM-TT', () => {
    expect(change('trip', [['from_on', '20.12.2026']]).entries[0]?.fields).toEqual([
      { field: 'from_on', value: '2026-12-20' },
    ]);
  });
});

describe('spec 0113: what the model hears about refused values', () => {
  it('AC-002: a too long Zusatz names field, length, limit and where the rest goes', () => {
    const raw = {
      mode: 'change',
      entity: 'calendar',
      entries: [
        {
          id: '0b0c2b6c-4a43-4f6e-9a8e-7d3f2a1b9c01',
          name: 'DB Fahrt',
          fields: [
            { field: 'note', value: 'Wagen 12, Platz 15. '.repeat(10).trim() },
            { field: 'starts_at', value: '13:37' },
          ],
        },
      ],
    };
    const { entries, refused } = parseChangeEntries(raw);
    expect(changeProblems('calendar', entries, refused)).toEqual([
      {
        name: 'DB Fahrt',
        field: 'note',
        value: '199 Zeichen',
        problem: 'zu lang: 199 Zeichen, höchstens 120',
        fix: 'kürzer, höchstens 120 Zeichen; Längeres gehört in notes',
      },
    ]);
  });

  it('AC-002: unknown fields, a missing id and a wrong value each say how it fits', () => {
    const { entries, refused } = parseChangeEntries({
      mode: 'change',
      entity: 'recipe',
      entries: [
        { id: null, name: 'Lasagne', fields: [{ field: 'servings', value: '3' }] },
        {
          id: '0b0c2b6c-4a43-4f6e-9a8e-7d3f2a1b9c02',
          name: 'Pancakes',
          fields: [
            { field: 'Spinat', value: '450 g' },
            { field: 'servings', value: 'drei' },
          ],
        },
      ],
    });
    const problems = changeProblems('recipe', entries, refused);
    expect(problems.map(({ name, field, problem }) => `${name} ${field} ${problem}`)).toEqual([
      'Lasagne id fehlt',
      'Pancakes Spinat gibt es bei recipe nicht',
      'Pancakes servings Eine Zahl von 1 bis 100',
    ]);
    expect(problems[1]?.fix).toContain('ingredient_amount');
    expect(problems[2]).toMatchObject({ value: 'drei', fix: expect.stringContaining('1 bis 100') });
    expect(problems.every((problem) => problem.fix.length > 0)).toBe(true);
  });
});
