// „Eintragen“ aus der Mitschrift (spec 0135). New pictures stay on this device (its storage, deleted
// at sign-out) until the AI read them; the AI gets the unread lines and the pictures in one call
// (ai-workout-capture, online only); the proposal goes into the training as one new state of the
// document through the offline queue; online a new exercise also goes into the catalogue and a
// chosen „Meintest du“ learns the word. Each read picture is then stored only as its small version
// (480 px) at the training through add_workout_capture_photos.
import {
  aliasesToLearn,
  applyCaptureProposal,
  exerciseLogType,
  sportType,
  WORKOUT_CAPTURE_LIMITS,
  WORKOUT_CAPTURE_PHOTOS_MAX,
  type CaptureProposal,
  type Id,
  type Workout,
  type WorkoutCaptureReply,
} from '@housekeeping/core';
import { useSyncExternalStore } from 'react';
import { z } from 'zod';

import { AiError, AI_FAILED_MESSAGE, aiCall } from './ai';
import { jpegDataUrl } from './ai-recipes';
import { deviceSession, householdCall, pullQuietly, type DeviceSession } from './backend';
import { changeTraining } from './commands-training';
import { createExercise, updateExercise } from './commands-sport-catalog';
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

const hasChosen = (proposal: CaptureProposal) =>
  proposal.lines.length > 0 ||
  proposal.photos > 0 ||
  proposal.exercises.some((exercise) => exercise.sets.some((set) => set.chosen)) ||
  proposal.routes?.some((route) => route.chosen) === true ||
  proposal.training?.durationChosen === true ||
  proposal.training?.noteChosen === true ||
  (proposal.training?.track !== undefined && proposal.training.trackChosen === true);

/**
 * Online: „anlegen“ puts the exercise into the catalogue too, the training names it; a name that
 * cannot go there (taken meanwhile, too long) stays only in the training (spec 0132, Entscheidung 10).
 */
function createChosen(proposal: CaptureProposal): CaptureProposal {
  const made = new Map<string, Id>();
  const exercises = proposal.exercises.map((exercise) => {
    const { choice } = exercise;
    if (!choice.create || !exercise.sets.some((set) => set.chosen)) return exercise;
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
  return { ...proposal, exercises };
}

/** AC-011, Entscheidung 8: online only; a word that cannot be learned is left out. */
function learnAliases(proposal: CaptureProposal): void {
  for (const { exerciseId, alias } of aliasesToLearn(proposal, getData().exercises)) {
    const exercise = getData().exercises.find((candidate) => candidate.id === exerciseId);
    if (!exercise) continue;
    try {
      updateExercise(exerciseId, { aliases: [...exercise.aliases, alias] });
    } catch {
      // The training gets the sets all the same.
    }
  }
}

/**
 * AC-017, AC-018: „Eintragen“ in the sheet. The chosen sets go ticked into the training and the
 * read lines get „✓“, offline too; undefined when there is nothing to enter.
 */
export function enterCapture(workoutId: Id, proposal: CaptureProposal): Workout | undefined {
  if (!hasChosen(proposal)) return undefined;
  let chosen = proposal;
  if (!isOffline()) {
    learnAliases(proposal);
    chosen = createChosen(proposal);
  }
  const now = nowISO();
  const today = getState().today;
  return changeTraining(workoutId, (workout) =>
    applyCaptureProposal(workout, chosen, { newId, now, today }),
  );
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
