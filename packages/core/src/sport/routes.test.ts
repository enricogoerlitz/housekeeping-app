import { describe, expect, it } from 'vitest';

import type { SportType } from '../sport-catalog';
import { WorkoutSchema, type Workout } from '../workouts';
import { recentBestItems } from './progress';
import { ROUTES_MAX, WorkoutRouteSchema, type WorkoutRoute } from './route-schema';
import {
  addRoute,
  gradeChoices,
  gradeValue,
  hardestGrade,
  newRouteBests,
  normalizeGrade,
  recentRouteBests,
  removeRoute,
  restoreRoute,
  routeAttempt,
  routeProgress,
  routeResultLabel,
  routeSessions,
  routeStatusText,
  routeSummary,
  routeSummaryText,
  routeTitle,
  routeTop,
  updateRoute,
  usesRoutes,
  withRouteAttempts,
  withRouteResult,
  isRouteSport,
  nextRouteGrade,
  routeValuesOf,
} from './routes';

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const HOUSEHOLD = uuid(1);
const ENRICO = uuid(2);
const NADJA = uuid(3);
const TODAY = '2026-12-09';

let next = 100;
const id = () => uuid(next++);

function route(values: Partial<WorkoutRoute> = {}): WorkoutRoute {
  return { id: id(), attempts: 0, ...values };
}

function training(values: Partial<Workout> = {}): Workout {
  return {
    id: id(),
    householdId: HOUSEHOLD,
    memberId: ENRICO,
    sportKey: 'bouldering',
    name: null,
    date: TODAY,
    status: 'done',
    startedAt: null,
    durationS: 5400,
    note: null,
    capture: null,
    exercises: [],
    editedAt: `${values.date ?? TODAY}T08:00:00.000Z`,
    planEntryId: null,
    seriesId: null,
    occurrenceDate: null,
    track: null,
    routes: [],
    ...values,
  };
}

const top = (grade: string, attempts = 2) => route({ grade, attempts, result: 'top' });
const flash = (grade: string) => route({ grade, attempts: 1, result: 'flash' });

describe('Route im Dokument (REQ-001)', () => {
  it('AC-001: a training with routes passes the schema and keeps their order', () => {
    const routes = [
      route({ grade: '6A', color: 'yellow', attempts: 1, result: 'flash' }),
      route({ grade: '6B+', color: 'black', attempts: 4, result: 'project' }),
    ];
    const parsed = WorkoutSchema.parse(training({ routes }));
    expect(parsed.routes).toEqual(routes);
  });

  it('AC-002: refuses a bad grade, 1 000 attempts, a long name, an object field, 101 routes', () => {
    expect(WorkoutRouteSchema.safeParse(route({ grade: '6Z' })).success).toBe(false);
    expect(WorkoutRouteSchema.safeParse(route({ grade: '13' })).success).toBe(false);
    expect(WorkoutRouteSchema.safeParse(route({ attempts: 1000 })).success).toBe(false);
    expect(WorkoutRouteSchema.safeParse(route({ attempts: 1.5 })).success).toBe(false);
    expect(WorkoutRouteSchema.safeParse(route({ name: 'x'.repeat(41) })).success).toBe(false);
    expect(WorkoutRouteSchema.safeParse(route({ name: '   ' })).success).toBe(false);
    expect(WorkoutRouteSchema.safeParse(route({ name: 'a\nb' })).success).toBe(false);
    expect(WorkoutRouteSchema.safeParse(route({ color: 'Gelb' })).success).toBe(false);
    expect(WorkoutRouteSchema.safeParse({ ...route(), wall: { side: 'links' } }).success).toBe(
      false,
    );
    expect(WorkoutRouteSchema.safeParse({ id: 'x', attempts: 0 }).success).toBe(false);
    expect(WorkoutRouteSchema.safeParse({ id: uuid(9) }).success).toBe(false);
    const many = Array.from({ length: ROUTES_MAX + 1 }, () => route());
    expect(WorkoutSchema.safeParse(training({ routes: many })).success).toBe(false);
    expect(WorkoutSchema.safeParse(training({ routes: many.slice(0, ROUTES_MAX) })).success).toBe(
      true,
    );
  });

  it('AC-002: refuses routes over 32 KB as the database measures them', () => {
    const name = '€'.repeat(40);
    const routes = Array.from({ length: ROUTES_MAX }, () =>
      route({ name, grade: '7c+', color: 'yellow', result: 'project', attempts: 999 }),
    );
    const padded = routes.map((item) => ({ ...item, note: 'ü'.repeat(200) }));
    expect(WorkoutSchema.safeParse(training({ routes })).success).toBe(true);
    expect(WorkoutSchema.safeParse(training({ routes: padded })).success).toBe(false);
  });

  it('AC-003: keeps an unknown field and an unknown result, which shows as open', () => {
    const own = { ...route({ grade: '6A', attempts: 2 }), wall: 'Überhang', result: 'onsight' };
    const parsed = WorkoutRouteSchema.parse(own);
    expect(parsed).toEqual(own);
    expect(routeStatusText(parsed)).toBe('offen · 2 Versuche');
    const changed = routeAttempt(training({ routes: [parsed] }), parsed.id);
    expect(changed.routes?.[0]).toMatchObject({ wall: 'Überhang', result: 'onsight', attempts: 3 });
  });

  it('a document without the key stays without it (unknown, as from an older app)', () => {
    const { routes: _routes, ...older } = training();
    expect(WorkoutSchema.parse(older).routes).toBeUndefined();
  });
});

