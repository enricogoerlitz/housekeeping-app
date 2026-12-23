// „Eintragen“ aus der Mitschrift (spec 0135). New pictures stay on this device (its storage, deleted
// at sign-out) until the AI read them; the AI gets the unread lines and the pictures in one call
// (ai-workout-capture, online only); what was read goes straight into the training as one new state
// of the document through the offline queue (spec 0149), „Rückgängig“ puts it back; online a new
// exercise also goes into the catalogue. Each read picture is then stored only as its small version
// (480 px) at the training through add_workout_capture_photos.
import {
  applyCaptureReading,
  captureEnteredText,
  exerciseLogType,
  groupPartners,
  partnerElsewhereText,
  sportType,
  undoCapture,
  WORKOUT_CAPTURE_LIMITS,
  WORKOUT_CAPTURE_PHOTOS_MAX,
  type CaptureEntered,
  type CaptureReading,
  type Id,
  type Workout,
  type WorkoutCaptureReply,
} from '@housekeeping/core';
import { useSyncExternalStore } from 'react';
import { z } from 'zod';

import { AiError, AI_FAILED_MESSAGE, aiCall } from './ai';
import { jpegDataUrl } from './ai-recipes';
import { deviceSession, householdCall, pullQuietly, type DeviceSession } from './backend';
import { addTrainingPartner } from './commands-together';
import { changeTraining } from './commands-training';
import { deleteWorkout } from './commands-workouts';
import { createExercise } from './commands-sport-catalog';
import { CAPTURE_IMAGES_KEY } from './media-cache';
import { preparePhoto, removeQuietly, uploadPhoto } from './photos-remote';
import { getData, getState, isOffline, newId, nowISO, OfflineError } from './store';

export { CAPTURE_IMAGES_KEY };

export const CAPTURE_IMAGES_FULL_MESSAGE = 'Höchstens 4 neue Bilder auf einmal';
const CAPTURE_PHOTOS_FULL_MESSAGE = 'Ein Training hat höchstens 10 Bilder';
const CAPTURE_IMAGES_NOT_STORED_MESSAGE =
  'Die Bilder ließen sich nicht speichern. Sie bleiben neu – bitte später noch einmal eintragen.';

/** Entscheidung 13: what goes to the AI; Entscheidung 12: what is stored (like a preview). */
const LARGE_SIDE = 1600;
const SMALL_SIDE = 480;
const SMALL_QUALITY = 0.72;

/** A new picture of the Mitschrift: `large` for the AI, `small` to be stored after reading. */
export interface CaptureImage {
  id: string;
  large: Blob;
  small: Blob;
}

// ---------- new pictures on this device ----------

const StoredImagesSchema = z.record(
  z.string(),
  z.array(
    z.object({
      id: z.string(),
      large: z.instanceof(ArrayBuffer),
      small: z.instanceof(ArrayBuffer),
    }),
  ),
);

const EMPTY: CaptureImage[] = [];
let loaded: { epoch: number; images: Record<Id, CaptureImage[]> } | undefined;
let loading: { epoch: number; done: Promise<void> } | undefined;
let writing: Promise<void> = Promise.resolve();
const listeners = new Set<() => void>();

function notify(): void {
  for (const listener of listeners) listener();
}

const jpeg = (bytes: ArrayBuffer) => new Blob([bytes], { type: 'image/jpeg' });

async function read(session: DeviceSession): Promise<void> {
  let images: Record<Id, CaptureImage[]> = {};
  try {
    const stored = StoredImagesSchema.safeParse(await session.storage.get(CAPTURE_IMAGES_KEY));
    if (stored.success) {
      images = Object.fromEntries(
        Object.entries(stored.data).map(([workoutId, list]) => [
          workoutId,
          list.map((entry) => ({
            id: entry.id,
            large: jpeg(entry.large),
            small: jpeg(entry.small),
          })),
        ]),
      );
    }
  } catch (error) {
    console.warn(`Reading new pictures failed: ${error instanceof Error ? error.name : 'unknown'}`);
  }
  if (deviceSession() !== session) return;
  loaded = { epoch: session.epoch, images };
  notify();
}

