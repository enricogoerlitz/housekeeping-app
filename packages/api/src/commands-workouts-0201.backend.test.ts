// Spec 0201, REQ-001 to REQ-004 (ADR-0024): what the offline queue says after sending a training,
// an expired token, the pictures of the Mitschrift after „Rückgängig“ and an editedAt that never
// lies before the state a change builds on.
import { compareTimestamps } from '@housekeeping/core';
import { describe, expect, it, vi } from 'vitest';

import { onWriteRejected, unsentStoreChangeCount, type Engine } from './backend';
import { withBackend } from './backend-test-helpers';
import { deleteWorkout, restoreWorkout, saveWorkout, type WorkoutInput } from './commands-workouts';
import { changeTraining, planTraining } from './commands-training';
import { getData, queueStoreAction } from './store';
import { TransportError } from './transport';

const fx = withBackend();

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const SPORT = uuid(1);
const ENRICO = uuid(21);
const NADJA = uuid(22);
const W = uuid(100);
const photo = (n: number) => `${SPORT}/workouts/${W}/${uuid(900 + n)}.jpg`;

async function start(rows: Record<string, unknown>[] = []): Promise<Engine> {
  fx.server.addProfile({ id: ENRICO, name: 'Enrico', email: 'enrico@sport.example' });
  fx.server.addProfile({ id: NADJA, name: 'Nadja', email: 'nadja@sport.example' });
  fx.server.addHousehold({ id: SPORT, name: 'Sport' }, [ENRICO, NADJA]);
  if (rows.length > 0) {
    fx.server.insertRows(SPORT, {
      workouts: rows.map((change) => ({
        id: W,
        member_id: ENRICO,
        sport_key: 'strength',
        name: 'F0201 Kraft',
        date: '2026-11-19',
        duration_s: 3480,
        note: null,
        exercises: [],
        edited_at: '2026-11-19T18:00:00.000Z',
        ...change,
      })),
    });
  }
  return fx.startAs(ENRICO);
}

const input = (change: Partial<WorkoutInput> = {}): WorkoutInput => ({
  id: W,
  memberId: ENRICO,
  sportKey: 'strength',
  name: 'F0201 Kraft',
  date: '2026-11-19',
  durationS: 3480,
  note: 'Spät',
  ...change,
});

const visible = (id: string) => getData().workouts.find((workout) => workout.id === id);
const mark = (id: string) => getData().workoutSync[id];
const offline = () => fx.environment.setOnline(false);
async function online() {
  fx.environment.setOnline(true);
  await fx.settle();
}

function hints(): { list: string[]; stop: () => void } {
  const list: string[] = [];
  return { list, stop: onWriteRejected((message) => list.push(message)) };
}

