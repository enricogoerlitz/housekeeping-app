import { captureAiUnavailable } from './capture';
import { describe, expect, it } from 'vitest';

import type { Exercise } from '../sport-catalog';
import { WorkoutSchema, type Workout, type WorkoutExercise } from '../workouts';
import {
  applyCaptureReading,
  captureEnteredText,
  captureForm,
  captureLines,
  capturePartsRest,
  capturePlaceholder,
  captureReadingText,
  matchCaptureExercise,
  mergeAiReading,
  parseCaptureLine,
  parseNoteText,
  parseRouteLine,
  parseTrackLine,
  readCaptureLocally,
  runNote,
  splitCaptureByPerson,
  undoCapture,
  type CaptureForm,
  type CaptureReading,
} from './capture';
import { confirmSetValue, enterSetValue, unsureFields } from './training';

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const HOUSEHOLD = uuid(1);
const ENRICO = uuid(2);

const catalog: Exercise[] = [
  {
    id: uuid(500),
    name: 'Bankdrücken',
    aliases: ['bank', 'bd', 'bench'],
    bodyParts: ['chest'],
    logType: 'weight_reps',
  },
  {
    id: uuid(501),
    name: 'Kniebeuge',
    aliases: ['squat', 'kb'],
    bodyParts: ['legs'],
    logType: 'weight_reps',
  },
  {
    id: uuid(502),
    name: 'Rudern am Kabel',
    aliases: ['rudern', 'cable row'],
    bodyParts: ['back'],
    logType: 'weight_reps',
  },
  { id: uuid(503), name: 'Plank', aliases: [], bodyParts: ['core'], logType: 'time' },
  {
    id: uuid(504),
    name: 'Klimmzüge',
    aliases: ['pullups'],
    bodyParts: ['back'],
    logType: 'reps',
  },
];

const workout = (values: Partial<Workout> = {}): Workout =>
  WorkoutSchema.parse({
    id: uuid(10),
    householdId: HOUSEHOLD,
    memberId: ENRICO,
    sportKey: 'strength',
    name: 'Oberkörper',
    date: '2026-12-11',
    status: 'planned',
    durationS: null,
    note: null,
    capture: null,
    exercises: [],
    editedAt: '2026-12-11T17:00:00.000Z',
    ...values,
  });

let counter = 0;
const ids = () => uuid(9000 + (counter += 1));
const NOW = '2026-12-11T18:00:00.000Z';
const TODAY = '2026-12-11';
const at = { newId: ids, now: NOW, today: TODAY, rest: null };

const values = (line: string) => parseCaptureLine(line)?.sets.map((set) => set.values);
const read = (text: string, training: Workout = workout(), form: CaptureForm = 'exercises') =>
  readCaptureLocally(captureLines(text), catalog, training.exercises, {
    form,
    sportKey: training.sportKey,
  });
const enter = (training: Workout, text: string, form: CaptureForm = 'exercises') =>
  applyCaptureReading(training, read(text, training, form).reading, at);
const nothing: CaptureReading = { lines: [], photos: 0, exercises: [] };

