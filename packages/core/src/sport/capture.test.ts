import { describe, expect, it } from 'vitest';

import type { Exercise } from '../sport-catalog';
import { WorkoutSchema, type Workout, type WorkoutExercise } from '../workouts';
import {
  addCapturePhotos,
  aliasesToLearn,
  applyCaptureProposal,
  captureButtonLabel,
  captureDisplayLines,
  captureReadingText,
  captureWaitingText,
  chooseProposalTarget,
  localCaptureProposal,
  markCaptureLines,
  matchCaptureExercise,
  mergeAiProposal,
  newCaptureLines,
  parseCaptureLine,
  proposalSetFields,
  captureProposalSummary,
  runNote,
  stepProposalSet,
  toggleProposalSet,
  type CaptureProposal,
} from './capture';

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
    status: 'running',
    startedAt: '2026-12-11T17:00:00.000Z',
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

describe('parseCaptureLine', () => {
  it('AC-001: „Bankdrücken 3x8 75“ is three sets of 8 × 75 kg', () => {
    expect(parseCaptureLine('Bankdrücken 3x8 75')).toEqual({
      name: 'Bankdrücken',
      sets: [
        { reps: 8, weightKg: 75 },
        { reps: 8, weightKg: 75 },
        { reps: 8, weightKg: 75 },
      ],
    });
  });

  it('AC-002: „Kniebeuge 80kg 5/5/5“ is three sets of 5 × 80 kg', () => {
    expect(parseCaptureLine('Kniebeuge 80kg 5/5/5')?.sets).toEqual([
      { reps: 5, weightKg: 80 },
      { reps: 5, weightKg: 80 },
      { reps: 5, weightKg: 80 },
    ]);
  });

  it('AC-003: „Plank 3x45s“ is three sets of 45 s', () => {
    expect(parseCaptureLine('Plank 3x45s')).toEqual({
      name: 'Plank',
      sets: [{ durationS: 45 }, { durationS: 45 }, { durationS: 45 }],
    });
  });

  it('AC-004: „Rudern 10 12 12 @ 40“ is 10, 12, 12 repetitions of 40 kg', () => {
    expect(parseCaptureLine('Rudern 10 12 12 @ 40')).toEqual({
      name: 'Rudern',
      sets: [
        { reps: 10, weightKg: 40 },
        { reps: 12, weightKg: 40 },
        { reps: 12, weightKg: 40 },
      ],
    });
  });

  it('AC-005: groups, „20er“, reps only, distance with time, reps × decimal weight', () => {
    expect(parseCaptureLine('bank 2x8 75, 1x6 77,5')?.sets).toEqual([
      { reps: 8, weightKg: 75 },
      { reps: 8, weightKg: 75 },
      { reps: 6, weightKg: 77.5 },
    ]);
    expect(parseCaptureLine('schulter 2x10 20er')).toEqual({
      name: 'schulter',
      sets: [
        { reps: 10, weightKg: 20 },
        { reps: 10, weightKg: 20 },
      ],
    });
    expect(parseCaptureLine('Klimmzüge 3x10')?.sets).toEqual([
      { reps: 10 },
      { reps: 10 },
      { reps: 10 },
    ]);
    expect(parseCaptureLine('Rudergerät 2000m 8:10')?.sets).toEqual([
      { distanceM: 2000, durationS: 490 },
    ]);
    expect(parseCaptureLine('bank 8x77,5')?.sets).toEqual([{ reps: 8, weightKg: 77.5 }]);
  });

  it('reads the other spellings of the concept', () => {
    expect(parseCaptureLine('bank 3×10 à 60')?.sets).toHaveLength(3);
    expect(parseCaptureLine('bank 3×10 à 60')?.sets[0]).toEqual({ reps: 10, weightKg: 60 });
    expect(parseCaptureLine('Bankdrücken 3 x 8 75 kg')?.sets[2]).toEqual({ reps: 8, weightKg: 75 });
    expect(parseCaptureLine('Bankdrücken 3x8x75')?.sets).toHaveLength(3);
    expect(parseCaptureLine('bank 8x75')?.sets).toEqual([{ reps: 8, weightKg: 75 }]);
    expect(parseCaptureLine('Plank 1:30')?.sets).toEqual([{ durationS: 90 }]);
    expect(parseCaptureLine('Seilspringen 2 min')?.sets).toEqual([{ durationS: 120 }]);
    expect(parseCaptureLine('Plank 45 sek')?.sets).toEqual([{ durationS: 45 }]);
    expect(parseCaptureLine('Laufband 2,5 km 15:00')?.sets).toEqual([
      { distanceM: 2500, durationS: 900 },
    ]);
    expect(parseCaptureLine('Kniebeuge: 5/5/5 @80')?.name).toBe('Kniebeuge');
    expect(parseCaptureLine('Rudern 10 12 12')?.sets).toEqual([
      { reps: 10 },
      { reps: 12 },
      { reps: 12 },
    ]);
  });

  it('AC-006: what the rules do not know is not recognised', () => {
    expect(parseCaptureLine('bank wie geplant, letzter nur 6')).toBeUndefined();
    expect(parseCaptureLine('Schulter zwickt')).toBeUndefined();
    expect(parseCaptureLine('3x8 75')).toBeUndefined();
    expect(parseCaptureLine('bank 3x8 1200')).toBeUndefined();
    expect(parseCaptureLine('bank 75')).toBeUndefined();
    expect(parseCaptureLine('bank 3x8 75 80')).toBeUndefined();
    expect(parseCaptureLine('✓ bank 3x8 75')).toBeUndefined();
    expect(parseCaptureLine('')).toBeUndefined();
  });
});

