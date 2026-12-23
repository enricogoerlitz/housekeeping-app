// Spec 0135: „Eintragen“ aus der Mitschrift against the in-memory server — new pictures kept on this
// device until they are read, the AI call with the unread lines and the pictures (ai-workout-capture),
// entering what was read through the offline queue (spec 0149: straight, with „Rückgängig“),
// creating exercises online,
// and storing each read picture as its small version with add_workout_capture_photos.
import {
  captureLines,
  groupPartners,
  readCaptureLocally,
  type CaptureReading,
  type Workout,
} from '@housekeeping/core';
import { afterEach, describe, expect, it } from 'vitest';

import { AiError, AI_FAILED_MESSAGE } from './ai';
import { CACHE_VERSION, createEngine, resetLocalData, stopBackend, type Engine } from './backend';
import { fakeEnvironment, withBackend, startToday } from './backend-test-helpers';
import {
  addCaptureImage,
  CAPTURE_IMAGES_KEY,
  CAPTURE_IMAGES_FULL_MESSAGE,
  captureImages,
  enterCapture,
  enterCaptureParts,
  loadCaptureImages,
  readCaptureAsync,
  removeCaptureImage,
  storeCaptureImages,
  undoEnteredCapture,
} from './capture';
import { addTrainingPartner } from './commands-together';
import { changeTraining, planTraining } from './commands-training';
import { createMemoryStorage } from './storage';
import { getData, newId, OfflineError } from './store';
import { TransportError } from './transport';

const fx = withBackend();

const jpeg = (fill: number, size = 64) =>
  new Blob([new Uint8Array([0xff, 0xd8, 0xff, 0xe0]), new Uint8Array(size).fill(fill)], {
    type: 'image/jpeg',
  });
const image = (fill: number) => ({ large: jpeg(fill, 256), small: jpeg(fill, 32) });
const visible = (id: string) => getData().workouts.find((workout) => workout.id === id);

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const H = uuid(1);
const ENRICO = uuid(21);
const NADJA = uuid(22);
const ROW = uuid(501);
const SQUAT = uuid(502);

/** A household with UUIDs, as trainings need (like commands-training.backend.test.ts). */
async function startEnrico() {
  fx.server.addProfile({ id: ENRICO, name: 'Enrico', email: 'enrico@sport.example' });
  fx.server.addProfile({ id: NADJA, name: 'Nadja', email: 'nadja@sport.example' });
  fx.server.addHousehold({ id: H, name: 'Sport' }, [ENRICO, NADJA]);
  return fx.startAs(ENRICO);
}

/** Enrico's device again, after a stop: the household is on the server already. */
const restartEnrico = () => fx.startAs(ENRICO);

async function nadjasData(): Promise<Workout[]> {
  const engine = createEngine({
    transport: fx.server.transport(NADJA),
    storage: createMemoryStorage(),
    userId: NADJA,
    environment: fakeEnvironment(),
  });
  passive.push(engine);
  await engine.start();
  await fx.settle(engine);
  return engine.getState()?.households[H]?.workouts ?? [];
}

const passive: Engine[] = [];
afterEach(() => {
  for (const engine of passive.splice(0)) engine.stop();
});

function seedCatalog() {
  fx.server.insertRows(H, {
    exercises: [
      {
        id: ROW,
        name: 'Rudern am Kabel',
        name_key: 'rudern am kabel',
        aliases: ['rudern'],
        body_parts: ['back'],
        log_type: 'weight_reps',
      },
      {
        id: SQUAT,
        name: 'Kniebeuge',
        name_key: 'kniebeuge',
        aliases: [],
        body_parts: ['legs'],
        log_type: 'weight_reps',
      },
    ],
  });
}

async function training(capture: string | null = null): Promise<Workout> {
  const started = startToday({ sportKey: 'strength', name: null });
  if (capture !== null) changeTraining(started.id, (workout) => ({ ...workout, capture }));
  await fx.settle();
  const workout = visible(started.id);
  if (!workout) throw new Error('fixture: no training');
  return workout;
}

function readingFor(workout: Workout): CaptureReading {
  return readCaptureLocally(captureLines(workout.capture), getData().exercises, workout.exercises, {
    form: 'exercises',
    sportKey: workout.sportKey,
  }).reading;
}

