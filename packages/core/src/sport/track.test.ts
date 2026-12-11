import { describe, expect, it } from 'vitest';

import type { WeightEntry } from '../body';
import type { SportType } from '../sport-catalog';
import { WorkoutSchema, type Workout } from '../workouts';
import {
  emptyTrackForm,
  estimatedKcal,
  formatKm,
  formRate,
  intensityLabel,
  isTrackSport,
  kmError,
  newTrackBests,
  parseKm,
  parseTrackTime,
  rateKind,
  splitText,
  recentAverageRate,
  recentTrackBests,
  strideLengthText,
  trackDetails,
  trackFormErrors,
  trackFormOf,
  trackFromForm,
  trackRate,
  trackSummary,
  trackTimeError,
  trainingDistanceM,
  usesTrack,
  workoutRate,
  type TrackForm,
} from './track';
import { WorkoutTrackSchema } from './track-schema';
import { finishWorkout } from './training';

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const HOUSEHOLD = uuid(1);
const ENRICO = uuid(2);
const NADJA = uuid(3);
const TODAY = '2026-12-09';

let next = 100;
const id = () => uuid(next++);

function training(values: Partial<Workout> = {}): Workout {
  return {
    id: id(),
    householdId: HOUSEHOLD,
    memberId: ENRICO,
    sportKey: 'running',
    name: null,
    date: TODAY,
    status: 'done',
    startedAt: null,
    durationS: 2790,
    note: null,
    capture: null,
    exercises: [],
    editedAt: `${values.date ?? TODAY}T08:00:00.000Z`,
    planEntryId: null,
    seriesId: null,
    occurrenceDate: null,
    track: { distanceM: 8200 },
    ...values,
  };
}

const run = (date: string, distanceM: number, durationS: number, memberId = ENRICO) =>
  training({ date, track: { distanceM }, durationS, memberId });

describe('Strecke im Dokument (REQ-001)', () => {
  const valid = (track: unknown) => WorkoutTrackSchema.safeParse(track).success;

  it('AC-001: a full Strecke is valid and stays in the training', () => {
    const track = {
      distanceM: 8200,
      intensity: 'g1',
      avgHr: 148,
      maxHr: 171,
      elevationM: 42,
      kcal: 612,
      cadence: 168,
      splits: [
        { distanceM: 1000, durationS: 352 },
        { distanceM: 1000, durationS: 344 },
        { distanceM: 1000, durationS: 338 },
      ],
    };
    expect(valid(track)).toBe(true);
    const parsed = WorkoutSchema.parse(training({ track }));
    expect(parsed.track).toEqual(track);
  });

  it('AC-002: values beyond the limits are refused', () => {
    expect(valid({ distanceM: 1_000_000 })).toBe(true);
    expect(valid({ distanceM: 1_000_001 })).toBe(false);
    expect(valid({ distanceM: 0 })).toBe(false);
    expect(valid({ distanceM: 5200.5 })).toBe(false);
    expect(valid({ avgHr: 251 })).toBe(false);
    expect(valid({ maxHr: 19 })).toBe(false);
    expect(valid({ elevationM: 10_001 })).toBe(false);
    expect(valid({ kcal: 20_001 })).toBe(false);
    expect(valid({ cadence: 401 })).toBe(false);
    expect(valid({ intensity: 'G1' })).toBe(false);
    expect(valid({ intensity: 'a'.repeat(21) })).toBe(false);
    const split = { distanceM: 1000, durationS: 300 };
    expect(valid({ splits: Array.from({ length: 100 }, () => split) })).toBe(true);
    expect(valid({ splits: Array.from({ length: 101 }, () => split) })).toBe(false);
    expect(valid({ splits: [{ distanceM: 1000, durationS: 0 }] })).toBe(false);
    expect(valid({ splits: [{ distanceM: 100_001, durationS: 300 }] })).toBe(false);
    expect(valid({ splits: [{ distanceM: 1000 }] })).toBe(false);
    expect(valid({ steps: { deep: 1 } })).toBe(false);
    expect(valid({ splits: [{ ...split, extra: [1] }] })).toBe(false);
    expect(WorkoutSchema.safeParse(training({ track: { avgHr: 300 } })).success).toBe(false);
    expect(WorkoutSchema.safeParse(training({ track: { big: 'x'.repeat(16_400) } })).success).toBe(
      false,
    );
  });

  it('AC-003: an unknown scalar field stays', () => {
    const parsed = WorkoutSchema.parse(training({ track: { distanceM: 5000, steps: 5400 } }));
    expect(parsed.track).toEqual({ distanceM: 5000, steps: 5400 });
  });

  it('AC-004: a document without Strecke leaves it unknown (not cleared)', () => {
    const { track: _ignored, ...withoutTrack } = training();
    expect(WorkoutSchema.parse(withoutTrack)).not.toHaveProperty('track');
  });
});