describe('REQ-001: „gesendet“ only when nothing was dropped (SA11-02)', () => {
  it('AC-001: a change of a training deleted meanwhile says so', async () => {
    await start([{}]);
    const said = hints();
    offline();
    saveWorkout(input());
    await fx.server.transport(NADJA).deleteWorkout(SPORT, W, new Date().toISOString());
    await online();
    said.stop();
    expect(visible(W)).toBeUndefined();
    expect(said.list).toEqual([
      '„F0201 Kraft“ wurde inzwischen gelöscht – deine Änderung ist nicht gespeichert.',
    ]);
  });

  it('AC-002, as spec 0223 AC-006: a place someone changed later meanwhile is named', async () => {
    await start([{}]);
    const said = hints();
    vi.setSystemTime(new Date('2026-11-20T10:00:00Z'));
    offline();
    saveWorkout(input({ note: 'Enrico' }));
    vi.setSystemTime(new Date('2026-11-20T10:05:00Z'));
    const theirs = visible(W);
    if (!theirs) throw new Error('fixture');
    await fx.server
      .transport(NADJA)
      .saveWorkout(
        SPORT,
        { ...theirs, note: 'Nadja', editedAt: '2026-11-20T10:05:00.000Z' },
        false,
      );
    await online();
    said.stop();
    expect(fx.server.row(SPORT, 'workouts', W)).toMatchObject({ note: 'Nadja' });
    expect(said.list).toEqual([
      '„F0201 Kraft“: Notiz wurde inzwischen anders geändert – deine Änderung dort gilt nicht, alles andere ist gespeichert.',
    ]);
  });

  it('AC-003: a training refused for good stays „Nicht gespeichert“ and is named', async () => {
    await start();
    const said = hints();
    fx.server.failNext('save_workout', new TransportError('permanent', 'invalid_workout', 400));
    const saved = saveWorkout(input({ id: undefined, name: 'F0201 Neu' }));
    await fx.settle();
    said.stop();
    expect(mark(saved.id)).toBe('rejected');
    expect(said.list).toEqual(['„F0201 Neu“ wurde nicht gespeichert.']);
  });

  it('AC-004: a store action dropped for good says a change was not taken', async () => {
    await start();
    fx.server.insertRows(SPORT, {
      articles: [{ id: uuid(600), name: 'Milch', name_key: 'milch', synonym_keys: [] }],
      shopping_items: [{ id: uuid(601), article_id: uuid(600), checked: false, check_seq: 0 }],
    });
    await fx.settle();
    const said = hints();
    fx.server.failNext(
      'set_shopping_item_checked',
      new TransportError('permanent', 'invalid_change', 400),
    );
    queueStoreAction({ kind: 'check', itemId: uuid(601), checked: true });
    await fx.settle();
    said.stop();
    expect(unsentStoreChangeCount()).toBe(0);
    expect(said.list).toEqual(['Eine Änderung ohne Netz wurde nicht übernommen.']);
  });

  it('AC-005: trainings that all arrive as saved say nothing here', async () => {
    await start([{}]);
    const said = hints();
    offline();
    saveWorkout(input());
    saveWorkout(input({ id: undefined, name: 'F0201 Zweites' }));
    await online();
    said.stop();
    expect(getData().workoutSync).toEqual({});
    expect(said.list).toEqual([]);
  });

  it('AC-006: a „Rückgängig“ that arrived although the answer got lost (stale) says nothing', async () => {
    await start([{}]);
    const deleted = deleteWorkout(W);
    if (!deleted) throw new Error('fixture');
    await fx.settle();
    const said = hints();
    fx.server.failNext('save_workout', new TransportError('transient', 'network', 0), {
      afterApply: true,
    });
    restoreWorkout(deleted);
    await fx.settle();
    said.stop();
    expect(fx.server.row(SPORT, 'workouts', W)).toBeDefined();
    expect(said.list).toEqual([]);
  });

  it('a training of a household the user does not belong to names nothing (Risiken)', async () => {
    await start([{}]);
    const said = hints();
    const foreign = visible(W);
    if (!foreign) throw new Error('fixture');
    queueStoreAction({
      kind: 'saveWorkout',
      householdId: uuid(9),
      workout: { ...foreign, id: uuid(500), householdId: uuid(9), name: 'Fremd' },
    });
    await fx.settle();
    said.stop();
    expect(said.list.join(' ')).not.toContain('Fremd');
  });
});

describe('REQ-002: an expired token is no „Nicht gespeichert“ (SC11-04)', () => {
  it('AC-007: 401 keeps it „Wird gesendet“ and the next try saves it', async () => {
    await start();
    fx.server.failNext('save_workout', new TransportError('permanent', 'not_authenticated', 401));
    const saved = saveWorkout(input({ id: undefined }));
    await vi.advanceTimersByTimeAsync(0);
    expect(mark(saved.id)).toBe('pending');
    await fx.settle();
    expect(mark(saved.id)).toBeUndefined();
    expect(fx.server.row(SPORT, 'workouts', saved.id)).toBeDefined();
  });

  it('AC-007: PGRST303 (JWT expired) is retried too', async () => {
    await start();
    fx.server.failNext('save_workout', new TransportError('permanent', 'PGRST303', 401));
    const saved = saveWorkout(input({ id: undefined }));
    await fx.settle();
    expect(mark(saved.id)).toBeUndefined();
    expect(fx.server.row(SPORT, 'workouts', saved.id)).toBeDefined();
  });

  it('AC-008: not_member stays „Nicht gespeichert“', async () => {
    await start();
    fx.server.failNext('save_workout', new TransportError('permanent', 'not_member', 403));
    const saved = saveWorkout(input({ id: undefined }));
    await fx.settle();
    expect(mark(saved.id)).toBe('rejected');
  });
});