describe('Mitschrift lines', () => {
  it('AC-007: lines with „✓“ are done, the others are new', () => {
    expect(newCaptureLines('✓ bank 3x8 75\n  rudern 3x12 50 \n\n')).toEqual(['rudern 3x12 50']);
    expect(newCaptureLines(null)).toEqual([]);
  });

  it('AC-017: reading marks the lines with „✓ “ once, keeping the rest', () => {
    const text = 'bank 3x8 75\nnotiz\nbank 3x8 75';
    expect(markCaptureLines(text, ['bank 3x8 75'])).toBe('✓ bank 3x8 75\nnotiz\nbank 3x8 75');
    expect(markCaptureLines(text, ['bank 3x8 75', 'bank 3x8 75', 'notiz'])).toBe(
      '✓ bank 3x8 75\n✓ notiz\n✓ bank 3x8 75',
    );
  });

  it('Entscheidung 2: a mark that would pass 4 000 characters is left out', () => {
    const long = `${'x'.repeat(3998)}\nab`;
    expect(markCaptureLines(long, ['ab'])).toBe(long);
  });

  it('AC-017: done lines show without their mark', () => {
    expect(captureDisplayLines('✓ bank 3x8 75\nrudern')).toEqual([
      { text: 'bank 3x8 75', done: true },
      { text: 'rudern', done: false },
    ]);
  });

  it('AC-013, AC-016, AC-024: the label of „Eintragen“', () => {
    expect(captureButtonLabel(2, 0)).toBe('2 Zeilen eintragen');
    expect(captureButtonLabel(1, 0)).toBe('1 Zeile eintragen');
    expect(captureButtonLabel(0, 2)).toBe('2 Bilder eintragen');
    expect(captureButtonLabel(0, 1)).toBe('1 Bild eintragen');
    expect(captureButtonLabel(2, 1)).toBe('2 Zeilen, 1 Bild eintragen');
    expect(captureButtonLabel(0, 0)).toBe('Eintragen');
  });

  it('AC-021, AC-023: what waits for the AI and what it reads', () => {
    expect(captureWaitingText(1, 0)).toBe('1 Zeile liest die KI, sobald wieder Netz da ist.');
    expect(captureWaitingText(1, 2)).toBe(
      '1 Zeile und 2 Bilder liest die KI, sobald wieder Netz da ist.',
    );
    expect(captureReadingText(1, 2)).toBe('KI liest 1 Zeile und 2 Bilder …');
    expect(captureReadingText(0, 1)).toBe('KI liest 1 Bild …');
  });
});