describe('Pace oder Tempo (REQ-002)', () => {
  it('AC-007: Laufen 8,2 km in 46:30', () => {
    expect(trackRate(8200, 2790, 'pace')).toEqual({
      label: 'Pace',
      value: '5:40',
      unit: '/km',
      secondary: '10,6 km/h',
    });
    expect(trackSummary(training())).toBe('8,2 km · 5:40 /km');
  });

  it('AC-008: Radfahren in km/h', () => {
    expect(trackRate(42_000, 5976, 'speed')).toEqual({
      label: 'Tempo',
      value: '25,3',
      unit: 'km/h',
    });
    expect(
      trackSummary(
        training({ sportKey: 'cycling', track: { distanceM: 42_000 }, durationS: 5976 }),
      ),
    ).toBe('42 km · 25,3 km/h');
  });

  it('AC-009: Schwimmen per 100 m', () => {
    expect(trackRate(1500, 1875, 'pace100')).toEqual({
      label: 'Pace',
      value: '2:05',
      unit: '/100 m',
    });
    expect(
      trackSummary(training({ sportKey: 'swimming', track: { distanceM: 1500 }, durationS: 1875 })),
    ).toBe('1,5 km · 2:05 /100 m');
  });

  it('Entscheidung 4: the kind follows the Sportart', () => {
    expect(rateKind('running')).toBe('pace');
    expect(rateKind('hiking')).toBe('pace');
    expect(rateKind('walking')).toBe('pace');
    expect(rateKind('cycling')).toBe('speed');
    expect(rateKind('swimming')).toBe('pace100');
    expect(rateKind('rowing_on_water')).toBe('pace');
  });

  it('AC-010: average of the last four earlier ones of the person and Sportart', () => {
    const current = run('2026-12-09', 8200, 2790);
    const workouts = [
      current,
      run('2026-12-07', 5000, 352 * 5),
      run('2026-12-05', 5000, 344 * 5),
      run('2026-12-03', 5000, 361 * 5),
      run('2026-12-01', 5000, 351 * 5),
      run('2026-11-28', 5000, 200 * 5),
      run('2026-12-08', 5000, 100 * 5, NADJA),
      training({ date: '2026-12-08', sportKey: 'cycling', track: { distanceM: 20_000 } }),
      training({ date: '2026-12-10', track: { distanceM: 5000 }, durationS: 1000 }),
    ];
    expect(recentAverageRate(workouts, current)).toBe('Ø letzte 4: 5:52');
    expect(recentAverageRate([current, run('2026-12-07', 5000, 1760)], current)).toBe(
      'Ø letzte 1: 5:52',
    );
    expect(recentAverageRate([current], current)).toBeUndefined();
  });

  it('AC-011: stride length from speed and cadence', () => {
    expect(strideLengthText(8200, 2790, 168)).toBe('1,05 m');
    expect(strideLengthText(8200, 2790, 0)).toBeUndefined();
  });

  it('AC-012: calories estimated from weight and distance', () => {
    const entries: WeightEntry[] = [
      { id: id(), memberId: ENRICO, date: '2026-12-08', weightKg: 80 },
      { id: id(), memberId: NADJA, date: '2026-12-08', weightKg: 60 },
    ];
    expect(estimatedKcal(training(), entries)).toBe(656);
    expect(estimatedKcal(training(), [])).toBeUndefined();
    // Cycling: MET 8 × 80 kg × 1,66 h
    expect(
      estimatedKcal(
        training({ sportKey: 'cycling', track: { distanceM: 42_000 }, durationS: 5976 }),
        entries,
      ),
    ).toBe(1062);
    const details = trackDetails(training({ track: { distanceM: 8200 } }), entries);
    expect(details.find((item) => item.key === 'kcal')).toEqual({
      key: 'kcal',
      label: 'Kalorien',
      value: '≈ 656 kcal',
      note: 'geschätzt',
    });
    const measured = trackDetails(training({ track: { distanceM: 8200, kcal: 612 } }), entries);
    expect(measured.find((item) => item.key === 'kcal')).toEqual({
      key: 'kcal',
      label: 'Kalorien',
      value: '612 kcal',
    });
  });

  it('AC-013: no rate without distance or duration', () => {
    expect(trackRate(0, 2790, 'pace')).toBeUndefined();
    expect(trackRate(8200, null, 'pace')).toBeUndefined();
    expect(
      trackSummary(
        training({ status: 'running', durationS: null, startedAt: TODAY + 'T08:00:00Z' }),
      ),
    ).toBe('8,2 km');
    expect(trackSummary(training({ track: null }))).toBeUndefined();
    expect(trackSummary(training({ track: { avgHr: 140 } }))).toBeUndefined();
  });
});