describe('REQ-003: „Rückgängig“ keeps the pictures of the Mitschrift (SC11-05)', () => {
  it('AC-009: deleted and restored, both pictures hang at the training again', async () => {
    await start([{ capture_photos: [photo(1), photo(2)] }]);
    expect(visible(W)?.capturePhotos).toEqual([photo(1), photo(2)]);
    const deleted = deleteWorkout(W);
    if (!deleted) throw new Error('fixture');
    await fx.settle();
    restoreWorkout(deleted);
    await fx.settle();
    expect(fx.server.row(SPORT, 'workouts', W)?.capture_photos).toEqual([photo(1), photo(2)]);
    expect(mark(W)).toBeUndefined();
  });

  it('AC-009: restored offline, the pictures go along when it is sent', async () => {
    await start([{ capture_photos: [photo(1)] }]);
    const deleted = deleteWorkout(W);
    if (!deleted) throw new Error('fixture');
    await fx.settle();
    offline();
    restoreWorkout(deleted);
    await online();
    expect(fx.server.row(SPORT, 'workouts', W)?.capture_photos).toEqual([photo(1)]);
  });

  it('AC-010: pictures refused for good: the training is saved, the queue goes on', async () => {
    await start([{ capture_photos: [photo(1)] }]);
    const deleted = deleteWorkout(W);
    if (!deleted) throw new Error('fixture');
    await fx.settle();
    fx.server.failNext(
      'add_workout_capture_photos',
      new TransportError('permanent', 'invalid_paths', 400),
    );
    restoreWorkout(deleted);
    const next = saveWorkout(input({ id: undefined, name: 'F0201 Danach' }));
    await fx.settle();
    expect(fx.server.row(SPORT, 'workouts', W)).toBeDefined();
    expect(mark(W)).toBeUndefined();
    expect(fx.server.row(SPORT, 'workouts', next.id)).toBeDefined();
  });

  it('AC-009: pictures refused with an expired token (401) go along on the next try', async () => {
    await start([{ capture_photos: [photo(1)] }]);
    const deleted = deleteWorkout(W);
    if (!deleted) throw new Error('fixture');
    await fx.settle();
    fx.server.failNext(
      'add_workout_capture_photos',
      new TransportError('permanent', 'not_authenticated', 401),
    );
    restoreWorkout(deleted);
    await fx.settle();
    expect(fx.server.row(SPORT, 'workouts', W)?.capture_photos).toEqual([photo(1)]);
  });

  it('a training without pictures sends no extra call', async () => {
    await start([{}]);
    const deleted = deleteWorkout(W);
    if (!deleted) throw new Error('fixture');
    await fx.settle();
    restoreWorkout(deleted);
    await fx.settle();
    expect(fx.calls.filter((call) => call.fn === 'addWorkoutCapturePhotos')).toEqual([]);
  });
});

describe('REQ-004: editedAt never before the state shown (SC11-06)', () => {
  it('AC-011: a clock behind the shown state gives the shown state + 1 ms', async () => {
    await start([{ edited_at: '2026-11-20T10:00:05.000Z' }]);
    vi.setSystemTime(new Date('2026-11-20T10:00:02Z'));
    const changed = changeTraining(W, (workout) => ({ ...workout, note: 'Neu' }));
    expect(changed?.editedAt).toBe('2026-11-20T10:00:05.001Z');
    const saved = saveWorkout(input({ note: 'Noch neuer' }));
    expect(saved.editedAt).toBe('2026-11-20T10:00:05.002Z');
  });

  it('AC-011: „Rückgängig“ and deleting build on the shown state too', async () => {
    await start([{ edited_at: '2026-11-20T10:00:05.000Z' }]);
    vi.setSystemTime(new Date('2026-11-20T10:00:02Z'));
    offline();
    const deleted = deleteWorkout(W);
    if (!deleted) throw new Error('fixture');
    restoreWorkout(deleted);
    expect(visible(W)?.editedAt).toBe('2026-11-20T10:00:05.001Z');
  });

  it('AC-012: a clock after the shown state keeps the clock', async () => {
    await start([{ edited_at: '2026-11-20T10:00:05.000Z' }]);
    vi.setSystemTime(new Date('2026-11-20T10:00:09Z'));
    const changed = changeTraining(W, (workout) => ({ ...workout, note: 'Neu' }));
    expect(compareTimestamps(String(changed?.editedAt), '2026-11-20T10:00:09Z')).toBe(0);
  });
});

describe('REQ-018: the checks of a training stand once (SC11-09)', () => {
  it('AC-036: planTraining and saveWorkout refuse a person outside the household alike', async () => {
    await start([{}]);
    const stranger = uuid(77);
    expect(() =>
      planTraining({ sportKey: 'strength', name: null, date: '2026-11-20', memberId: stranger }),
    ).toThrow('Diese Person gehört nicht zum Haushalt.');
    expect(() => saveWorkout(input({ memberId: stranger }))).toThrow(
      'Diese Person gehört nicht zum Haushalt.',
    );
    expect(() => changeTraining(W, (workout) => ({ ...workout, memberId: stranger }))).toThrow(
      'Diese Person gehört nicht zum Haushalt.',
    );
    expect(unsentStoreChangeCount()).toBe(0);
  });
});