describe('parseCaptureLine', () => {
  it('AC-001: „Bankdrücken 3x8 75“ is three sets of 8 × 75 kg', () => {
    expect(parseCaptureLine('Bankdrücken 3x8 75')?.name).toBe('Bankdrücken');
    expect(values('Bankdrücken 3x8 75')).toEqual([
      { reps: 8, weightKg: 75 },
      { reps: 8, weightKg: 75 },
      { reps: 8, weightKg: 75 },
    ]);
  });

  it('AC-002: „Kniebeuge 80kg 5/5/5“ is three sets of 5 × 80 kg', () => {
    expect(values('Kniebeuge 80kg 5/5/5')).toEqual([
      { reps: 5, weightKg: 80 },
      { reps: 5, weightKg: 80 },
      { reps: 5, weightKg: 80 },
    ]);
  });

  it('AC-003: „Plank 3x45s“ is three sets of 45 s', () => {
    expect(values('Plank 3x45s')).toEqual([
      { durationS: 45 },
      { durationS: 45 },
      { durationS: 45 },
    ]);
  });

  it('AC-004: „Rudern 10 12 12 @ 40“ is 10, 12, 12 repetitions of 40 kg', () => {
    expect(values('Rudern 10 12 12 @ 40')).toEqual([
      { reps: 10, weightKg: 40 },
      { reps: 12, weightKg: 40 },
      { reps: 12, weightKg: 40 },
    ]);
  });

  it('AC-005: groups, „20er“, reps only, distance with time, reps × decimal weight', () => {
    expect(values('bank 2x8 75, 1x6 77,5')).toEqual([
      { reps: 8, weightKg: 75 },
      { reps: 8, weightKg: 75 },
      { reps: 6, weightKg: 77.5 },
    ]);
    expect(parseCaptureLine('schulter 2x10 20er')?.name).toBe('schulter');
    expect(values('schulter 2x10 20er')).toEqual([
      { reps: 10, weightKg: 20 },
      { reps: 10, weightKg: 20 },
    ]);
    expect(values('Rudergerät 2000m 8:10')).toEqual([{ distanceM: 2000, durationS: 490 }]);
    expect(values('bank 8x77,5')).toEqual([{ reps: 8, weightKg: 77.5 }]);
  });

  it('reads the other spellings of the concept', () => {
    expect(values('bank 3×10 à 60')).toHaveLength(3);
    expect(values('bank 3×10 à 60')?.[0]).toEqual({ reps: 10, weightKg: 60 });
    expect(values('Bankdrücken 3 x 8 75 kg')?.[2]).toEqual({ reps: 8, weightKg: 75 });
    expect(values('Bankdrücken 3x8x75')).toHaveLength(3);
    expect(values('bank 8x75')).toEqual([{ reps: 8, weightKg: 75 }]);
    expect(values('Plank 1:30')).toEqual([{ durationS: 90 }]);
    expect(values('Seilspringen 2 min')).toEqual([{ durationS: 120 }]);
    expect(values('Plank 45 sek')).toEqual([{ durationS: 45 }]);
    expect(values('Laufband 2,5 km 15:00')).toEqual([{ distanceM: 2500, durationS: 900 }]);
    expect(parseCaptureLine('Kniebeuge: 5/5/5 @80')?.name).toBe('Kniebeuge');
    expect(values('Rudern 10 12 12')).toEqual([{ reps: 10 }, { reps: 12 }, { reps: 12 }]);
  });

  it('AC-006: what the rules do not know is not recognised', () => {
    expect(parseCaptureLine('bank wie geplant, letzter nur 6')).toBeUndefined();
    expect(parseCaptureLine('Schulter zwickt')).toBeUndefined();
    expect(parseCaptureLine('3x8 75')).toBeUndefined();
    expect(parseCaptureLine('bank 3x8 1200')).toBeUndefined();
    expect(parseCaptureLine('bank 75')).toBeUndefined();
    expect(parseCaptureLine('bank 3x8 75 80')).toBeUndefined();
    expect(parseCaptureLine('')).toBeUndefined();
  });

  it('0149 AC-010: several groups of only „NxM“ are repetitions × kg; „25g“ is kg, unsure', () => {
    expect(values('Bankdrücken: 10x20, 8x50, 8x80, 8x85, 8x90, 6x90')).toEqual([
      { reps: 10, weightKg: 20 },
      { reps: 8, weightKg: 50 },
      { reps: 8, weightKg: 80 },
      { reps: 8, weightKg: 85 },
      { reps: 8, weightKg: 90 },
      { reps: 6, weightKg: 90 },
    ]);
    const pullups = parseCaptureLine('Klimmzüge: 8x5kg, 8x 15kg, 7x15kg, 8x25g');
    expect(pullups?.name).toBe('Klimmzüge');
    expect(pullups?.sets).toEqual([
      { values: { reps: 8, weightKg: 5 } },
      { values: { reps: 8, weightKg: 15 } },
      { values: { reps: 7, weightKg: 15 } },
      { values: { reps: 8, weightKg: 25 }, unsure: ['weightKg'] },
    ]);
    expect(parseCaptureLine('bank 8x60k')?.sets).toEqual([
      { values: { reps: 8, weightKg: 60 }, unsure: ['weightKg'] },
    ]);
    expect(parseCaptureLine('bank 3x8 60g')?.sets[0]).toEqual({
      values: { reps: 8, weightKg: 60 },
      unsure: ['weightKg'],
    });
  });

  it('0149 AC-011: „NxM“ alone stays sets × repetitions', () => {
    expect(values('Klimmzüge 3x10')).toEqual([{ reps: 10 }, { reps: 10 }, { reps: 10 }]);
    expect(values('bank 10x20')).toHaveLength(10);
  });
});

describe('captureLines', () => {
  it('0149 AC-010: lines, and „ / “ before a name, separate exercises', () => {
    expect(
      captureLines(
        'Bankdrücken: 10x20, 8x50 / Klimmzüge: 8x5kg\n\n  Kniebeuge 80kg 5/5/5 \nPlank 1:30 / 2:00',
      ),
    ).toEqual([
      'Bankdrücken: 10x20, 8x50',
      'Klimmzüge: 8x5kg',
      'Kniebeuge 80kg 5/5/5',
      'Plank 1:30 / 2:00',
    ]);
    expect(captureLines(null)).toEqual([]);
  });
});