describe('Einheiten der Strecke (Entscheidung 5, 6)', () => {
  it('kilometres with comma or point, up to three decimals', () => {
    expect(parseKm('5,2')).toBe(5200);
    expect(parseKm('5.2')).toBe(5200);
    expect(parseKm(' 8,215 km')).toBe(8215);
    expect(parseKm('10')).toBe(10_000);
    expect(parseKm('5,2,1')).toBeUndefined();
    expect(parseKm('0')).toBeUndefined();
    expect(parseKm('1001')).toBeUndefined();
    expect(kmError('5,2,1')).toBe('Nur Kilometer, z. B. 5,2');
    expect(kmError('1001')).toBe('Höchstens 1 000 km');
    expect(kmError('')).toBeUndefined();
  });

  it('formats without needless zeros', () => {
    expect(formatKm(5200)).toBe('5,2 km');
    expect(formatKm(10_000)).toBe('10 km');
    expect(formatKm(8215)).toBe('8,22 km');
    expect(formatKm(1_000_000)).toBe('1\u202f000 km');
  });

  it('time as 28:30 or 1:28:30, a bare number is minutes', () => {
    expect(parseTrackTime('28:30')).toBe(1710);
    expect(parseTrackTime('1:28:30')).toBe(5310);
    expect(parseTrackTime('45')).toBe(2700);
    expect(parseTrackTime('0:30')).toBeUndefined();
    expect(parseTrackTime('25:61')).toBeUndefined();
    expect(trackTimeError('0:30')).toBe('Mindestens 1:00');
    expect(trackTimeError('25:61')).toBe('Zeit wie 28:30 oder 1:28:30');
    expect(trackTimeError('24:00:01')).toBe('Höchstens 24 Stunden');
  });
});

describe('Anzeige der Strecke (REQ-009, REQ-010)', () => {
  it('AC-034: the row of Nadja’s run 5 200 m in 28:30', () => {
    const run = training({ memberId: NADJA, track: { distanceM: 5200 }, durationS: 1710 });
    expect(trackSummary(run)).toBe('5,2 km · 5:29 /km');
  });

  it('AC-032: the page shows Pace, Belastung and Teilstrecken', () => {
    const run = training({
      track: { distanceM: 8200, intensity: 'g2', splits: [{ distanceM: 1000, durationS: 352 }] },
    });
    expect(workoutRate(run)).toMatchObject({ value: '5:40', unit: '/km' });
    expect(intensityLabel(run.track?.intensity)).toBe('G2');
    expect(intensityLabel('tempo')).toBeUndefined();
    expect(splitText({ distanceM: 1000, durationS: 352 }, 0)).toBe('1 · 1 km · 5:52');
    expect(splitText({ distanceM: 400, durationS: 95 }, 2)).toBe('3 · 0,4 km · 1:35');
  });
});