/** Reads the new pictures of this device once per session; the hook does it by itself. */
export function loadCaptureImages(): Promise<void> {
  const session = deviceSession();
  if (!session) return Promise.resolve();
  if (loaded?.epoch === session.epoch) return Promise.resolve();
  if (loading?.epoch !== session.epoch) loading = { epoch: session.epoch, done: read(session) };
  return loading.done;
}

function current(): Record<Id, CaptureImage[]> | undefined {
  const session = deviceSession();
  return session && loaded?.epoch === session.epoch ? loaded.images : undefined;
}

/** The new pictures of a training on this device (empty until loaded). */
export function captureImages(workoutId: Id): CaptureImage[] {
  return current()?.[workoutId] ?? EMPTY;
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  void loadCaptureImages();
  return () => listeners.delete(listener);
}

/** REQ-006: the new pictures of a training as tiles over the Mitschrift. */
export function useCaptureImages(workoutId: Id | undefined): CaptureImage[] {
  const select = () => (workoutId ? captureImages(workoutId) : EMPTY);
  return useSyncExternalStore(subscribe, select, select);
}

/** Changes the pictures of one training and writes all of them to the device storage. */
async function change(workoutId: Id, update: (images: CaptureImage[]) => CaptureImage[]) {
  await loadCaptureImages();
  const session = deviceSession();
  const images = current();
  if (!session || !images) throw new Error('Du bist nicht angemeldet.');
  const next = update(images[workoutId] ?? EMPTY);
  const all = { ...images };
  if (next.length > 0) all[workoutId] = next;
  else delete all[workoutId];
  loaded = { epoch: session.epoch, images: all };
  notify();
  const write = async () => {
    if (deviceSession() !== session) return;
    const entries = await Promise.all(
      Object.entries(all).map(
        async ([id, list]) =>
          [
            id,
            await Promise.all(
              list.map(async (image) => ({
                id: image.id,
                large: await image.large.arrayBuffer(),
                small: await image.small.arrayBuffer(),
              })),
            ),
          ] as const,
      ),
    );
    if (deviceSession() !== session) return;
    await session.storage.setMany([[CAPTURE_IMAGES_KEY, Object.fromEntries(entries)]]);
  };
  writing = writing.then(write, write);
  await writing;
}

/**
 * Web only: a chosen file as the picture for the AI (1 600 px) and the one stored after reading
 * (480 px), both JPEG without metadata. Throws PHOTO_UNUSABLE_MESSAGE (AC-027).
 */
export async function prepareCaptureImage(file: Blob): Promise<Omit<CaptureImage, 'id'>> {
  const large = await preparePhoto(file, LARGE_SIDE);
  const small = await preparePhoto(large, SMALL_SIDE, SMALL_QUALITY);
  return { large, small };
}

/** AC-024, AC-026: a new picture at a training; at most 4 new, at most 10 with the stored ones. */
export async function addCaptureImage(
  workoutId: Id,
  image: Omit<CaptureImage, 'id'>,
): Promise<void> {
  const stored = getData().workouts.find((workout) => workout.id === workoutId)?.capturePhotos;
  await change(workoutId, (images) => {
    if (images.length >= WORKOUT_CAPTURE_LIMITS.photos) {
      throw new Error(CAPTURE_IMAGES_FULL_MESSAGE);
    }
    if ((stored?.length ?? 0) + images.length >= WORKOUT_CAPTURE_PHOTOS_MAX) {
      throw new Error(CAPTURE_PHOTOS_FULL_MESSAGE);
    }
    return [...images, { id: newId(), ...image }];
  });
}

/** „×“ on a new picture. */
export function removeCaptureImage(workoutId: Id, imageId: string): Promise<void> {
  return change(workoutId, (images) => images.filter((image) => image.id !== imageId));
}

// ---------- the AI ----------

function trainingOf(workoutId: Id): Workout {
  const workout = getData().workouts.find((candidate) => candidate.id === workoutId);
  if (!workout) throw new Error('Training nicht gefunden');
  return workout;
}

/**
 * AC-020 – AC-022: the AI's reading of the unread lines and the chosen new pictures. Throws
 * OfflineError (nothing is sent) or AiError with „Das hat gerade nicht geklappt …“.
 */