describe('texts', () => {
  it('AC-023: what the AI reads', () => {
    expect(captureReadingText(1, 2)).toBe('KI liest 1 Zeile und 2 Bilder …');
    expect(captureReadingText(0, 1)).toBe('KI liest 1 Bild …');
  });

  it('0149 REQ-007: the form follows the Sportart, as the page shows it', () => {
    expect(captureForm(workout(), [])).toBe('exercises');
    expect(captureForm(workout({ sportKey: 'running' }), [])).toBe('track');
    expect(captureForm(workout({ sportKey: 'bouldering', routes: [] }), [])).toBe('routes');
    expect(captureForm(workout({ sportKey: 'tennis' }), [])).toBe('note');
  });

  it('0149 AC-001, AC-002: the placeholder fits the Sportart (shorter since 0154, AC-018)', () => {
    expect(capturePlaceholder('exercises')).toBe('z. B. Bankdrücken 8x60');
    expect(capturePlaceholder('track')).toBe('z. B. 5,2 km 28:30');
    expect(capturePlaceholder('routes')).toBe('z. B. gelb top 3 Versuche');
    expect(capturePlaceholder('note')).toBe('z. B. 90 min, gut gespielt');
  });

  it('0149 AC-003: what was entered, and the values to check', () => {
    const base = { sets: 0, setIds: [], unsure: 0, routes: 0, track: false, duration: false };
    expect(captureEnteredText({ ...base, sets: 3, note: false })).toBe('3 Sätze eingetragen');
    expect(captureEnteredText({ ...base, sets: 1, unsure: 1, note: false })).toBe(
      '1 Satz eingetragen · 1 Wert prüfen',
    );
    expect(captureEnteredText({ ...base, sets: 10, unsure: 2, note: true })).toBe(
      '10 Sätze und Notiz eingetragen · 2 Werte prüfen',
    );
    expect(captureEnteredText({ ...base, duration: true, note: true })).toBe(
      'Dauer und Notiz eingetragen',
    );
    expect(captureEnteredText({ ...base, routes: 2, track: true, note: false })).toBe(
      '2 Routen und Strecke eingetragen',
    );
    expect(captureEnteredText({ ...base, note: false })).toBeUndefined();
  });
});

describe('matchCaptureExercise', () => {
  it('AC-008: an alias is a known exercise', () => {
    const match = matchCaptureExercise('rudern', catalog, []);
    expect(match.kind).toBe('known');
    expect(match.choice).toMatchObject({ exerciseId: uuid(502), name: 'Rudern am Kabel' });
  });

  it('AC-009, 0149 Entscheidung 3: a typo takes the best guess', () => {
    const match = matchCaptureExercise('Kniebeugn', catalog, []);
    expect(match.kind).toBe('guess');
    expect(match.choice).toMatchObject({ exerciseId: uuid(501), name: 'Kniebeuge' });
  });

  it('AC-010: without a hit „anlegen“ with the Erfassungsart of the values', () => {
    const match = matchCaptureExercise('Landmine Press', catalog, [], [{ reps: 10, weightKg: 30 }]);
    expect(match.kind).toBe('new');
    expect(match.choice).toEqual({
      exerciseId: null,
      name: 'Landmine Press',
      logType: 'weight_reps',
      create: true,
    });
    expect(matchCaptureExercise('hampelmann', catalog, [], [{ reps: 20 }]).choice).toMatchObject({
      name: 'Hampelmann',
      logType: 'reps',
    });
    expect(
      matchCaptureExercise('wandsitzen', catalog, [], [{ durationS: 60 }]).choice,
    ).toMatchObject({ logType: 'time' });
  });

  it('an exercise of the training without a catalogue entry is known by its name', () => {
    const own: WorkoutExercise = {
      id: uuid(700),
      exerciseId: null,
      name: 'Landmine Press',
      logType: 'weight_reps',
      sets: [],
    };
    const match = matchCaptureExercise('landmine press', catalog, [own]);
    expect(match.kind).toBe('known');
    expect(match.choice).toMatchObject({ exerciseId: null, name: 'Landmine Press' });
  });
});

