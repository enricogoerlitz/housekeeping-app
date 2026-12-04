import { describe, expect, it } from 'vitest';

import { CHANGE_ENTITIES, CHANGE_FIELDS, CHANGE_LIMITS, parseChangeEntries } from './agent-changes';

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

  it('an unknown field, a wrong or oversized value drops out alone and is named', () => {
    const { entries, refused } = change('restaurant', [
      ['household_id', 'x'],
      ['constructor', 'x'],
      ['price_level', '9'],
      ['website', 'javascript:alert(1)'],
      ['notes', 'x'.repeat(CHANGE_LIMITS.value + 1)],
      ['name', ''],
      ['cuisine', 'Thai'],
    ]);
    expect(entries[0]?.fields).toEqual([{ field: 'cuisine', value: 'Thai' }]);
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
    expect(change('chore', [['recurrence', 'ab und zu']]).entries).toHaveLength(0);
  });
});
