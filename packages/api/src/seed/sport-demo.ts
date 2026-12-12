/**
 * Sport demo data for the preview only (spec 0160). Every value here — body heights, birth years,
 * weights, trainings and goals — is invented for the demo and describes no real person.
 */
import {
  addDays,
  type Activity,
  type ISODate,
  type MealPlanEntry,
  type SportGoal,
  type TrackSplit,
  type Workout,
  type WorkoutExercise,
  type WorkoutTemplate,
  type WorkoutTrack,
} from '@housekeeping/core';

import type { HouseholdData } from '../store';
import { DEMO_HOUSEHOLD_ID, ENRICO, NADJA, SLOT_DINNER } from './demo';

// Spec 0160, REQ-003: Sport demo data of the preview's "Enrico & Nadja" (McFit, trainings of the
// last four weeks with exercises, today's and tomorrow's plan, Vorlagen, weight, goals), so
// Heute, Trainings, Kalender, Fortschritt and Übungen look alive. Only the preview seed adds it
// (`generateSeed(…, { accounts: 'preview' })`); the local seed and the e2e counts stay as they
// are. Dates are relative to the base day, like the rest of the seed.

const MCFIT = 'act-mcfit';
const PARK = 'act-laufen-park';
/** One group for the trainings Enrico and Nadja do together. */
const GROUP_PAST = 'a0000000-0160-4000-8000-000000000001';
const GROUP_PLANNED = 'a0000000-0160-4000-8000-000000000002';

type SetSpec = [reps: number, weightKg: number];

/** An exercise with its sets; `done` ticks them (planned values kept), otherwise they stay open. */
function exercise(
  id: string,
  name: string,
  sets: SetSpec[],
  done: { day: ISODate; minute: number } | undefined,
): WorkoutExercise {
  return {
    id,
    exerciseId: null,
    name,
    logType: 'weight_reps',
    sets: sets.map(([reps, weightKg], index) => ({
      id: `${id}-s${index + 1}`,
      reps,
      weightKg,
      ...(done
        ? {
            planReps: reps,
            planWeightKg: weightKg,
            doneAt: `${done.day}T${String(10 + Math.floor((done.minute + index * 3) / 60)).padStart(2, '0')}:${String((done.minute + index * 3) % 60).padStart(2, '0')}:00.000Z`,
          }
        : {}),
    })),
  };
}

type Day = 'push' | 'pull' | 'legs';
const PROGRAMS: Record<Day, { name: string; moves: [string, SetSpec[]][] }> = {
  push: {
    name: 'Push',
    moves: [
      [
        'Bankdrücken',
        [
          [8, 60],
          [8, 60],
          [6, 65],
        ],
      ],
      [
        'Schulterdrücken',
        [
          [10, 30],
          [10, 30],
          [8, 32.5],
        ],
      ],
      [
        'Trizepsdrücken am Kabel',
        [
          [12, 25],
          [12, 25],
          [10, 27.5],
        ],
      ],
    ],
  },
  pull: {
    name: 'Pull',
    moves: [
      [
        'Latziehen',
        [
          [10, 55],
          [10, 55],
          [8, 60],
        ],
      ],
      [
        'Rudern am Kabel',
        [
          [10, 50],
          [10, 50],
          [10, 50],
        ],
      ],
      [
        'Bizepscurls',
        [
          [12, 14],
          [10, 16],
          [8, 16],
        ],
      ],
    ],
  },
  legs: {
    name: 'Beine',
    moves: [
      [
        'Kniebeugen',
        [
          [8, 70],
          [8, 70],
          [6, 75],
        ],
      ],
      [
        'Beinpresse',
        [
          [12, 140],
          [12, 140],
          [10, 150],
        ],
      ],
      [
        'Wadenheben',
        [
          [15, 60],
          [15, 60],
          [15, 60],
        ],
      ],
    ],
  },
};