describe('entering what was read (spec 0149)', () => {
  const ENRICOS_TEXT =
    'Bankdrücken: 10x20, 8x50, 8x80, 8x85, 8x90, 6x90 / Klimmzüge: 8x5kg, 8x 15kg, 7x15kg, 8x25g';

  it('AC-021: lines it cannot read stay for the AI', () => {
    const result = read('bank 3x8 75\nSchulter zwickt');
    expect(result.reading.lines).toEqual(['bank 3x8 75']);
    expect(result.unread).toEqual(['Schulter zwickt']);
  });

  it('0149 AC-003: the sets go ticked into the training, as one document', () => {
    const { workout: entered, entered: done } = enter(
      workout({ capture: 'Bankdrücken 3x8 75\nKniebeuge 80kg 5/5/5' }),
      'Bankdrücken 3x8 75\nKniebeuge 80kg 5/5/5',
    );
    expect(entered.exercises.map((exercise) => exercise.name)).toEqual([
      'Bankdrücken',
      'Kniebeuge',
    ]);
    expect(entered.exercises[0]).toMatchObject({ exerciseId: uuid(500), logType: 'weight_reps' });
    expect(entered.exercises.flatMap((e) => e.sets).every((set) => set.doneAt === NOW)).toBe(true);
    expect(entered.capture).toBeNull();
    expect(done.sets).toBe(6);
    expect(done.setIds).toHaveLength(6);
    expect(WorkoutSchema.parse(entered)).toBeTruthy();
  });

  it('0149 AC-010: Enricos text is ten ticked sets with 25 kg unsure', () => {
    const { workout: entered, entered: done } = enter(workout(), ENRICOS_TEXT);
    expect(read(ENRICOS_TEXT).unread).toEqual([]);
    expect(done).toMatchObject({ sets: 10, unsure: 1 });
    expect(captureEnteredText(done)).toBe('10 Sätze eingetragen · 1 Wert prüfen');
    const [bench, pullups] = entered.exercises;
    expect(bench?.sets.map((set) => [set.reps, set.weightKg])).toEqual([
      [10, 20],
      [8, 50],
      [8, 80],
      [8, 85],
      [8, 90],
      [6, 90],
    ]);
    expect(pullups).toMatchObject({ name: 'Klimmzüge', logType: 'reps', addedWeight: true });
    expect(pullups?.sets[3]).toMatchObject({ reps: 8, weightKg: 25, unsure: 'weightKg' });
    expect(unsureFields(pullups!.sets[3]!)).toEqual(['weightKg']);
    expect(unsureFields(pullups!.sets[2]!)).toEqual([]);
    expect(WorkoutSchema.safeParse(entered).success).toBe(true);
  });

  it('0149 AC-007: open sets of the exercise are filled in order, the rest appended', () => {
    const base = workout({
      exercises: [
        {
          id: uuid(600),
          exerciseId: uuid(500),
          name: 'Bankdrücken',
          logType: 'weight_reps',
          sets: [
            { id: uuid(601), reps: 10, weightKg: 40, doneAt: '2026-12-11T17:30:00.000Z' },
            { id: uuid(602), reps: 8, weightKg: 60, note: 'eng greifen' },
            { id: uuid(603), reps: 8, weightKg: 60 },
          ],
        },
      ],
    });
    const { workout: entered, entered: done } = enter(base, 'bank 8x62,5, 8x62,5, 6x62,5');
    const sets = entered.exercises[0]!.sets;
    expect(sets.map((set) => [set.id, set.reps, set.weightKg, set.doneAt])).toEqual([
      [uuid(601), 10, 40, '2026-12-11T17:30:00.000Z'],
      [uuid(602), 8, 62.5, NOW],
      [uuid(603), 8, 62.5, NOW],
      [sets[3]!.id, 6, 62.5, NOW],
    ]);
    expect(sets[1]!.note).toBe('eng greifen');
    expect(done.setIds).toEqual([uuid(602), uuid(603), sets[3]!.id]);
  });

  it('0149 AC-008: in a training after today nothing is ticked or overwritten', () => {
    const tomorrow = workout({
      date: '2026-12-12',
      exercises: [
        {
          id: uuid(600),
          exerciseId: uuid(500),
          name: 'Bankdrücken',
          logType: 'weight_reps',
          sets: [{ id: uuid(601), reps: 8, weightKg: 60 }],
        },
      ],
    });
    const sets = enter(tomorrow, 'bank 8x70').workout.exercises[0]!.sets;
    expect(sets.map((set) => [set.reps, set.weightKg, set.doneAt])).toEqual([
      [8, 60, undefined],
      [8, 70, undefined],
    ]);
  });

  it('0149 AC-009: a weight at an exercise of repetitions only switches on Zusatzgewicht', () => {
    const base = workout({
      exercises: [
        { id: uuid(600), exerciseId: uuid(504), name: 'Klimmzüge', logType: 'reps', sets: [] },
      ],
    });
    const entered = enter(base, 'Klimmzüge 8x5kg').workout.exercises[0]!;
    expect(entered.addedWeight).toBe(true);
    expect(enter(base, 'Klimmzüge 3x10').workout.exercises[0]!.addedWeight).toBeUndefined();
  });

  it('0149 AC-014: absurd values are unsure, a warm-up set is not', () => {
    const marked = (text: string) =>
      enter(workout(), text).workout.exercises.flatMap((exercise) =>
        exercise.sets.map((set) => set.unsure ?? null),
      );
    expect(marked('bank 8x80, 8x800')).toEqual([null, 'weightKg']);
    expect(marked('bank 10x20, 8x60')).toEqual([null, null]);
    expect(marked('bank 1x8 350')).toEqual(['weightKg']);
    expect(marked('Crunches 120/20')).toEqual(['reps', null]);
  });

  it('AC-019: no 51st exercise, sets of a known one still go in', () => {
    const exercises = Array.from({ length: 50 }, (_, index) => ({
      id: uuid(3000 + index),
      exerciseId: null,
      name: `Übung-${index}`,
      sets: [],
    }));
    const base = workout({ exercises });
    const entered = enter(base, 'Landmine Press 3x10 30\nÜbung-3 1x5 10').workout;
    expect(entered.exercises).toHaveLength(50);
    expect(entered.exercises[3]!.sets).toHaveLength(1);
  });

  it('0149 AC-018: what was not read stays as the Mitschrift', () => {
    const reading = read('bank 3x8 75\nSchulter zwickt').reading;
    const entered = applyCaptureReading(workout({ capture: 'x' }), reading, {
      ...at,
      rest: 'Schulter zwickt',
    }).workout;
    expect(entered.capture).toBe('Schulter zwickt');
    expect(applyCaptureReading(workout({ capture: 'x' }), reading, at).workout.capture).toBeNull();
  });

  it('0149 AC-004: „Rückgängig“ restores what entering changed, and the text', () => {
    const before = workout({
      capture: 'bank 3x8 75',
      note: 'locker',
      exercises: [{ id: uuid(600), exerciseId: uuid(500), name: 'Bankdrücken', sets: [] }],
    });
    const entered = enter(before, 'bank 3x8 75\n').workout;
    const renamed = { ...entered, name: 'Push' };
    const undone = undoCapture(renamed, before);
    expect(undone.exercises).toEqual(before.exercises);
    expect(undone.capture).toBe('bank 3x8 75');
    expect(undone.note).toBe('locker');
    expect(undone.name).toBe('Push');
  });
});