async function settled<T>(promise: Promise<T>): Promise<T | unknown> {
  const caught = promise.then(
    (value) => value,
    (error: unknown) => error,
  );
  await fx.settle();
  return caught;
}

describe('new pictures stay on this device (REQ-006)', () => {
  it('AC-024: two pictures show as new pictures of the training, kept across a restart', async () => {
    await startEnrico();
    const workout = await training();
    fx.clearCalls();
    await addCaptureImage(workout.id, image(1));
    await addCaptureImage(workout.id, image(2));
    expect(captureImages(workout.id)).toHaveLength(2);
    expect(fx.calls).toEqual([]);
    await stopBackend();
    await restartEnrico();
    await loadCaptureImages();
    expect(captureImages(workout.id)).toHaveLength(2);
  });

  it('AC-024: attaching works offline; „×“ removes a new picture', async () => {
    await startEnrico();
    const workout = await training();
    fx.environment.setOnline(false);
    await addCaptureImage(workout.id, image(1));
    await addCaptureImage(workout.id, image(2));
    const first = captureImages(workout.id)[0];
    if (!first) throw new Error('no picture');
    await removeCaptureImage(workout.id, first.id);
    expect(captureImages(workout.id).map((entry) => entry.id)).not.toContain(first.id);
    expect(captureImages(workout.id)).toHaveLength(1);
  });

  it('AC-026: a fifth new picture is refused', async () => {
    await startEnrico();
    const workout = await training();
    for (const fill of [1, 2, 3, 4]) await addCaptureImage(workout.id, image(fill));
    await expect(addCaptureImage(workout.id, image(5))).rejects.toThrow(
      CAPTURE_IMAGES_FULL_MESSAGE,
    );
    expect(captureImages(workout.id)).toHaveLength(4);
  });

  it('sign-out deletes the new pictures of this device', async () => {
    await startEnrico();
    const workout = await training();
    await addCaptureImage(workout.id, image(1));
    await resetLocalData();
    expect(await fx.storage.get(CAPTURE_IMAGES_KEY)).toBeUndefined();
    await restartEnrico();
    await loadCaptureImages();
    expect(captureImages(workout.id)).toEqual([]);
  });

  it('Entscheidung 19: a new cache version keeps the new pictures (they are no cache)', async () => {
    await startEnrico();
    const workout = await training();
    await addCaptureImage(workout.id, image(1));
    await stopBackend();
    const meta = (await fx.storage.get('meta')) as Record<string, unknown>;
    await fx.storage.setMany([['meta', { ...meta, version: CACHE_VERSION - 1 }]]);
    await restartEnrico();
    await loadCaptureImages();
    expect(captureImages(workout.id)).toHaveLength(1);
  });
});