export async function readCaptureAsync(
  workoutId: Id,
  lines: readonly string[],
  imageIds: readonly string[],
): Promise<WorkoutCaptureReply> {
  const workout = trainingOf(workoutId);
  const images = captureImages(workoutId).filter((image) => imageIds.includes(image.id));
  const photos = await Promise.all(images.map((image) => jpegDataUrl(image.large)));
  const exercises = [...new Set(workout.exercises.map((exercise) => exercise.name))].slice(
    0,
    WORKOUT_CAPTURE_LIMITS.exercises,
  );
  try {
    return await aiCall((transport) =>
      transport.aiWorkoutCapture({
        householdId: workout.householdId,
        sportKey: workout.sportKey,
        sportName: sportType(workout.sportKey).name,
        text: lines.join('\n'),
        photos,
        exercises,
        // Spec 0232, REQ-004: this app reads Routen, Abschnitte and the duration.
        routesAndLaps: true,
      }),
    );
  } catch (error) {
    if (error instanceof AiError && error.reason !== 'unauthorized') {
      throw new AiError(error.reason, AI_FAILED_MESSAGE);
    }
    throw error;
  }
}

// ---------- entering it ----------

/**
 * Online: „anlegen“ puts the exercise into the catalogue too, the training names it; a name that
 * cannot go there (taken meanwhile, too long) stays only in the training (spec 0132, Entscheidung 10).
 */
function createChosen(reading: CaptureReading): CaptureReading {
  const made = new Map<string, Id>();
  const exercises = reading.exercises.map((exercise) => {
    const { choice } = exercise;
    if (!choice.create || exercise.sets.length === 0) return exercise;
    const key = choice.name.toLocaleLowerCase('de');
    let id = made.get(key);
    if (!id) {
      try {
        id = createExercise({
          name: choice.name,
          logType: exerciseLogType({ logType: choice.logType }),
          bodyParts: [],
          aliases: [],
        });
        made.set(key, id);
      } catch {
        return exercise;
      }
    }
    return { ...exercise, choice: { exerciseId: id, name: choice.name, logType: choice.logType } };
  });
  return { ...reading, exercises };
}

/** What one „Eintragen“ did, and the training before it for „Rückgängig“. */
export interface EnteredCapture {
  before: Workout;
  entered: CaptureEntered;
}

/**
 * Spec 0149, REQ-002: „Eintragen“ writes what was read straight into the training as one change
 * through the offline queue, offline too; `rest` (the lines still waiting for the AI) stays as the
 * Mitschrift. Undefined when nothing was entered: then nothing changes.
 */
export function enterCapture(
  workoutId: Id,
  reading: CaptureReading,
  /** The Mitschrift afterwards; undefined keeps it (spec 0151: another person's training). */
  rest: string | null | undefined,
): EnteredCapture | undefined {
  const before = getData().workouts.find((workout) => workout.id === workoutId);
  if (!before) return undefined;
  const now = nowISO();
  const today = getState().today;
  // Nothing goes into the catalogue before it is clear that something is entered.
  const probe = applyCaptureReading(before, reading, { newId, now, today, rest });
  if (captureEnteredText(probe.entered) === undefined) return undefined;
  const chosen = isOffline() ? reading : createChosen(reading);
  let entered = probe.entered;
  changeTraining(workoutId, (workout) => {
    const result = applyCaptureReading(workout, chosen, { newId, now, today, rest });
    entered = result.entered;
    return result.workout;
  });
  return { before, entered };
}

/** Spec 0151: what was read for one person of a shared training. */
export interface CaptureEntry {
  memberId: Id;
  reading: CaptureReading;
}

/** What one „Eintragen“ did for several people, and its „Rückgängig“. */
export interface EnteredCaptureParts {
  entered: { memberId: Id; workoutId: Id; entered: CaptureEntered }[];
  undo: () => void;
}

/**
 * Spec 0151, REQ-005: „Eintragen“ in a shared training. Each person's reading goes into her
 * training of the group of `targetId`; a person without one gets one in the group with only what
 * is entered (or her training of the day of the Sportart is linked, AC-021). `rest` becomes the
 * Mitschrift of the target; another training's Mitschrift stays. Undefined when nothing was read
 * for anybody: then nothing changes. „Rückgängig“ takes back every training and deletes one made
 * here. Offline too.
 */