describe('Grad, Farbe, Name (REQ-002)', () => {
  it('AC-006: bouldering writes Fb in capitals, climbing keeps French and takes UIAA', () => {
    expect(normalizeGrade('6a+', 'bouldering')).toBe('6A+');
    expect(normalizeGrade(' 7b ', 'bouldering')).toBe('7B');
    expect(normalizeGrade('5+', 'bouldering')).toBe('5+');
    expect(normalizeGrade('6a+', 'climbing')).toBe('6a+');
    expect(normalizeGrade('6A+', 'climbing')).toBe('6a+');
    expect(normalizeGrade('7-', 'climbing')).toBe('7-');
    expect(normalizeGrade('11+', 'climbing')).toBe('11+');
    for (const bad of ['6Z', '13', '7a-', '', 'sechs', '0']) {
      expect(normalizeGrade(bad, 'climbing')).toBeUndefined();
    }
  });

  it('AC-007: UIAA and French compare on one scale when climbing', () => {
    const grades = ['7-', '6b+', '7'];
    const sorted = [...grades].sort(
      (a, b) => (gradeValue(a, 'climbing') ?? 0) - (gradeValue(b, 'climbing') ?? 0),
    );
    expect(sorted).toEqual(['7-', '6b+', '7']);
    expect(gradeValue('6', 'climbing')).toBe(gradeValue('6a', 'climbing'));
    expect(gradeValue('8', 'climbing')).toBe(gradeValue('7a+', 'climbing'));
    expect(gradeValue('6A', 'bouldering')!).toBeLessThan(gradeValue('6A+', 'bouldering')!);
    expect(gradeValue('5+', 'bouldering')!).toBeLessThan(gradeValue('6A', 'bouldering')!);
    expect(gradeValue('6C+', 'bouldering')!).toBeLessThan(gradeValue('7A', 'bouldering')!);
    expect(gradeValue('6Z', 'bouldering')).toBeUndefined();
  });

  it('AC-008: a route is named by grade, colour and name, else by its place', () => {
    expect(routeTitle(route({ color: 'blue' }), 2)).toBe('Blau');
    expect(routeTitle(route(), 2)).toBe('Route 3');
    expect(routeTitle(route({ grade: '6B+', color: 'black', name: 'Die Kante' }), 0)).toBe(
      '6B+ · Schwarz · Die Kante',
    );
    expect(routeTitle(route({ color: 'turquoise' }), 0)).toBe('Route 1');
  });

  it('the chips of „Nächste Route“: 3 grades below to 6 above the last one (Entscheidung 8)', () => {
    expect(gradeChoices('bouldering', '6A')).toEqual([
      '4+',
      '5',
      '5+',
      '6A',
      '6A+',
      '6B',
      '6B+',
      '6C',
      '6C+',
      '7A',
    ]);
    expect(gradeChoices('climbing', '7')).toEqual([
      '6',
      '6+',
      '7-',
      '7',
      '7+',
      '8-',
      '8',
      '8+',
      '9-',
      '9',
    ]);
    expect(gradeChoices('bouldering', '3')[0]).toBe('3');
    expect(gradeChoices('bouldering', '3')).toHaveLength(10);
    expect(gradeChoices('climbing', '11+').at(-1)).toBe('11+');
    expect(gradeChoices('climbing', undefined)).toContain('6');
    expect(gradeChoices('bouldering', undefined)).toContain('6A');
    // A French grade typed when climbing: the nearest UIAA grade is the centre.
    expect(gradeChoices('climbing', '6c')[3]).toBe('7');
  });

  it('labels of the results, and none for an unknown one', () => {
    expect(routeResultLabel('flash')).toBe('Flash');
    expect(routeResultLabel('top')).toBe('Top');
    expect(routeResultLabel('project')).toBe('Projekt');
    expect(routeResultLabel('fail')).toBe('Nicht geschafft');
    expect(routeResultLabel('onsight')).toBeUndefined();
  });
});

