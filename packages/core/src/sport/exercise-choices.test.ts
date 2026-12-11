import { describe, expect, it } from 'vitest';

import type { BodyPart, Exercise } from '../sport-catalog';
import {
  exerciseChoiceKey,
  exercisePickerAddLabel,
  exercisePickerChoices,
  exercisePickerView,
} from './exercise-choices';
import type { ExerciseChoice } from './training';

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

const exercise = (
  n: number,
  name: string,
  bodyParts: BodyPart[] = [],
  aliases: string[] = [],
): Exercise => ({ id: uuid(n), name, aliases, bodyParts, logType: 'weight_reps' });

const BENCH = exercise(1, 'Bankdrücken', ['chest', 'arms'], ['BD']);
const PULL_UP = exercise(2, 'Klimmzüge', ['back']);
const SQUAT = exercise(3, 'Kniebeuge', ['legs']);
const ABS = exercise(4, 'Ab-Roller', ['core']);
const ROW = exercise(5, 'Rudern', ['back']);
const RUSSIAN = exercise(6, 'Russian Twist', ['core']);
const SHOULDER = exercise(7, 'Überkopfdrücken', ['shoulders']);
const PLAIN = exercise(8, 'Zirkel');
const CATALOG = [BENCH, PULL_UP, SQUAT, ABS, ROW, RUSSIAN, SHOULDER, PLAIN];

const fromCatalog = (item: Exercise): ExerciseChoice => ({
  exerciseId: item.id,
  name: item.name,
  logType: item.logType,
});
const LANDMINE: ExerciseChoice = { exerciseId: null, name: 'Landmine Press', logType: 'reps' };

const names = (view: ReturnType<typeof exercisePickerView>, key: string) =>
  view.sections.find((section) => section.key === key)?.rows.map((row) => row.choice.name);