describe('unsure values (0149, REQ-005)', () => {
  const marked = () =>
    workout({
      exercises: [
        {
          id: uuid(600),
          exerciseId: uuid(504),
          name: 'Klimmzüge',
          addedWeight: true,
          sets: [{ id: uuid(601), reps: 8, weightKg: 25, doneAt: NOW, unsure: 'weightKg' }],
        },
      ],
    });

  it('AC-013: leaving the field confirms, a new value replaces it; both take the mark', () => {
    const confirmed = confirmSetValue(marked(), uuid(600), uuid(601), 'weightKg');
    expect(confirmed.exercises[0]!.sets[0]).toEqual({
      id: uuid(601),
      reps: 8,
      weightKg: 25,
      doneAt: NOW,
    });
    expect(confirmSetValue(confirmed, uuid(600), uuid(601), 'weightKg')).toBe(confirmed);
    const changed = enterSetValue(marked(), uuid(600), uuid(601), 'weightKg', 2.5, {
      now: NOW,
      today: TODAY,
    });
    expect(changed.exercises[0]!.sets[0]).toMatchObject({ weightKg: 2.5 });
    expect(changed.exercises[0]!.sets[0]!.unsure).toBeUndefined();
    const other = enterSetValue(marked(), uuid(600), uuid(601), 'reps', 7, {
      now: NOW,
      today: TODAY,
    });
    expect(other.exercises[0]!.sets[0]!.unsure).toBe('weightKg');
  });

  it('AC-015: only known fields, each once, as one text; anything else is dropped, not the training', () => {
    const read = (unsure: unknown) => {
      const parsed = WorkoutSchema.safeParse({
        ...marked(),
        exercises: [
          { ...marked().exercises[0]!, sets: [{ ...marked().exercises[0]!.sets[0]!, unsure }] },
        ],
      });
      return parsed.success ? (parsed.data.exercises[0]!.sets[0]!.unsure ?? null) : 'refused';
    };
    expect(read('weightKg')).toBe('weightKg');
    expect(read('reps weightKg')).toBe('reps weightKg');
    // A newer app may mark more, another member may write anything: the sets stay readable.
    expect(read('weight')).toBeNull();
    expect(read('attempts weightKg')).toBe('weightKg');
    expect(read('reps reps')).toBe('reps');
    expect(read(['weightKg'])).toBeNull();
    expect(read(1)).toBeNull();
    expect(read('')).toBeNull();
  });
});

describe('the AI part', () => {
  const context = (form: CaptureForm = 'exercises', photos = 0, lines: string[] = []) => ({
    lines,
    photos,
    catalog,
    training: [],
    form,
  });

  it('AC-020: exercises of the AI join, matched by name', () => {
    const { reading: local } = read('bank 3x8 75');
    const merged = mergeAiReading(
      local,
      { exercises: [{ name: 'Bankdrücken', sets: [{ reps: 6, weightKg: 80 }] }] },
      context('exercises', 0, ['bank wie eben aber 80']),
    );
    expect(merged.lines).toEqual(['bank 3x8 75', 'bank wie eben aber 80']);
    expect(merged.exercises).toHaveLength(2);
    expect(merged.exercises[1]).toMatchObject({ origin: 'ai', kind: 'known' });
    expect(merged.exercises[1]!.choice).toMatchObject({ exerciseId: uuid(500) });
  });

  it('drops sets of the AI without a value', () => {
    const merged = mergeAiReading(
      nothing,
      {
        exercises: [
          { name: 'Plank', sets: [{}, { durationS: 60 }] },
          { name: 'Leer', sets: [] },
        ],
      },
      context('exercises', 1),
    );
    expect(merged.exercises).toHaveLength(1);
    expect(merged.exercises[0]!.sets).toHaveLength(1);
    expect(merged.photos).toBe(1);
  });

  it('0149 AC-016: notes of the AI go to the set, the exercise and the training', () => {
    const base = workout({
      note: 'locker',
      exercises: [
        {
          id: uuid(600),
          exerciseId: uuid(500),
          name: 'Bankdrücken',
          note: 'Griff eng',
          sets: [],
        },
      ],
    });
    const merged = mergeAiReading(
      nothing,
      {
        exercises: [
          {
            name: 'Bankdrücken',
            note: 'Schulter zwickt',
            sets: [
              { reps: 8, weightKg: 80 },
              { reps: 8, weightKg: 80 },
              { reps: 6, weightKg: 80, note: 'letzter Satz war schwer', unsure: ['reps'] },
            ],
          },
        ],
        note: 'müde',
      },
      context('exercises', 0, ['…']),
    );
    const { workout: entered, entered: done } = applyCaptureReading(base, merged, at);
    const bench = entered.exercises[0]!;
    expect(bench.note).toBe('Griff eng\nSchulter zwickt');
    expect(bench.sets[2]).toMatchObject({ note: 'letzter Satz war schwer', unsure: 'reps' });
    expect(entered.note).toBe('locker\nmüde');
    expect(done).toMatchObject({ sets: 3, unsure: 1, note: true });
  });

  it('a note that would pass its limit stays out', () => {
    const merged = mergeAiReading(
      nothing,
      { exercises: [{ name: 'Bankdrücken', note: 'x'.repeat(10), sets: [{ reps: 8 }] }] },
      context(),
    );
    const base = workout({
      exercises: [
        {
          id: uuid(600),
          exerciseId: uuid(500),
          name: 'Bankdrücken',
          note: 'y'.repeat(495),
          sets: [],
        },
      ],
    });
    expect(applyCaptureReading(base, merged, at).workout.exercises[0]!.note).toBe('y'.repeat(495));
  });

  it('AC-030: the note of a run', () => {
    expect(
      runNote({
        distanceM: 8200,
        durationS: 2790,
        avgHeartRate: 148,
        maxHeartRate: 171,
        cadence: 168,
      }),
    ).toBe('8,20 km · 46:30 · 5:40 /km · Puls Ø 148 · max 171 · 168 Schritte/min');
    expect(runNote({ durationS: 1800 })).toBe('30:00');
    expect(runNote({ distanceM: 5000 })).toBe('5,00 km');
  });

  it('AC-028, 0148 AC-004: a run sets the duration (at every status) and adds the note', () => {
    const merged = mergeAiReading(
      nothing,
      { exercises: [], run: { distanceM: 8200, durationS: 2790, avgHeartRate: 148 } },
      context('exercises', 2),
    );
    const { workout: entered, entered: done } = applyCaptureReading(
      workout({ durationS: 3600, note: 'locker' }),
      merged,
      at,
    );
    expect(entered.durationS).toBe(2790);
    expect(entered.note).toBe('locker\n8,20 km · 46:30 · 5:40 /km · Puls Ø 148');
    expect(captureEnteredText(done)).toBe('Dauer und Notiz eingetragen');
  });
});