describe('Routen im Trainingsmodus (REQ-003)', () => {
  const running = () =>
    training({ status: 'running', startedAt: `${TODAY}T08:00:00.000Z`, durationS: null });

  it('AC-009: a chip adds an open route with 0 attempts', () => {
    const changed = addRoute(running(), { grade: '6A' }, uuid(50));
    expect(changed.routes).toEqual([{ id: uuid(50), grade: '6A', attempts: 0 }]);
    expect(routeStatusText(changed.routes![0]!)).toBe('0 Versuche');
  });

  it('AC-010: two attempts and „Top“ give „Top · 3 Versuche“; „Top“ at once gives „Flash“', () => {
    let workout = addRoute(running(), { grade: '6A' }, uuid(51));
    workout = routeAttempt(workout, uuid(51));
    expect(routeStatusText(workout.routes![0]!)).toBe('1 Versuch');
    workout = routeAttempt(workout, uuid(51));
    workout = routeTop(workout, uuid(51));
    expect(workout.routes![0]).toMatchObject({ attempts: 3, result: 'top' });
    expect(routeStatusText(workout.routes![0]!)).toBe('Top · 3 Versuche');
    workout = addRoute(workout, { grade: '6B' }, uuid(52));
    workout = routeTop(workout, uuid(52));
    expect(workout.routes![1]).toMatchObject({ attempts: 1, result: 'flash' });
    expect(routeStatusText(workout.routes![1]!)).toBe('Flash');
  });

  it('AC-010: attempts stop at 999; an unknown route changes nothing', () => {
    const full = training({ routes: [route({ id: uuid(53), attempts: 999 })] });
    expect(routeAttempt(full, uuid(53)).routes![0]!.attempts).toBe(999);
    expect(routeAttempt(full, uuid(99))).toBe(full);
  });

  it('AC-011: more attempts make a flash a top; „Flash“ sets 1 attempt', () => {
    const values = { grade: '6A', attempts: 1, result: 'flash' };
    expect(withRouteAttempts(values, 3)).toEqual({ grade: '6A', attempts: 3, result: 'top' });
    expect(withRouteResult({ grade: '6A', attempts: 4 }, 'flash')).toEqual({
      grade: '6A',
      attempts: 1,
      result: 'flash',
    });
    expect(withRouteResult({ attempts: 4, result: 'top' }, undefined)).toEqual({ attempts: 4 });
    expect(withRouteAttempts({ attempts: 2, result: 'project' }, 1)).toEqual({
      attempts: 1,
      result: 'project',
    });
  });

  it('AC-011: „Route bearbeiten“ keeps id and unknown fields, drops cleared values', () => {
    const own = { ...route({ id: uuid(54), grade: '6A', color: 'red', attempts: 2 }), wall: 'x' };
    const changed = updateRoute(training({ routes: [own] }), uuid(54), {
      grade: '6B',
      attempts: 2,
      result: 'top',
    });
    expect(changed.routes![0]).toEqual({
      id: uuid(54),
      wall: 'x',
      grade: '6B',
      attempts: 2,
      result: 'top',
    });
  });

  it('AC-012: at most 100 routes', () => {
    const full = training({ routes: Array.from({ length: ROUTES_MAX }, () => route()) });
    expect(addRoute(full, { grade: '6A' }, uuid(55))).toBe(full);
  });

  it('AC-013: „Rückgängig“ puts a removed route back in its place', () => {
    const routes = [route({ color: 'red' }), route({ color: 'yellow' }), route({ color: 'blue' })];
    const workout = training({ routes });
    const { workout: without, removed } = removeRoute(workout, routes[1]!.id);
    expect(without.routes!.map((item) => item.color)).toEqual(['red', 'blue']);
    expect(restoreRoute(without, removed!).routes).toEqual(routes);
    expect(restoreRoute(workout, removed!).routes).toEqual(routes);
    expect(removeRoute(workout, uuid(98)).removed).toBeUndefined();
  });

  it('starting a training of a Routen-Sportart', () => {
    const types: SportType[] = [
      {
        id: uuid(60),
        key: 'bouldering',
        name: 'Bouldern',
        icon: 'mountain-snow',
        logForm: 'routes',
        sort: 1,
      },
      { id: uuid(61), key: 'mat', name: 'Matte', icon: 'square', logForm: 'routes', sort: 2 },
      {
        id: uuid(62),
        key: 'climbing',
        name: 'Klettern',
        icon: 'mountain-snow',
        logForm: 'simple',
        sort: 3,
      },
    ];
    expect(isRouteSport('bouldering', [])).toBe(true);
    expect(isRouteSport('climbing', [])).toBe(true);
    expect(isRouteSport('strength', [])).toBe(false);
    expect(isRouteSport('mat', types)).toBe(true);
    expect(isRouteSport('climbing', types)).toBe(false);
    expect(usesRoutes(training({ sportKey: 'strength', routes: [route()] }), [])).toBe(true);
    expect(usesRoutes(training({ sportKey: 'strength' }), [])).toBe(false);
  });
});