describe('matchCaptureExercise', () => {
  it('AC-008: an alias is a known exercise', () => {
    const match = matchCaptureExercise('rudern', catalog, []);
    expect(match.kind).toBe('known');
    expect(match.choice).toMatchObject({ exerciseId: uuid(502), name: 'Rudern am Kabel' });
  });

  it('AC-009: a typo asks „Meintest du“ with the best guess chosen', () => {
    const match = matchCaptureExercise('Kniebeugn', catalog, []);
    expect(match.kind).toBe('guess');
    expect(match.choice).toMatchObject({ exerciseId: uuid(501), name: 'Kniebeuge' });
    expect(match.options.length).toBeLessThanOrEqual(2);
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

describe('the proposal', () => {
  const proposal = (lines: string[], base = workout()) =>
    localCaptureProposal(lines, catalog, base.exercises, ids);

  it('AC-013: two lines are two exercises with five sets', () => {
    const result = proposal(['rudern 3x12 50', 'bank 2x8 75']);
    expect(result.unread).toEqual([]);
    expect(captureProposalSummary(result.proposal)).toBe(
      '2 Zeilen → 2 Übungen, 5 Sätze. Antippen zum Ändern.',
    );
  });

  it('AC-021: lines it cannot read stay for the AI', () => {
    const result = proposal(['bank 3x8 75', 'Schulter zwickt']);
    expect(result.proposal.lines).toEqual(['bank 3x8 75']);
    expect(result.unread).toEqual(['Schulter zwickt']);
  });

  it('AC-014: the steps of the values, never below 0', () => {
    expect(stepProposalSet({ reps: 12, weightKg: 50 }, 'weightKg', 1)).toEqual({
      reps: 12,
      weightKg: 52.5,
    });
    expect(stepProposalSet({ reps: 12, weightKg: 50 }, 'reps', -1)).toEqual({
      reps: 11,
      weightKg: 50,
    });
    expect(stepProposalSet({ durationS: 3 }, 'durationS', -1)).toEqual({ durationS: 0 });
    expect(stepProposalSet({ distanceM: 2000 }, 'distanceM', 1)).toEqual({ distanceM: 2100 });
    expect(stepProposalSet({ reps: 999 }, 'reps', 1)).toEqual({ reps: 999 });
    expect(proposalSetFields('weight_reps', { reps: 1 }).map((field) => field.key)).toEqual([
      'reps',
      'weightKg',
    ]);
    expect(proposalSetFields('time', {}).map((field) => field.key)).toEqual(['durationS']);
    expect(proposalSetFields('reps', { reps: 5, weightKg: 10 }).map((field) => field.key)).toEqual([
      'reps',
      'weightKg',
    ]);
  });

  it('AC-015: an unchosen set is neither counted nor entered', () => {
    const { proposal: start } = proposal(['rudern 3x12 50', 'bank 2x8 75']);
    const first = start.exercises[0]!;
    const less = toggleProposalSet(start, first.key, first.sets[2]!.key);
    expect(captureProposalSummary(less)).toBe(
      '2 Zeilen → 2 Übungen, 4 Sätze. Antippen zum Ändern.',
    );
    const applied = applyCaptureProposal(workout(), less, { newId: ids, now: NOW });
    expect(applied.exercises[0]!.sets).toHaveLength(2);
  });

  it('AC-017: entering ticks the sets off and marks the lines', () => {
    const base = workout({ capture: 'Bankdrücken 3x8 75\nKniebeuge 80kg 5/5/5' });
    const { proposal: made } = proposal(newCaptureLines(base.capture), base);
    const applied = applyCaptureProposal(base, made, { newId: ids, now: NOW });
    expect(applied.exercises.map((exercise) => exercise.name)).toEqual([
      'Bankdrücken',
      'Kniebeuge',
    ]);
    expect(applied.exercises[0]).toMatchObject({ exerciseId: uuid(500), logType: 'weight_reps' });
    expect(applied.exercises[1]!.sets.every((set) => set.doneAt === NOW)).toBe(true);
    expect(applied.capture).toBe('✓ Bankdrücken 3x8 75\n✓ Kniebeuge 80kg 5/5/5');
    expect(WorkoutSchema.parse(applied)).toBeTruthy();
    expect(newCaptureLines(applied.capture)).toEqual([]);
  });

  it('AC-012: sets of an exercise already in the training go to it', () => {
    const base = workout({
      exercises: [
        {
          id: uuid(600),
          exerciseId: uuid(500),
          name: 'Bankdrücken',
          logType: 'weight_reps',
          sets: [{ id: uuid(601), reps: 8, weightKg: 75 }],
        },
      ],
    });
    const { proposal: made } = proposal(['bank 1x6 77,5'], base);
    const applied = applyCaptureProposal(base, made, { newId: ids, now: NOW });
    expect(applied.exercises).toHaveLength(1);
    expect(applied.exercises[0]!.sets).toHaveLength(2);
    expect(applied.exercises[0]!.sets[1]).toMatchObject({ reps: 6, weightKg: 77.5, doneAt: NOW });
  });

  it('AC-019: no 51st exercise', () => {
    const exercises = Array.from({ length: 50 }, (_, index) => ({
      id: uuid(3000 + index),
      exerciseId: null,
      name: `Übung-${index}`,
      sets: [],
    }));
    const base = workout({ exercises });
    const { proposal: made } = proposal(['Landmine Press 3x10 30', 'Übung-3 1x5 10'], base);
    const applied = applyCaptureProposal(base, made, { newId: ids, now: NOW });
    expect(applied.exercises).toHaveLength(50);
    expect(applied.exercises[3]!.sets).toHaveLength(1);
  });

  it('AC-009: choosing „anlegen“ instead of the guess', () => {
    const { proposal: made } = proposal(['Kniebeugn 3x5 80']);
    const key = made.exercises[0]!.key;
    const created = chooseProposalTarget(made, key, 'create');
    expect(created.exercises[0]!.choice).toMatchObject({ create: true, name: 'Kniebeugn' });
    const back = chooseProposalTarget(created, key, uuid(501));
    expect(back.exercises[0]!.choice).toMatchObject({ exerciseId: uuid(501) });
  });

  it('AC-011: a chosen guess teaches its word as an alias, an exact one does not', () => {
    const { proposal: made } = proposal(['Kniebeugn 3x5 80', 'bank 3x8 75']);
    expect(aliasesToLearn(made, catalog)).toEqual([{ exerciseId: uuid(501), alias: 'Kniebeugn' }]);
    const other = chooseProposalTarget(made, made.exercises[0]!.key, 'create');
    expect(aliasesToLearn(other, catalog)).toEqual([]);
  });
});

describe('the AI part', () => {
  it('AC-020: exercises of the AI join the proposal, matched by name', () => {
    const { proposal: local } = localCaptureProposal(['bank 3x8 75'], catalog, [], ids);
    const merged = mergeAiProposal(
      local,
      {
        exercises: [{ name: 'Bankdrücken', sets: [{ reps: 6, weightKg: 80 }] }],
      },
      { lines: ['bank wie eben aber 80'], photos: 0, catalog, training: [], status: 'running' },
      ids,
    );
    expect(merged.lines).toEqual(['bank 3x8 75', 'bank wie eben aber 80']);
    expect(merged.exercises).toHaveLength(2);
    expect(merged.exercises[1]).toMatchObject({ origin: 'ai', kind: 'known' });
    expect(merged.exercises[1]!.choice).toMatchObject({ exerciseId: uuid(500) });
  });

  it('drops sets of the AI without a value', () => {
    const merged = mergeAiProposal(
      { lines: [], photos: 0, exercises: [] },
      {
        exercises: [
          { name: 'Plank', sets: [{}, { durationS: 60 }] },
          { name: 'Leer', sets: [] },
        ],
      },
      { lines: [], photos: 1, catalog, training: [], status: 'running' },
      ids,
    );
    expect(merged.exercises).toHaveLength(1);
    expect(merged.exercises[0]!.sets).toHaveLength(1);
    expect(merged.photos).toBe(1);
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

  it('AC-028: a run sets the duration of a finished training and adds the note', () => {
    const base = workout({ status: 'done', durationS: 3600, startedAt: null, note: 'locker' });
    const merged = mergeAiProposal(
      { lines: [], photos: 0, exercises: [] },
      { exercises: [], run: { distanceM: 8200, durationS: 2790, avgHeartRate: 148 } },
      { lines: [], photos: 2, catalog, training: [], status: 'done' },
      ids,
    );
    expect(merged.training).toMatchObject({ durationS: 2790, durationAllowed: true });
    const applied = applyCaptureProposal(base, merged, { newId: ids, now: NOW });
    expect(applied.durationS).toBe(2790);
    expect(applied.note).toBe('locker\n8,20 km · 46:30 · 5:40 /km · Puls Ø 148');
    expect(captureProposalSummary(merged)).toBe('2 Bilder → Dauer und Notiz. Antippen zum Ändern.');
  });

  it('AC-029: a running training does not take a duration', () => {
    const merged = mergeAiProposal(
      { lines: [], photos: 0, exercises: [] },
      { exercises: [], run: { durationS: 2790 } },
      { lines: [], photos: 1, catalog, training: [], status: 'running' },
      ids,
    );
    expect(merged.training).toMatchObject({ durationAllowed: false, durationChosen: false });
    const applied = applyCaptureProposal(workout(), merged, { newId: ids, now: NOW });
    expect(applied.durationS).toBeNull();
  });

  it('a note of the AI without a run is a note row; an unchosen one is not entered', () => {
    const merged: CaptureProposal = mergeAiProposal(
      { lines: [], photos: 0, exercises: [] },
      { exercises: [], note: 'Schulter zwickt' },
      { lines: ['Schulter zwickt'], photos: 0, catalog, training: [], status: 'running' },
      ids,
    );
    expect(merged.training?.note).toBe('Schulter zwickt');
    const off = { ...merged, training: { ...merged.training!, noteChosen: false } };
    expect(applyCaptureProposal(workout(), off, { newId: ids, now: NOW }).note).toBeNull();
    expect(applyCaptureProposal(workout(), merged, { newId: ids, now: NOW }).capture).toBeNull();
  });
});

describe('addCapturePhotos', () => {
  const path = (n: number) => `${HOUSEHOLD}/workouts/${uuid(10)}/${uuid(800 + n)}.jpg`;

  it('AC-025: adds new paths once, at most 10', () => {
    const base = workout({ capturePhotos: [path(1)] });
    expect(addCapturePhotos(base, [path(1), path(2)]).capturePhotos).toEqual([path(1), path(2)]);
    const many = Array.from({ length: 12 }, (_, index) => path(index));
    expect(addCapturePhotos(workout(), many).capturePhotos).toHaveLength(10);
  });
});