describe('Strecke aus der Mitschrift (spec 0139)', () => {
  const run = (values: Partial<Workout> = {}) =>
    workout({ sportKey: 'running', name: 'Morgenlauf', durationS: 3600, ...values });

  it('AC-023: the spellings of a Strecke line', () => {
    expect(parseTrackLine('5,2 km 28:30')).toEqual({ distanceM: 5200, durationS: 1710 });
    expect(parseTrackLine('10 km in 52:10')).toEqual({ distanceM: 10_000, durationS: 3130 });
    expect(parseTrackLine('5.2km 28:30 min')).toEqual({ distanceM: 5200, durationS: 1710 });
    expect(parseTrackLine('21,1 km 1:52:03')).toEqual({ distanceM: 21_100, durationS: 6723 });
    expect(parseTrackLine('8,2 km')).toEqual({ distanceM: 8200 });
    expect(parseTrackLine('Bankdrücken 3x8 75')).toBeUndefined();
    expect(parseTrackLine('5 km 28:70')).toBeUndefined();
    expect(parseTrackLine('0 km 28:30')).toBeUndefined();
  });

  it('AC-022, AC-026: one line is the whole Strecke, read without AI', () => {
    const { reading, unread } = read('5,2 km 28:30', run(), 'track');
    expect(unread).toEqual([]);
    const { workout: entered, entered: done } = applyCaptureReading(run(), reading, at);
    expect(entered.track).toEqual({ distanceM: 5200 });
    expect(entered.durationS).toBe(1710);
    expect(captureEnteredText(done)).toBe('Strecke und Dauer eingetragen');
  });

  it('AC-024: several lines are Teilstrecken with their sum', () => {
    const { reading } = read('1 km 5:52\n1 km 5:44\n1 km 5:38', run(), 'track');
    expect(reading.track).toEqual({
      distanceM: 3000,
      splits: [
        { distanceM: 1000, durationS: 352 },
        { distanceM: 1000, durationS: 344 },
        { distanceM: 1000, durationS: 338 },
      ],
    });
    expect(reading.durationS).toBe(1034);
  });

  it('AC-025: in other Sportarten such a line goes to the AI', () => {
    const { reading, unread } = read('5 km 28:30');
    expect(unread).toEqual(['5 km 28:30']);
    expect(reading.track).toBeUndefined();
  });

  const reply = {
    exercises: [],
    run: {
      distanceM: 8200,
      durationS: 2790,
      avgHeartRate: 148,
      maxHeartRate: 171,
      elevationGainM: 42,
      kcal: 612,
      cadence: 168,
      splits: [
        { distanceM: 1000, durationS: 352 },
        { distanceM: 1000, durationS: 344 },
        { distanceM: 1000, durationS: 338 },
      ],
    },
  };
  const context = (form: CaptureForm, photos = 2) => ({
    lines: [],
    photos,
    catalog,
    training: [],
    form,
  });

  it('AC-027: a screenshot fills the Strecke of a run, without a run note', () => {
    const training = run({ note: 'locker', track: { distanceM: 8000, intensity: 'g1' } });
    const merged = mergeAiReading(nothing, reply, context('track'));
    expect(merged.note).toBeUndefined();
    const entered = applyCaptureReading(training, merged, at).workout;
    expect(entered.track).toEqual({
      distanceM: 8200,
      intensity: 'g1',
      avgHr: 148,
      maxHr: 171,
      elevationM: 42,
      kcal: 612,
      cadence: 168,
      splits: reply.run.splits,
    });
    expect(entered.durationS).toBe(2790);
    expect(entered.note).toBe('locker');
    expect(WorkoutSchema.safeParse(entered).success).toBe(true);
  });

  it('AC-028: in a Sportart without Strecke it stays duration and note', () => {
    const merged = mergeAiReading(nothing, reply, context('exercises'));
    expect(merged.track).toBeUndefined();
    expect(merged.note).toBe(
      '8,20 km · 46:30 · 5:40 /km · Puls Ø 148 · max 171 · 168 Schritte/min · 42 Hm · 612 kcal',
    );
  });

  it('AC-030: unusable Teilstrecken of the AI are left out', () => {
    const merged = mergeAiReading(
      nothing,
      {
        exercises: [],
        run: {
          distanceM: 0,
          splits: [
            { distanceM: 0, durationS: 300 },
            { distanceM: 1000.4, durationS: 352 },
            { distanceM: 1000, durationS: 0 },
            { distanceM: 150_000, durationS: 600 },
          ],
        },
      },
      context('track', 1),
    );
    expect(merged.track).toEqual({ splits: [{ distanceM: 1000, durationS: 352 }] });
  });
});