describe('Zusammenfassung (REQ-004, REQ-005)', () => {
  const six = () =>
    training({
      routes: [
        flash('5C'),
        flash('6A'),
        top('6A+'),
        top('6B+', 4),
        route({ grade: '7A', attempts: 5, result: 'project' }),
        route({ grade: '6C' }),
      ],
    });

  it('AC-014: „4 / 6“ tops, 2 flash, the hardest is 6B+', () => {
    expect(routeSummary(six())).toEqual({ routes: 6, tops: 4, flashes: 2, hardest: '6B+' });
  });

  it('AC-015: without grades there is no hardest', () => {
    const workout = training({ routes: [route({ color: 'blue', result: 'top', attempts: 2 })] });
    expect(routeSummary(workout).hardest).toBeUndefined();
    expect(hardestGrade([], 'bouldering')).toBeUndefined();
  });

  it('AC-017: the line under a training', () => {
    expect(routeSummaryText(six())).toBe('4 Tops · 2 Flash · schwerster 6B+');
    expect(routeSummaryText(training({ routes: [top('6B+')] }))).toBe('1 Top · schwerster 6B+');
    expect(
      routeSummaryText(training({ routes: [route(), route(), route({ result: 'fail' })] })),
    ).toBe('3 Routen · kein Top');
    expect(routeSummaryText(training({ routes: [route({ color: 'red' })] }))).toBe(
      '1 Route · kein Top',
    );
    expect(routeSummaryText(training({ routes: [route({ result: 'top', color: 'red' })] }))).toBe(
      '1 Top',
    );
    expect(routeSummaryText(training())).toBeUndefined();
    expect(routeSummaryText({ ...training(), routes: undefined })).toBeUndefined();
  });
});

describe('Bestwerte der Routen (REQ-006)', () => {
  const earlier = (routes: WorkoutRoute[], date = '2026-12-02', memberId = ENRICO) =>
    training({ date, routes, memberId });

  it('AC-018: a harder top than all earlier ones is „Schwerster Top“', () => {
    const before = [earlier([top('6A'), top('6B')]), earlier([flash('5C')], '2026-11-20')];
    const today = training({ routes: [top('6B+')] });
    const bests = newRouteBests([...before, today], today);
    expect(bests).toEqual([
      expect.objectContaining({
        kind: 'hardestTop',
        label: 'Schwerster Top · Bouldern',
        value: '6B+',
      }),
    ]);
    const same = training({ routes: [top('6B')] });
    expect(newRouteBests([...before, same], same)).toEqual([]);
  });

  it('REQ-004: a running training shows its Bestwert at „Fertig“ already', () => {
    const before = [earlier([top('6A'), top('6B')])];
    const running = training({ status: 'running', routes: [top('6B+')] });
    expect(newRouteBests([...before, running], running).map((best) => best.value)).toEqual(['6B+']);
  });

  it('AC-019: the first training with tops sets no Bestwert', () => {
    const today = training({ routes: [top('6B+'), flash('6A')] });
    expect(newRouteBests([today], today)).toEqual([]);
  });

  it('AC-020: a harder flash is „Schwerster Flash“, the top stays', () => {
    const before = [earlier([flash('6A'), top('6B')])];
    const today = training({ routes: [flash('6A+')] });
    const bests = newRouteBests([...before, today], today);
    expect(bests.map((best) => [best.kind, best.value])).toEqual([['hardestFlash', '6A+']]);
    expect(bests[0]!.routeId).toBe(today.routes![0]!.id);
  });

  it('counts only the same person, sport and finished, earlier trainings', () => {
    const nadja = earlier([top('7A')], '2026-12-02', NADJA);
    const climbing = training({ date: '2026-12-02', sportKey: 'climbing', routes: [top('8')] });
    const later = earlier([top('7C')], '2026-12-10');
    const before = earlier([top('6A')]);
    const today = training({ routes: [top('6B')] });
    const bests = newRouteBests([nadja, climbing, later, before, today], today);
    expect(bests.map((best) => best.value)).toEqual(['6B']);
    const running = {
      ...today,
      status: 'running' as const,
      durationS: null,
      startedAt: `${TODAY}T07:00:00.000Z`,
    };
    // A running training is never one of the earlier ones.
    const other = { ...running, id: id(), date: '2026-12-02', routes: [top('8A')] };
    expect(newRouteBests([other, before, today], today).map((best) => best.value)).toEqual(['6B']);
  });

  it('AC-021: only Bestwerte of the last 28 days, newest first, in „Neue Bestwerte“', () => {
    const base = earlier([top('5C')], '2026-10-01');
    const old = earlier([top('6A')], '2026-11-01');
    const mid = earlier([top('6B')], '2026-11-20');
    const today = training({ routes: [top('6C')] });
    const all = [base, old, mid, today];
    const found = recentRouteBests(all, [ENRICO], TODAY);
    expect(found.map((item) => item.workout.id)).toEqual([today.id, mid.id]);
    const items = recentBestItems(all, [ENRICO], TODAY);
    expect(items[0]).toMatchObject({ title: 'Schwerster Top · Bouldern', value: '6C' });
    expect(recentRouteBests(all, [NADJA], TODAY)).toEqual([]);
  });
});