describe('Felder von „Fertig“ und Blatt (REQ-003, REQ-004)', () => {
  const form = (values: Partial<TrackForm>): TrackForm => ({
    ...emptyTrackForm('28:30'),
    ...values,
  });

  it('AC-014: prefilled with the time, distance empty, fine to save', () => {
    expect(emptyTrackForm('28:30').time).toBe('28:30');
    expect(trackFormErrors(form({}))).toEqual({});
  });

  it('AC-015: the rate shows while typing', () => {
    expect(formRate(form({ distance: '5,2' }), 'running')).toMatchObject({
      value: '5:29',
      unit: '/km',
    });
    expect(formRate(form({ distance: '' }), 'running')).toBeUndefined();
  });

  it('AC-015: 5,2 km in 28:30', () => {
    expect(trackFromForm(form({ distance: '5,2' }), null)).toEqual({
      track: { distanceM: 5200 },
      durationS: 1710,
    });
  });

  it('AC-016: what is wrong, per field', () => {
    expect(
      trackFormErrors(form({ distance: '5,2,1', time: '0:30', avgHr: '300', maxHr: 'x' })),
    ).toEqual({
      distance: 'Nur Kilometer, z. B. 5,2',
      time: 'Mindestens 1:00',
      avgHr: 'Puls 20 bis 250',
      maxHr: 'Puls 20 bis 250',
    });
    expect(trackFormErrors(form({ time: '' }))).toEqual({ time: 'Zeit fehlt' });
    expect(trackFormErrors(form({ elevation: '10001', kcal: '-1', cadence: '401' }))).toEqual({
      elevation: 'Höchstens 10 000 m',
      kcal: 'Nur ganze Zahlen bis 20 000',
      cadence: 'Höchstens 400',
    });
    expect(
      trackFormErrors(
        form({
          splits: [
            { distance: '1', time: '' },
            { distance: '', time: '5:00' },
          ],
        }),
      ),
    ).toEqual({ splits: 'Jede Teilstrecke braucht Distanz und Zeit' });
  });

  it('AC-015: „Speichern“ finishes the run with its Strecke', () => {
    const running = training({
      status: 'running',
      startedAt: '2026-12-09T07:00:00.000Z',
      durationS: null,
      track: null,
    });
    const done = finishWorkout(running, {
      durationS: 1710,
      note: null,
      track: { distanceM: 5200 },
    });
    expect(done).toMatchObject({ status: 'done', durationS: 1710, track: { distanceM: 5200 } });
    expect(WorkoutSchema.safeParse(done).success).toBe(true);
    expect(finishWorkout(running, { durationS: 1710, note: null }).track).toBeNull();
    // AC-004: a Strecke this version cannot read (absent) is not cleared by an empty form.
    const { track: _unknown, ...unread } = running;
    expect(finishWorkout(unread, { durationS: 1710, note: null, track: null })).not.toHaveProperty(
      'track',
    );
  });

  it('AC-017: without distance only the duration', () => {
    expect(trackFromForm(form({}), null)).toEqual({ track: null, durationS: 1710 });
  });

  it('keeps fields it does not show and reads a training back', () => {
    const existing = {
      distanceM: 8200,
      intensity: 'g1',
      steps: 5400,
      splits: [{ distanceM: 1000, durationS: 352 }],
    };
    const shown = trackFormOf(training({ track: existing }));
    expect(shown).toMatchObject({
      distance: '8,2',
      time: '46:30',
      intensity: 'g1',
      splits: [{ distance: '1', time: '5:52' }],
    });
    expect(trackFromForm({ ...shown, avgHr: '148' }, existing)).toEqual({
      track: { ...existing, avgHr: 148 },
      durationS: 2790,
    });
    expect(trackFromForm({ ...shown, intensity: undefined }, existing).track).not.toHaveProperty(
      'intensity',
    );
  });

  it('AC-020: a split typed in the form', () => {
    expect(
      trackFromForm(form({ distance: '1', splits: [{ distance: '1', time: '5:52' }] }), null),
    ).toEqual({
      track: { distanceM: 1000, splits: [{ distanceM: 1000, durationS: 352 }] },
      durationS: 1710,
    });
  });
});

describe('Welche Trainings eine Strecke haben (REQ-003)', () => {
  const sportTypes: SportType[] = [
    { id: id(), key: 'running', name: 'Laufen', icon: 'footprints', logForm: 'distance', sort: 1 },
    { id: id(), key: 'strength', name: 'Kraft', icon: 'dumbbell', logForm: 'exercises', sort: 2 },
    { id: id(), key: 'walking', name: 'Gehen', icon: 'trees', logForm: 'simple', sort: 3 },
  ];

  it('by the Erfassungsform, else the Startkatalog', () => {
    expect(isTrackSport('running', sportTypes)).toBe(true);
    expect(isTrackSport('walking', sportTypes)).toBe(false);
    expect(isTrackSport('cycling', [])).toBe(true);
    expect(isTrackSport('strength', [])).toBe(false);
    expect(usesTrack(training({ sportKey: 'strength', track: { distanceM: 1 } }), [])).toBe(true);
    expect(usesTrack(training({ sportKey: 'strength', track: null }), [])).toBe(false);
  });
});