describe('Sportarten ohne Übungen (0149, REQ-007)', () => {
  const tennis = workout({ sportKey: 'tennis', name: null });

  it('AC-017: a time is the Dauer, the rest the Notiz', () => {
    const { reading, unread } = read('90 min Doppel, gut gespielt', tennis, 'note');
    expect(unread).toEqual([]);
    const { workout: entered, entered: done } = applyCaptureReading(tennis, reading, at);
    expect(entered.durationS).toBe(5400);
    expect(entered.note).toBe('Doppel, gut gespielt');
    expect(entered.exercises).toEqual([]);
    expect(captureEnteredText(done)).toBe('Dauer und Notiz eingetragen');
  });

  it('the spellings of a time; without one it is only the Notiz', () => {
    expect(parseNoteText('1,5 h Einzel')).toEqual({ durationS: 5400, note: 'Einzel' });
    expect(parseNoteText('Yoga 1:15 h')).toEqual({ durationS: 4500, note: 'Yoga' });
    expect(parseNoteText('45 Minuten')).toEqual({ durationS: 2700 });
    expect(parseNoteText('Rücken war steif\nsonst gut')).toEqual({
      note: 'Rücken war steif\nsonst gut',
    });
    expect(parseNoteText('30 h')).toEqual({ note: '30 h' });
    expect(parseNoteText('  ')).toEqual({});
  });
});

describe('Routen aus der Mitschrift (spec 0144, REQ-009)', () => {
  const boulder = (values: Partial<Workout> = {}) =>
    workout({ sportKey: 'bouldering', name: 'Halle', routes: [], ...values });

  it('AC-026: „6a flash“ is a Flash 6A with one attempt', () => {
    expect(parseRouteLine('6a flash', 'bouldering')).toEqual([
      { grade: '6A', attempts: 1, result: 'flash' },
    ]);
    expect(parseRouteLine('6a flash', 'climbing')).toEqual([
      { grade: '6a', attempts: 1, result: 'flash' },
    ]);
  });

  it('AC-027: colour, result and attempts; several routes by comma', () => {
    expect(parseRouteLine('gelb top 3 Versuche', 'bouldering')).toEqual([
      { color: 'yellow', attempts: 3, result: 'top' },
    ]);
    expect(parseRouteLine('blau 3 versuche top, schwarz nicht', 'bouldering')).toEqual([
      { color: 'blue', attempts: 3, result: 'top' },
      { color: 'black', attempts: 0, result: 'fail' },
    ]);
    expect(parseRouteLine('7- projekt', 'climbing')).toEqual([
      { grade: '7-', attempts: 0, result: 'project' },
    ]);
    expect(parseRouteLine('Grün 6B 2v; weiss nicht geschafft', 'bouldering')).toEqual([
      { color: 'green', grade: '6B', attempts: 2 },
      { color: 'white', attempts: 0, result: 'fail' },
    ]);
    expect(parseRouteLine('gelb top', 'bouldering')).toEqual([
      { color: 'yellow', attempts: 0, result: 'top' },
    ]);
  });

  it('AC-027: lines that are no route stay unread', () => {
    for (const line of [
      'gelb',
      'top',
      '6a 6b top',
      'gelb rot top',
      'bank 3x8 80',
      'gelb top, bank',
      '',
      'gelb top flash',
    ]) {
      expect(parseRouteLine(line, 'bouldering')).toBeUndefined();
    }
  });

  it('AC-028: only in a training of a Routen-Sportart; exercises stay exercises', () => {
    expect(read('6a flash').unread).toEqual(['6a flash']);
    const { reading, unread } = read('bank 3x8 80\n6a flash', boulder(), 'routes');
    expect(unread).toEqual([]);
    expect(reading.exercises.map((exercise) => exercise.choice.name)).toEqual(['Bankdrücken']);
    expect(reading.routes).toEqual([{ grade: '6A', attempts: 1, result: 'flash' }]);
  });

  it('AC-029: „gelb top“ is entered as routes', () => {
    const training = boulder();
    const { reading } = read('gelb top\nblau 3 versuche top, schwarz nicht', training, 'routes');
    const { workout: entered, entered: done } = applyCaptureReading(training, reading, at);
    expect(entered.routes?.map((item) => [item.color, item.result])).toEqual([
      ['yellow', 'top'],
      ['blue', 'top'],
      ['black', 'fail'],
    ]);
    expect(captureEnteredText(done)).toBe('3 Routen eingetragen');
    expect(WorkoutSchema.safeParse(entered).success).toBe(true);
  });

  it('the AI part keeps the routes read before', () => {
    const { reading } = read('6a flash', boulder(), 'routes');
    const merged = mergeAiReading(
      reading,
      { exercises: [], note: 'gut' },
      { lines: ['heute müde'], photos: 0, catalog, training: [], form: 'routes' },
    );
    expect(merged.routes).toHaveLength(1);
  });

  it('a list this version cannot read gets no routes from the Mitschrift', () => {
    const training = { ...boulder(), routes: undefined };
    const { reading } = read('6a flash', training, 'routes');
    expect(applyCaptureReading(training, reading, at).workout.routes).toBeUndefined();
  });
});