describe('Routen im Fortschritt (REQ-007)', () => {
  it('AC-022: per person and sport: tops, flash and the hardest top in the range', () => {
    const e1 = training({ date: '2026-12-01', routes: [flash('5C'), top('6A'), top('6A+')] });
    const e2 = training({
      date: '2026-12-08',
      routes: [flash('6A'), flash('5C'), top('6B'), top('6B+'), route({ grade: '7A' })],
    });
    const n1 = training({
      date: '2026-12-05',
      memberId: NADJA,
      sportKey: 'climbing',
      routes: [top('7-'), top('6')],
    });
    const outside = training({ date: '2026-08-01', routes: [top('8A')] });
    const rows = routeProgress([e1, e2, n1, outside], [ENRICO, NADJA], '2026-09-21');
    expect(rows).toEqual([
      {
        memberId: ENRICO,
        sportKey: 'bouldering',
        trainings: 2,
        tops: 7,
        flashes: 3,
        hardest: '6B+',
      },
      { memberId: NADJA, sportKey: 'climbing', trainings: 1, tops: 2, flashes: 0, hardest: '7-' },
    ]);
    const sessions = routeSessions([e1, e2, n1, outside], [ENRICO, NADJA], '2026-09-21');
    expect(sessions.map((session) => session.workout.id)).toEqual([e2.id, n1.id, e1.id]);
    expect(sessions[0]!.text).toBe('4 Tops · 6B+');
  });

  it('AC-023: no routes in the range, no rows', () => {
    const strength = training({ sportKey: 'strength' });
    expect(routeProgress([strength], [ENRICO], '2026-09-21')).toEqual([]);
    expect(routeSessions([strength], [ENRICO], '2026-09-21')).toEqual([]);
  });
});

describe('Nächste Route (Entscheidung 8)', () => {
  it('centres on the newest graded route, else the last hardest top, else nothing', () => {
    const before = training({ date: '2026-12-02', routes: [top('6B'), top('6A')] });
    const older = training({ date: '2026-11-02', routes: [top('7A')] });
    const today = training({ routes: [route({ grade: '6A' }), route({ color: 'red' })] });
    expect(nextRouteGrade([older, before, today], today)).toBe('6A');
    const fresh = training({ routes: [] });
    expect(nextRouteGrade([older, before, fresh], fresh)).toBe('6B');
    expect(nextRouteGrade([fresh], fresh)).toBeUndefined();
  });

  it('the values of a route for the sheet, without id and unknown fields', () => {
    const own = {
      ...route({ grade: '6A', color: 'red', name: 'Kante', attempts: 2, result: 'top' }),
      wall: 'x',
    };
    expect(routeValuesOf(own)).toEqual({
      grade: '6A',
      color: 'red',
      name: 'Kante',
      attempts: 2,
      result: 'top',
    });
    expect(routeValuesOf(route())).toEqual({ attempts: 0 });
  });
});