describe('Bestwerte der Strecke (REQ-011)', () => {
  it('AC-035: fastest 5 km from a pace over at least 5 km', () => {
    const current = run('2026-12-09', 5200, 1650);
    const workouts = [current, run('2026-12-01', 5000, 1680), run('2026-11-20', 6000, 1980)];
    expect(newTrackBests(workouts, current)).toEqual([
      { kind: 'fastest5k', label: 'Schnellste 5 km', value: '26:27' },
    ]);
  });

  it('AC-036: the first run is no Bestwert', () => {
    const current = run('2026-12-09', 10_000, 3000);
    expect(newTrackBests([current], current)).toEqual([]);
  });

  it('AC-037: longest only when longer than every earlier one', () => {
    const earlier = run('2026-12-01', 12_000, 4000);
    const ten = run('2026-12-09', 10_000, 3600);
    expect(newTrackBests([earlier, ten], ten).map((best) => best.kind)).toEqual([]);
    const longer = run('2026-12-09', 12_500, 4200);
    expect(newTrackBests([earlier, longer], longer)).toEqual([
      { kind: 'longest', label: 'Längste Strecke', value: '12,5 km' },
    ]);
  });

  it('10 km counts only runs of at least 10 km; cycling has only the longest', () => {
    const current = run('2026-12-09', 10_500, 3150);
    const workouts = [current, run('2026-12-01', 10_000, 3300), run('2026-11-01', 11_000, 3400)];
    expect(newTrackBests(workouts, current).map((best) => best.kind)).toEqual([
      'fastest5k',
      'fastest10k',
    ]);
    const ride = training({ sportKey: 'cycling', track: { distanceM: 50_000 }, durationS: 6000 });
    const earlierRide = training({
      date: '2026-12-01',
      sportKey: 'cycling',
      track: { distanceM: 40_000 },
      durationS: 4000,
    });
    expect(newTrackBests([ride, earlierRide], ride).map((best) => best.kind)).toEqual(['longest']);
  });

  it('AC-038: Neue Bestwerte of the last 28 days, newest first, only of the people shown', () => {
    const old = run('2026-11-01', 5000, 1800);
    const recent = run('2026-11-05', 5000, 1700);
    const newer = run('2026-12-08', 6000, 1900);
    const nadja = run('2026-12-07', 5000, 1500, NADJA);
    const nadjaBefore = run('2026-12-01', 5000, 1600, NADJA);
    const all = [old, recent, newer, nadja, nadjaBefore];
    const bests = recentTrackBests(all, [ENRICO], TODAY);
    expect(bests.map((best) => [best.workout.id, best.best.kind])).toEqual([
      [newer.id, 'fastest5k'],
      [newer.id, 'longest'],
    ]);
    expect(recentTrackBests(all, [ENRICO, NADJA], TODAY).map((best) => best.workout.id)).toEqual([
      newer.id,
      newer.id,
      nadja.id,
    ]);
  });
});

describe('Kilometer (REQ-012, REQ-013)', () => {
  it('AC-039: Strecke and ticked Strecke/Zeit sets', () => {
    const rowing = training({
      sportKey: 'strength',
      track: null,
      exercises: [
        {
          id: id(),
          name: 'Rudergerät',
          logType: 'distance_time',
          sets: [
            { id: id(), distanceM: 2000, durationS: 480, doneAt: '2026-12-09T18:00:00Z' },
            { id: id(), distanceM: 2000, durationS: 480 },
          ],
        },
        {
          id: id(),
          name: 'Bankdrücken',
          logType: 'weight_reps',
          sets: [{ id: id(), reps: 8, weightKg: 60, distanceM: 5, doneAt: '2026-12-09T18:00:00Z' }],
        },
      ],
    });
    expect(trainingDistanceM(rowing)).toBe(2000);
    expect(trainingDistanceM(training())).toBe(8200);
    expect(trainingDistanceM(training({ track: null }))).toBe(0);
  });
});