describe('Mitschrift for a person (spec 0151, REQ-005)', () => {
  const NADJA = uuid(3);
  const people = [
    { memberId: ENRICO, name: 'Enrico Görlitz' },
    { memberId: NADJA, name: 'Nadja' },
  ];

  it('AC-017, AC-018: without a name everything goes to the target', () => {
    expect(splitCaptureByPerson('Bankdrücken 8x50\nDips 10', people, ENRICO)).toEqual([
      { memberId: ENRICO, lines: ['Bankdrücken 8x50', 'Dips 10'] },
    ]);
    expect(splitCaptureByPerson('Bankdrücken 8x30', people, NADJA)).toEqual([
      { memberId: NADJA, lines: ['Bankdrücken 8x30'] },
    ]);
    expect(splitCaptureByPerson('  \n', people, ENRICO)).toEqual([]);
    expect(splitCaptureByPerson(null, people, ENRICO)).toEqual([]);
  });

  it('AC-019: „Nadja: Bankdrücken 8x30“ goes to Nadja, the rest of the line too', () => {
    expect(
      splitCaptureByPerson(
        'Bankdrücken 8x50\nnadja: Bankdrücken 8x30 / Klimmzüge 5',
        people,
        ENRICO,
      ),
    ).toEqual([
      { memberId: ENRICO, lines: ['Bankdrücken 8x50'] },
      { memberId: NADJA, lines: ['Bankdrücken 8x30', 'Klimmzüge 5'] },
    ]);
  });

  it('AC-020: „Nadja:“ alone holds for the lines below until the next name; full or first name', () => {
    expect(
      splitCaptureByPerson(
        'Nadja:\nBankdrücken 8x30\nKniebeuge 10x40\nEnrico Görlitz: Dips 10\nEnrico:\nPlank 60s',
        people,
        ENRICO,
      ),
    ).toEqual([
      { memberId: NADJA, lines: ['Bankdrücken 8x30', 'Kniebeuge 10x40'] },
      { memberId: ENRICO, lines: ['Dips 10', 'Plank 60s'] },
    ]);
    // Not a member: an ordinary line.
    expect(splitCaptureByPerson('Klaus: Dips 10', people, ENRICO)).toEqual([
      { memberId: ENRICO, lines: ['Klaus: Dips 10'] },
    ]);
  });

  it('AC-022: what was not read stays in the field, a line of another person with her name', () => {
    expect(
      capturePartsRest(
        [
          { memberId: ENRICO, lines: ['schwer heute'] },
          { memberId: NADJA, lines: ['rudern irgendwie 3 mal'] },
        ],
        people,
        ENRICO,
      ),
    ).toBe('schwer heute\nNadja: rudern irgendwie 3 mal');
    expect(capturePartsRest([{ memberId: ENRICO, lines: ['x'] }], people, NADJA)).toBe('Enrico: x');
    expect(capturePartsRest([], people, ENRICO)).toBeNull();
  });

  it('AC-019: entering into another person’s training keeps her Mitschrift (rest undefined)', () => {
    const hers = workout({ capture: 'ihr Entwurf' });
    const reading = read('bank 8x30', hers).reading;
    const { rest: _rest, ...keep } = at;
    expect(applyCaptureReading(hers, reading, keep).workout.capture).toBe('ihr Entwurf');
  });
});

describe('Spec 0230, REQ-004: the AI did not answer', () => {
  it('AC-015: says so and what stays, never „nicht verstanden“', () => {
    expect(captureAiUnavailable(true, false)).toBe(
      'Die KI ist gerade nicht erreichbar – dein Text bleibt hier.',
    );
    expect(captureAiUnavailable(false, true)).toBe(
      'Die KI ist gerade nicht erreichbar – deine Bilder bleiben hier.',
    );
    expect(captureAiUnavailable(true, true)).toBe(
      'Die KI ist gerade nicht erreichbar – dein Text und deine Bilder bleiben hier.',
    );
  });
});