describe('exercisePickerView', () => {
  it('AC-024: without typing „Zuletzt“ first, then every catalogue exercise A–Z (German order)', () => {
    const catalog = Array.from({ length: 20 }, (_, n) => exercise(100 + n, `Übung ${20 - n}`));
    const view = exercisePickerView({
      exercises: [...catalog, ...CATALOG],
      recent: [fromCatalog(SQUAT), LANDMINE],
      query: '',
    });
    expect(view.sections.map((section) => section.key)).toEqual(['recent', 'all']);
    expect(view.sections[0]?.label).toBe('Zuletzt');
    expect(names(view, 'recent')).toEqual(['Kniebeuge', 'Landmine Press']);
    const all = names(view, 'all') ?? [];
    expect(all).toHaveLength(28);
    // „Ü“ sorts with „U“, not after „Z“; digits character by character, as in the catalogue list.
    expect(all.slice(0, 6)).toEqual([
      'Ab-Roller',
      'Bankdrücken',
      'Klimmzüge',
      'Kniebeuge',
      'Rudern',
      'Russian Twist',
    ]);
    expect(all.at(-2)).toBe('Übung 9');
    expect(all.at(-1)).toBe('Zirkel');
    expect(all.indexOf('Überkopfdrücken')).toBeLessThan(all.indexOf('Übung 1'));
    expect(view.create).toBeUndefined();
  });

  it('AC-024: each row has its body parts as detail; without any its Erfassungsart', () => {
    const view = exercisePickerView({ exercises: CATALOG, recent: [LANDMINE], query: '' });
    const rows = view.sections.flatMap((section) => section.rows);
    expect(rows.find((row) => row.choice.name === 'Bankdrücken')?.detail).toBe('Brust, Arme');
    expect(rows.find((row) => row.choice.name === 'Zirkel')?.detail).toBe('Gewicht × Wdh.');
    expect(rows.find((row) => row.choice.name === 'Landmine Press')?.detail).toBe('Wiederholungen');
  });

  it('AC-024: a recent catalogue exercise shares the key of its A–Z row, so one tick shows in both', () => {
    const view = exercisePickerView({
      exercises: CATALOG,
      recent: [{ exerciseId: BENCH.id, name: 'Bankdrücken alt', logType: 'weight_reps' }],
      query: '',
    });
    const recentRow = view.sections[0]?.rows[0];
    expect(recentRow?.key).toBe(BENCH.id);
    // The catalogue's current name wins.
    expect(recentRow?.choice.name).toBe('Bankdrücken');
  });

  it('AC-024: no recent exercises → only A–Z; an empty catalogue → no section', () => {
    expect(
      exercisePickerView({ exercises: CATALOG, recent: [], query: '' }).sections.map((s) => s.key),
    ).toEqual(['all']);
    expect(exercisePickerView({ exercises: [], recent: [], query: '' }).sections).toEqual([]);
  });

  it('AC-024: the chips are the body parts of the catalogue, in their order', () => {
    expect(exercisePickerView({ exercises: CATALOG, recent: [], query: '' }).bodyParts).toEqual([
      'chest',
      'back',
      'shoulders',
      'arms',
      'core',
      'legs',
    ]);
  });

  it('AC-024: a chip filters A–Z and the known recent ones; an exercise outside the catalogue stays', () => {
    const view = exercisePickerView({
      exercises: CATALOG,
      recent: [fromCatalog(SQUAT), fromCatalog(ROW), LANDMINE],
      query: '',
      bodyPart: 'back',
    });
    expect(names(view, 'recent')).toEqual(['Rudern', 'Landmine Press']);
    expect(names(view, 'all')).toEqual(['Klimmzüge', 'Rudern']);
  });

  it('typing hides „Zuletzt“ and shows the hits, also by another name', () => {
    const view = exercisePickerView({
      exercises: CATALOG,
      recent: [fromCatalog(SQUAT)],
      query: 'bd',
    });
    expect(view.sections.map((section) => section.key)).toEqual(['hits']);
    expect(view.sections[0]?.rows[0]?.choice.name).toBe('Bankdrücken');
    expect(view.sections[0]?.rows[0]?.detail).toBe('auch: BD');
  });

  it('typing with a chip keeps only the hits of that body part', () => {
    const view = exercisePickerView({
      exercises: CATALOG,
      recent: [],
      query: 'r',
      bodyPart: 'core',
    });
    expect(names(view, 'hits')).toContain('Russian Twist');
    expect(names(view, 'hits')).not.toContain('Rudern');
  });

  it('AC-026: a search without an exact hit offers „„xyz“ anlegen“, an exact name does not', () => {
    const none = exercisePickerView({ exercises: CATALOG, recent: [], query: '  xyz ' });
    expect(none.create).toBe('xyz');
    expect(none.sections).toEqual([]);
    expect(
      exercisePickerView({ exercises: CATALOG, recent: [], query: 'kniebeuge' }).create,
    ).toBeUndefined();
  });

  it('AC-026: the name to create is cut to 60 characters', () => {
    const view = exercisePickerView({ exercises: CATALOG, recent: [], query: 'x'.repeat(80) });
    expect(view.create).toHaveLength(60);
  });

  it('AC-026: one created offline is ticked from „Zuletzt“, found by the search and not offered again', () => {
    const xyz: ExerciseChoice = { exerciseId: null, name: 'xyz', logType: 'time' };
    const shown = exercisePickerView({ exercises: CATALOG, recent: [], added: [xyz], query: '' });
    expect(names(shown, 'recent')).toEqual(['xyz']);
    expect(shown.sections[0]?.rows[0]?.key).toBe(exerciseChoiceKey(xyz));
    const searched = exercisePickerView({
      exercises: CATALOG,
      recent: [],
      added: [xyz],
      query: 'xyz',
    });
    expect(searched.create).toBeUndefined();
    expect(names(searched, 'hits')).toEqual(['xyz']);
  });

  it('a look-alike name brakes creating with „Meinst du …?“', () => {
    const view = exercisePickerView({ exercises: CATALOG, recent: [], query: 'Kniebeugr' });
    expect(view.similar?.key).toBe(SQUAT.id);
  });
});

describe('exercisePickerChoices', () => {
  it('AC-025: the ticked exercises in the order they were ticked', () => {
    const xyz: ExerciseChoice = { exerciseId: null, name: 'xyz', logType: 'time' };
    const keys = [PULL_UP.id, exerciseChoiceKey(LANDMINE), BENCH.id, exerciseChoiceKey(xyz)];
    expect(
      exercisePickerChoices(keys, { exercises: CATALOG, recent: [LANDMINE], added: [xyz] }),
    ).toEqual([fromCatalog(PULL_UP), LANDMINE, fromCatalog(BENCH), xyz]);
  });

  it('AC-025: a key no longer known is left out', () => {
    expect(exercisePickerChoices(['gone', BENCH.id], { exercises: CATALOG, recent: [] })).toEqual([
      fromCatalog(BENCH),
    ]);
  });

  it('exercises outside the catalogue are told apart by their name, ignoring case', () => {
    expect(exerciseChoiceKey({ name: 'Landmine  press ', logType: 'reps' })).toBe(
      exerciseChoiceKey(LANDMINE),
    );
    expect(exerciseChoiceKey(fromCatalog(BENCH))).toBe(BENCH.id);
  });
});

describe('exercisePickerAddLabel', () => {
  it('AC-025: „2 hinzufügen“; without a selection only „Hinzufügen“', () => {
    expect(exercisePickerAddLabel(2)).toBe('2 hinzufügen');
    expect(exercisePickerAddLabel(1)).toBe('1 hinzufügen');
    expect(exercisePickerAddLabel(0)).toBe('Hinzufügen');
  });
});