describe('the AI reads the rest (REQ-005)', () => {
  it('AC-020: unread lines, pictures, sport and exercise names go in one call; the reply comes back', async () => {
    await startEnrico();
    const workout = await training();
    changeTraining(workout.id, (current) => ({
      ...current,
      exercises: [{ id: newId(), exerciseId: null, name: 'Bankdrücken', sets: [] }],
    }));
    await addCaptureImage(workout.id, image(1));
    const sent: unknown[] = [];
    const reply = { exercises: [{ name: 'Bankdrücken', sets: [{ reps: 8, weightKg: 80 }] }] };
    fx.server.setAi({
      workoutCapture: (request) => {
        sent.push(request);
        return reply;
      },
    });
    const ids = captureImages(workout.id).map((entry) => entry.id);
    await expect(readCaptureAsync(workout.id, ['bank wie eben aber 80'], ids)).resolves.toEqual(
      reply,
    );
    expect(sent).toEqual([
      {
        householdId: H,
        routesAndLaps: true,
        sportKey: 'strength',
        sportName: 'Krafttraining',
        text: 'bank wie eben aber 80',
        photos: [expect.stringMatching(/^data:image\/jpeg;base64,\/9j\//)],
        exercises: ['Bankdrücken'],
      },
    ]);
  });

  it('AC-022: an AI that fails becomes the German hint', async () => {
    await startEnrico();
    const workout = await training();
    const error = await readCaptureAsync(workout.id, ['Schulter zwickt'], []).catch(
      (caught: unknown) => caught,
    );
    expect(error).toBeInstanceOf(AiError);
    expect((error as Error).message).toBe(AI_FAILED_MESSAGE);
  });

  it('AC-021: offline nothing is sent', async () => {
    await startEnrico();
    const workout = await training();
    fx.environment.setOnline(false);
    fx.clearCalls();
    await expect(readCaptureAsync(workout.id, ['Schulter zwickt'], [])).rejects.toBeInstanceOf(
      OfflineError,
    );
    expect(fx.calls).toEqual([]);
  });

  it('AC-033: a member of another household is refused by the server', async () => {
    await startEnrico();
    fx.server.setAi({ workoutCapture: () => ({ exercises: [] }) });
    await expect(
      fx.server.transport(ENRICO).aiWorkoutCapture({
        householdId: crypto.randomUUID(),
        text: 'bank 3x8 75',
        photos: [],
        exercises: [],
      }),
    ).rejects.toMatchObject({ code: 'forbidden' });
  });
});

describe('entering what was read (spec 0149, REQ-002)', () => {
  it('0149 AC-005: offline the sets go ticked into the training, the rest stays as the Mitschrift, Nadja sees it after the network', async () => {
    seedCatalog();
    await startEnrico();
    const workout = await training('Bankdrücken 3x8 75\nKniebeuge 80kg 5/5/5\nSchulter zwickt');
    fx.environment.setOnline(false);
    const result = enterCapture(workout.id, readingFor(workout), 'Schulter zwickt');
    expect(result?.entered).toMatchObject({ sets: 6, unsure: 0 });
    const entered = visible(workout.id);
    expect(entered?.capture).toBe('Schulter zwickt');
    expect(entered?.exercises.map((exercise) => [exercise.name, exercise.sets.length])).toEqual([
      ['Bankdrücken', 3],
      ['Kniebeuge', 3],
    ]);
    expect(entered?.exercises[1]?.exerciseId).toBe(SQUAT);
    expect(entered?.exercises.flatMap((exercise) => exercise.sets).every((set) => set.doneAt)).toBe(
      true,
    );
    // Offline nothing goes into the catalogue: „Bankdrücken“ is only in the training.
    expect(entered?.exercises[0]?.exerciseId).toBeNull();
    expect(getData().exercises.map((exercise) => exercise.name)).not.toContain('Bankdrücken');
    fx.environment.setOnline(true);
    await fx.settle();
    const nadjas = (await nadjasData()).find((entry) => entry.id === workout.id);
    expect(nadjas?.capture).toBe('Schulter zwickt');
    expect(nadjas?.exercises).toHaveLength(2);
  });

  it('0149 AC-004: „Rückgängig“ restores the training and the text, also on the server', async () => {
    seedCatalog();
    await startEnrico();
    const workout = await training('Klimmzüge 8x25g');
    const result = enterCapture(workout.id, readingFor(workout), null);
    expect(result?.entered).toMatchObject({ sets: 1, unsure: 1 });
    expect(visible(workout.id)?.exercises[0]?.sets[0]?.unsure).toBe('weightKg');
    await fx.settle();
    expect(fx.server.row(H, 'workouts', workout.id)?.capture).toBeNull();
    undoEnteredCapture(workout.id, result!.before);
    await fx.settle();
    expect(visible(workout.id)?.exercises).toEqual([]);
    expect(visible(workout.id)?.capture).toBe('Klimmzüge 8x25g');
    expect(fx.server.row(H, 'workouts', workout.id)?.capture).toBe('Klimmzüge 8x25g');
  });

  it('AC-010: online „anlegen“ creates the exercise in the catalogue and the training names it', async () => {
    await startEnrico();
    const workout = await training('Landmine Press 3x10 30');
    enterCapture(workout.id, readingFor(workout), null);
    await fx.settle();
    const made = getData().exercises.find((exercise) => exercise.name === 'Landmine Press');
    expect(made).toMatchObject({ logType: 'weight_reps', aliases: [] });
    expect(visible(workout.id)?.exercises[0]).toMatchObject({
      exerciseId: made?.id,
      name: 'Landmine Press',
    });
  });

  it('0149 Entscheidung 3: a guess is taken, but teaches no alias', async () => {
    seedCatalog();
    await startEnrico();
    const workout = await training('Kniebeugn 3x5 80');
    enterCapture(workout.id, readingFor(workout), null);
    await fx.settle();
    expect(visible(workout.id)?.exercises[0]?.exerciseId).toBe(SQUAT);
    expect(getData().exercises.find((exercise) => exercise.id === SQUAT)?.aliases).toEqual([]);
  });

  it('0149 AC-006: nothing read changes nothing', async () => {
    await startEnrico();
    const workout = await training('Schulter zwickt');
    expect(
      enterCapture(workout.id, { lines: [], photos: 0, exercises: [] }, 'Schulter zwickt'),
    ).toBeUndefined();
    expect(visible(workout.id)).toEqual(workout);
  });

  it('a Strecke alone is entered and goes to the server (spec 0139, AC-029)', async () => {
    await startEnrico();
    const started = startToday({ sportKey: 'running', name: null });
    await fx.settle();
    const reading: CaptureReading = {
      lines: [],
      photos: 1,
      exercises: [],
      track: { distanceM: 5200, avgHr: 152 },
    };
    enterCapture(started.id, reading, null);
    await fx.settle();
    expect(visible(started.id)?.track).toEqual({ distanceM: 5200, avgHr: 152 });
    expect(fx.server.row(H, 'workouts', started.id)?.track).toEqual({
      distanceM: 5200,
      avgHr: 152,
    });
  });

  it('„gelb top“ goes into the Routen of a Bouldern and to the server (spec 0144, AC-029)', async () => {
    await startEnrico();
    const started = startToday({ sportKey: 'bouldering', name: null });
    changeTraining(started.id, (workout) => ({ ...workout, capture: 'gelb top' }));
    await fx.settle();
    const { reading } = readCaptureLocally(['gelb top'], getData().exercises, [], {
      form: 'routes',
      sportKey: 'bouldering',
    });
    enterCapture(started.id, reading, null);
    await fx.settle();
    expect(visible(started.id)?.routes).toEqual([
      { id: expect.any(String), color: 'yellow', attempts: 0, result: 'top' },
    ]);
    expect(fx.server.row(H, 'workouts', started.id)?.routes).toHaveLength(1);
    expect(visible(started.id)?.capture).toBeNull();
  });
});

describe('storing the read pictures (REQ-006, AC-025)', () => {
  it('AC-025: only the small version is stored at the training, without a preview; Nadja sees it', async () => {
    await startEnrico();
    const workout = await training();
    await addCaptureImage(workout.id, image(7));
    const ids = captureImages(workout.id).map((entry) => entry.id);
    expect(await settled(storeCaptureImages(workout.id, ids))).toBeUndefined();
    const paths = visible(workout.id)?.capturePhotos ?? [];
    expect(paths).toHaveLength(1);
    const path = paths[0] ?? '';
    expect(path).toMatch(new RegExp(`^${H}/workouts/${workout.id}/[0-9a-f-]{36}\\.jpg$`));
    expect(fx.server.media(path)?.size).toBe(image(7).small.size);
    expect(fx.server.media(path.replace(/\.jpg$/, '.thumb.jpg'))).toBeUndefined();
    expect(captureImages(workout.id)).toEqual([]);
    expect(fx.server.row(H, 'workouts', workout.id)?.capture_photos).toEqual([path]);
    expect((await nadjasData()).find((entry) => entry.id === workout.id)?.capturePhotos).toEqual([
      path,
    ]);
  });

  it('a training only queued on this device reaches the server before its pictures', async () => {
    await startEnrico();
    const started = startToday({ sportKey: 'strength', name: null });
    await addCaptureImage(started.id, image(3));
    const ids = captureImages(started.id).map((entry) => entry.id);
    await settled(storeCaptureImages(started.id, ids));
    expect(fx.server.row(H, 'workouts', started.id)?.capture_photos).toHaveLength(1);
  });

  it('a later save of the document keeps the stored pictures', async () => {
    await startEnrico();
    const workout = await training();
    await addCaptureImage(workout.id, image(3));
    await settled(
      storeCaptureImages(
        workout.id,
        captureImages(workout.id).map((entry) => entry.id),
      ),
    );
    changeTraining(workout.id, (current) => ({ ...current, note: 'locker' }));
    await fx.settle();
    expect(visible(workout.id)?.capturePhotos).toHaveLength(1);
    expect(fx.server.row(H, 'workouts', workout.id)?.capture_photos).toHaveLength(1);
  });

  it('a refused call deletes the upload and keeps the picture new on the device', async () => {
    await startEnrico();
    const workout = await training();
    await addCaptureImage(workout.id, image(3));
    const ids = captureImages(workout.id).map((entry) => entry.id);
    // Nadja deleted the training meanwhile.
    await fx.server.transport(NADJA).deleteWorkout(H, workout.id, new Date().toISOString());
    const error = await settled(storeCaptureImages(workout.id, ids));
    expect(error).toBeInstanceOf(Error);
    expect(captureImages(workout.id)).toHaveLength(1);
    const uploads = fx.calls.filter((call) => call.fn === 'uploadMedia');
    const removed = fx.calls.filter((call) => call.fn === 'removeMedia');
    expect(uploads).toHaveLength(1);
    expect(removed.flatMap((call) => call.args[0] as string[])).toContain(uploads[0]?.args[0]);
  });

  it('offline nothing is stored and the pictures stay new', async () => {
    await startEnrico();
    const workout = await training();
    await addCaptureImage(workout.id, image(3));
    fx.environment.setOnline(false);
    fx.clearCalls();
    const ids = captureImages(workout.id).map((entry) => entry.id);
    await expect(storeCaptureImages(workout.id, ids)).rejects.toBeInstanceOf(OfflineError);
    expect(fx.calls).toEqual([]);
    expect(captureImages(workout.id)).toHaveLength(1);
  });
});

describe('add_workout_capture_photos in the fake server (AC-036)', () => {
  async function stored(): Promise<Workout> {
    await startEnrico();
    return training();
  }
  const path = (workoutId: string, household = H) =>
    `${household}/workouts/${workoutId}/${crypto.randomUUID()}.jpg`;

  it('appends once each and returns the list', async () => {
    const workout = await stored();
    const wire = fx.server.transport(ENRICO);
    const first = path(workout.id);
    await expect(wire.addWorkoutCapturePhotos(H, workout.id, [first])).resolves.toEqual([first]);
    await expect(wire.addWorkoutCapturePhotos(H, workout.id, [first])).resolves.toEqual([first]);
  });

  it('refuses another household, a path elsewhere, more than ten and an unknown training', async () => {
    const workout = await stored();
    const wire = fx.server.transport(ENRICO);
    await expect(
      wire.addWorkoutCapturePhotos(crypto.randomUUID(), workout.id, [path(workout.id)]),
    ).rejects.toMatchObject({ code: 'not_member' });
    await expect(
      wire.addWorkoutCapturePhotos(H, workout.id, [path(crypto.randomUUID())]),
    ).rejects.toBeInstanceOf(TransportError);
    await expect(
      wire.addWorkoutCapturePhotos(H, workout.id, [
        path(workout.id).replace(/\.jpg$/, '.thumb.jpg'),
      ]),
    ).rejects.toBeInstanceOf(TransportError);
    await expect(
      wire.addWorkoutCapturePhotos(
        H,
        workout.id,
        Array.from({ length: 11 }, () => path(workout.id)),
      ),
    ).rejects.toBeInstanceOf(TransportError);
    await expect(
      wire.addWorkoutCapturePhotos(H, crypto.randomUUID(), [path(workout.id)]),
    ).rejects.toMatchObject({ code: 'row_not_found' });
  });
});

describe('Mitschrift for a person (spec 0151, REQ-005)', () => {
  const lines = (text: string, exercises: Workout['exercises'] = []) =>
    readCaptureLocally(captureLines(text), getData().exercises, exercises, {
      form: 'exercises',
      sportKey: 'strength',
    }).reading;

  it('AC-019: my lines into mine, Nadja’s into hers in the group; „Rückgängig“ takes back both', async () => {
    seedCatalog();
    await startEnrico();
    const mine = await training('Kniebeuge 1x8 50\nNadja: Kniebeuge 1x8 30');
    const hers = addTrainingPartner(mine.id, NADJA);
    await fx.settle();
    fx.environment.setOnline(false);
    const result = enterCaptureParts(
      mine.id,
      [
        { memberId: ENRICO, reading: lines('Kniebeuge 1x8 50') },
        { memberId: NADJA, reading: lines('Kniebeuge 1x8 30') },
      ],
      null,
    );
    expect(
      result?.entered.map((part) => [part.memberId, part.workoutId, part.entered.sets]),
    ).toEqual([
      [ENRICO, mine.id, 1],
      [NADJA, hers.id, 1],
    ]);
    expect(visible(mine.id)?.capture).toBeNull();
    expect(visible(mine.id)?.exercises[0]?.sets.map((set) => set.weightKg)).toEqual([50]);
    expect(visible(hers.id)?.exercises[0]?.sets.map((set) => set.weightKg)).toEqual([30]);
    expect(visible(hers.id)?.exercises[0]?.sets[0]?.doneAt).toBeTruthy();
    result!.undo();
    expect(visible(mine.id)?.exercises).toEqual([]);
    expect(visible(mine.id)?.capture).toBe('Kniebeuge 1x8 50\nNadja: Kniebeuge 1x8 30');
    expect(visible(hers.id)?.exercises).toEqual([]);
    fx.environment.setOnline(true);
    await fx.settle();
    expect(fx.server.row(H, 'workouts', hers.id)?.exercises).toEqual([]);
  });

  it('AC-021: Nadja without a training in the group gets one with only her lines; „Rückgängig“ deletes it', async () => {
    seedCatalog();
    await startEnrico();
    const mine = await training('Nadja: Kniebeuge 1x8 30');
    const count = getData().workouts.length;
    const result = enterCaptureParts(
      mine.id,
      [{ memberId: NADJA, reading: lines('Kniebeuge 1x8 30') }],
      null,
    );
    const hers = visible(result!.entered[0]!.workoutId)!;
    expect(hers).toMatchObject({ memberId: NADJA, date: mine.date, groupId: mine.id });
    expect(hers.exercises.map((exercise) => [exercise.name, exercise.sets.length])).toEqual([
      ['Kniebeuge', 1],
    ]);
    expect(getData().workouts).toHaveLength(count + 1);
    // The target took no sets, but its text left the field.
    expect(visible(mine.id)?.capture).toBeNull();
    expect(groupPartners(visible(mine.id)!, getData().workouts).map((w) => w.id)).toEqual([
      hers.id,
    ]);
    result!.undo();
    expect(visible(hers.id)).toBeUndefined();
    expect(visible(mine.id)?.capture).toBe('Nadja: Kniebeuge 1x8 30');
    await fx.settle();
    expect(fx.server.row(H, 'workouts', hers.id)).toBeUndefined();
  });

  it('AC-021: her training of the day of the same Sportart is linked, not a new one; her draft stays', async () => {
    seedCatalog();
    await startEnrico();
    const mine = await training();
    // Her run of the day is not it; her Kraft training is.
    planTraining({ sportKey: 'running', name: null, date: mine.date, memberId: NADJA });
    const plan = planTraining({
      sportKey: 'strength',
      name: null,
      date: mine.date,
      memberId: NADJA,
    });
    changeTraining(plan.id, (workout) => ({ ...workout, capture: 'ihr Entwurf' }));
    await fx.settle();
    const result = enterCaptureParts(
      mine.id,
      [{ memberId: NADJA, reading: lines('Kniebeuge 1x8 30') }],
      null,
    );
    expect(result!.entered[0]!.workoutId).toBe(plan.id);
    expect(visible(plan.id)?.capture).toBe('ihr Entwurf');
  });

  it('a person outside the household: refused before anything is written', async () => {
    seedCatalog();
    await startEnrico();
    const mine = await training('Kniebeuge 1x8 50');
    const before = visible(mine.id);
    const count = getData().workouts.length;
    expect(() =>
      enterCaptureParts(
        mine.id,
        [
          { memberId: ENRICO, reading: lines('Kniebeuge 1x8 50') },
          { memberId: uuid(99), reading: lines('Kniebeuge 1x8 30') },
        ],
        null,
      ),
    ).toThrow('Diese Person gehört nicht zum Haushalt.');
    expect(visible(mine.id)).toEqual(before);
    expect(getData().workouts).toHaveLength(count);
  });

  it('nothing read for anybody changes nothing', async () => {
    await startEnrico();
    const mine = await training('Nadja: Schulter zwickt');
    const count = getData().workouts.length;
    expect(
      enterCaptureParts(
        mine.id,
        [{ memberId: NADJA, reading: lines('') }],
        'Nadja: Schulter zwickt',
      ),
    ).toBeUndefined();
    expect(getData().workouts).toHaveLength(count);
  });
});