export function enterCaptureParts(
  targetId: Id,
  entries: readonly CaptureEntry[],
  rest: string | null,
): EnteredCaptureParts | undefined {
  const target = getData().workouts.find((workout) => workout.id === targetId);
  if (!target) return undefined;
  const group = [target, ...groupPartners(target, getData().workouts)];
  const now = nowISO();
  const today = getState().today;
  const wanted = entries.filter((entry) => {
    const own = group.find((workout) => workout.memberId === entry.memberId);
    const probe = applyCaptureReading(own ?? { ...target, exercises: [] }, entry.reading, {
      newId,
      now,
      today,
    });
    return captureEnteredText(probe.entered) !== undefined;
  });
  if (wanted.length === 0) return undefined;
  // Every person checked before anything is written, so a refusal stops nothing halfway.
  const members = getData().household.memberIds;
  if (wanted.some((entry) => !members.includes(entry.memberId))) {
    throw new Error('Diese Person gehört nicht zum Haushalt.');
  }
  // Spec 0230, AC-025: her part of the group on another day is not this training: there it would
  // land as a plan, or done on a day she did not mean.
  const elsewhere = group.find(
    (workout) =>
      workout.date !== target.date && wanted.some((entry) => entry.memberId === workout.memberId),
  );
  if (elsewhere) {
    const name = getState().members.find((member) => member.id === elsewhere.memberId)?.name ?? '';
    const text = partnerElsewhereText(name.split(' ')[0] ?? '', elsewhere.date, today);
    throw new Error(`${text} – trag es dort ein`);
  }
  const undos: (() => void)[] = [];
  const entered: EnteredCaptureParts['entered'] = [];
  let targetDone = false;
  for (const entry of wanted) {
    let workoutId = group.find((workout) => workout.memberId === entry.memberId)?.id;
    let made = false;
    if (workoutId === undefined) {
      const known = new Set(getData().workouts.map((workout) => workout.id));
      workoutId = addTrainingPartner(targetId, entry.memberId, { withExercises: false }).id;
      made = !known.has(workoutId);
    }
    const id = workoutId;
    const isTarget = id === targetId;
    const result = enterCapture(id, entry.reading, isTarget ? rest : undefined);
    if (!result) continue;
    targetDone ||= isTarget;
    // A training made here goes as a whole; any other gets back what entering changed.
    undos.push(made ? () => deleteWorkout(id) : () => undoEnteredCapture(id, result.before));
    entered.push({ memberId: entry.memberId, workoutId: id, entered: result.entered });
  }
  if (!targetDone) {
    const before = target.capture;
    const after = rest?.trim() ? rest : null;
    if (after !== before) {
      changeTraining(targetId, (workout) => ({ ...workout, capture: after }));
      undos.push(() => changeTraining(targetId, (workout) => ({ ...workout, capture: before })));
    }
  }
  return {
    entered,
    undo: () => {
      for (const undo of undos.reverse()) undo();
    },
  };
}

/** Spec 0149, AC-004: „Rückgängig“ puts back what entering changed, the text included. */
export function undoEnteredCapture(workoutId: Id, before: Workout): void {
  changeTraining(workoutId, (workout) => undoCapture(workout, before));
}

/**
 * AC-025: after „Eintragen“ each read picture is stored as its small version at the training and
 * is no longer new. The training reaches the server first; a refused call deletes the uploads and
 * the pictures stay new (CAPTURE_IMAGES_NOT_STORED_MESSAGE).
 */
export async function storeCaptureImages(
  workoutId: Id,
  imageIds: readonly string[],
): Promise<void> {
  if (isOffline()) throw new OfflineError();
  await loadCaptureImages();
  const images = captureImages(workoutId).filter((image) => imageIds.includes(image.id));
  if (images.length === 0) return;
  const householdId = getData().workouts.find((workout) => workout.id === workoutId)?.householdId;
  if (householdId === undefined) return;
  await pullQuietly();
  const paths: string[] = [];
  try {
    for (const image of images) {
      paths.push(
        await uploadPhoto(householdId, 'workouts', workoutId, image.small, { preview: false }),
      );
    }
    await householdCall((transport) =>
      transport.addWorkoutCapturePhotos(householdId, workoutId, paths),
    );
  } catch (error) {
    for (const path of paths) await removeQuietly(path);
    throw error instanceof OfflineError ? error : new Error(CAPTURE_IMAGES_NOT_STORED_MESSAGE);
  }
  const stored = new Set(images.map((image) => image.id));
  await change(workoutId, (list) => list.filter((image) => !stored.has(image.id)));
}