/** Weights grow a little each week: `step` weeks in, +1.25 kg on the first move. */
function sets(day: Day, move: number, step: number): SetSpec[] {
  const base = PROGRAMS[day].moves[move]?.[1] ?? [];
  return base.map(([reps, weight]) => [reps, weight + (move === 0 ? step * 1.25 : 0)]);
}

export function withSportDemo(data: HouseholdData, today: ISODate): HouseholdData {
  const at = (offset: number) => addDays(today, offset);
  const createdAt = `${at(-60)}T09:00:00.000Z`;
  const activity = (
    id: string,
    name: string,
    sportKeys: string[],
    extra: Partial<Activity>,
  ): Activity => ({
    id,
    name,
    favoriteOf: [],
    ratings: {},
    createdBy: ENRICO,
    createdAt,
    remembered: true,
    kindId: 'kind-sport',
    sportKeys,
    ...extra,
  });
  const activities: Activity[] = [
    activity(MCFIT, 'McFit', ['strength', 'cardio'], {
      placeName: 'McFit Berlin Mitte',
      favoriteOf: [ENRICO, NADJA],
    }),
    activity(PARK, 'Laufen im Park', ['running'], { placeName: 'Volkspark Friedrichshain' }),
  ];

  const planEntries: MealPlanEntry[] = [];
  const workouts: Workout[] = [];
  let n = 0;
  /** One McFit (or park) entry and a training of each person at it. */
  const session = (
    offset: number,
    kind: Day | 'run',
    people: { memberId: string; groupId?: string }[],
    step: number,
  ) => {
    n += 1;
    const entryId = `plan-sport-${n}`;
    const day = at(offset);
    const planned = offset >= 0;
    planEntries.push({
      id: entryId,
      date: day,
      slotId: SLOT_DINNER,
      kind: 'activity',
      activityId: kind === 'run' ? PARK : MCFIT,
      startsAt: kind === 'run' ? '07:00' : '18:00',
      eaterIds: people.map((person) => person.memberId),
      guests: 0,
      portions: 0,
      variants: [],
      sort: 0,
    });
    people.forEach((person, index) => {
      const id = `wo-${n}-${index + 1}`;
      const head = {
        id,
        householdId: DEMO_HOUSEHOLD_ID,
        memberId: person.memberId,
        date: day,
        editedAt: `${day}T${planned ? '08:00' : '19:30'}:00.000Z`,
        planEntryId: entryId,
        seriesId: null,
        occurrenceDate: null,
        capture: null,
        note: null,
        groupId: person.groupId ?? null,
        copiedFromId: null,
        routes: [],
      };
      if (kind === 'run') {
        workouts.push({
          ...head,
          sportKey: 'running',
          name: 'Lockere Runde',
          status: 'done',
          durationS: 1800 + step * 120,
          exercises: [],
          // Spec 0161: every value of the page, with its Kilometerzeiten.
          track: demoTrack(5000 + step * 300, 1800 + step * 120, step),
        });
        return;
      }
      const program = PROGRAMS[kind];
      workouts.push({
        ...head,
        sportKey: 'strength',
        name: program.name,
        status: planned ? 'planned' : 'done',
        durationS: planned ? null : 3600 + index * 300,
        exercises: program.moves.map(([name], move) =>
          exercise(
            `${id}-e${move + 1}`,
            name,
            sets(kind, move, step),
            planned ? undefined : { day, minute: 20 + move * 15 },
          ),
        ),
        track: null,
      });
    });
  };

  const enrico = [{ memberId: ENRICO }];
  const nadja = [{ memberId: NADJA }];
  session(-26, 'push', enrico, 0);
  session(-24, 'pull', nadja, 0);
  session(-22, 'pull', enrico, 0);
  session(-19, 'legs', enrico, 0);
  session(-17, 'push', nadja, 1);
  session(-15, 'push', enrico, 1);
  session(-12, 'run', enrico, 0);
  session(-10, 'pull', enrico, 1);
  session(-8, 'legs', nadja, 1);
  session(
    -5,
    'legs',
    [
      { memberId: ENRICO, groupId: GROUP_PAST },
      { memberId: NADJA, groupId: GROUP_PAST },
    ],
    2,
  );
  session(-3, 'run', enrico, 2);
  session(-2, 'push', enrico, 2);
  // Today and tomorrow, planned: open sets with the plan's reps and weights.
  session(0, 'push', enrico, 3);
  session(
    1,
    'pull',
    [
      { memberId: ENRICO, groupId: GROUP_PLANNED },
      { memberId: NADJA, groupId: GROUP_PLANNED },
    ],
    3,
  );

  const template = (key: Day, id: string): WorkoutTemplate => ({
    id,
    name: PROGRAMS[key].name,
    sportKey: 'strength',
    createdBy: ENRICO,
    exercises: PROGRAMS[key].moves.map(([name], move) =>
      exercise(`${id}-e${move + 1}`, name, sets(key, move, 0), undefined),
    ),
  });
  const workoutTemplates = [
    template('push', 'tpl-push'),
    template('pull', 'tpl-pull'),
    template('legs', 'tpl-legs'),
  ];

  const weights: [string, number, number][] = [
    [ENRICO, 84.2, 24],
    [ENRICO, 83.8, 17],
    [ENRICO, 83.5, 10],
    [ENRICO, 83.1, 3],
    [NADJA, 63.6, 21],
    [NADJA, 63.2, 14],
    [NADJA, 62.9, 7],
    [NADJA, 62.7, 1],
  ];
  // The seed turns it into the Monday of that week in SQL (it must not depend on the run's weekday).
  const weekStart = at(-21);
  const goals: SportGoal[] = [
    {
      id: 'goal-enrico-frequency',
      memberId: ENRICO,
      shared: false,
      kind: 'frequency',
      period: 'week',
      target: 3,
      startsOn: weekStart,
    },
    {
      id: 'goal-shared-km',
      memberId: null,
      shared: true,
      kind: 'amount',
      period: 'month',
      metric: 'km',
      target: 40,
      startsOn: weekStart,
    },
  ];

  return {
    ...data,
    activities: [...data.activities, ...activities],
    planEntries: [...data.planEntries, ...planEntries],
    workouts,
    workoutTemplates,
    bodyProfiles: [
      {
        id: 'body-enrico',
        memberId: ENRICO,
        heightCm: 183,
        birthYear: 1991,
        sex: 'male',
        experience: 'intermediate',
        weightReminder: true,
      },
      {
        id: 'body-nadja',
        memberId: NADJA,
        heightCm: 168,
        birthYear: 1993,
        sex: 'female',
        experience: 'beginner',
        weightReminder: true,
      },
    ],
    weightEntries: weights.map(([memberId, weightKg, ago], index) => ({
      id: `weight-${index + 1}`,
      memberId,
      date: at(-ago),
      weightKg,
      createdAt: `${at(-ago)}T07:30:00.000Z`,
    })),
    sportGoals: goals,
  };
}

/** Spec 0161: a run with pulse, Watt, Schritte, Schrittlänge, kcal, Ziel and Kilometerzeiten. */
function demoTrack(distanceM: number, durationS: number, step: number): WorkoutTrack {
  const pace = durationS / (distanceM / 1000);
  const splits: TrackSplit[] = [];
  for (let start = 0; start < distanceM; start += 1000) {
    const meters = Math.min(1000, distanceM - start);
    const wobble = ((splits.length % 3) - 1) * 6;
    splits.push({ distanceM: meters, durationS: Math.round(((pace + wobble) * meters) / 1000) });
  }
  return {
    distanceM,
    intensity: 'g1',
    avgHr: 148 + step,
    maxHr: 168 + step,
    watts: 210 + step * 4,
    cadence: 162 + step,
    strideCm: 102,
    kcal: Math.round(distanceM / 1000) * 70,
    goal: 'Locker unter 6:30 /km',
    splits,
  };
}
