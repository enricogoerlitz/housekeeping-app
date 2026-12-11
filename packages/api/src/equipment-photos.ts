// "Gerät per Foto" and the Gerätebild (spec 0134). Recognising sends the photo (1024 px) with the
// household to ai-equipment and stores nothing. Taking a photo for a device uploads it as the
// Ausgangsfoto into `<household>/equipment/<device>/`, lets ai-image make the Gerätebild from it
// (fixed prompt, one picture), uploads that too and sets both paths in one set_equipment_photos
// call; the files the call replaced are deleted afterwards, a refused call deletes the new uploads.
// Online only.
import type { EquipmentRecognitionReply, Id } from '@housekeeping/core';
import { useSyncExternalStore } from 'react';

import { AiError, aiCall } from './ai';
import { generateImagesAsync, jpegDataUrl } from './ai-recipes';
import { householdCall, pullQuietly, WRITE_REJECTED_MESSAGE } from './backend';
import { loadPhoto, removeQuietly, uploadPhoto } from './photos-remote';
import { getData, getState, isOffline, OfflineError } from './store';
import type { EquipmentPhotoPaths } from './transport';

export const EQUIPMENT_IMAGE_FAILED_MESSAGE =
  'Das Gerätebild ließ sich nicht erzeugen. In „Gerät bearbeiten“ geht „Neu erzeugen“.';
const EQUIPMENT_SOURCE_MISSING_MESSAGE =
  'Das Ausgangsfoto ließ sich nicht laden. Nimm ein neues Foto auf.';
/** AC-005: whatever kept the AI from answering, the sheet offers "Nochmal". */
export const EQUIPMENT_AI_UNAVAILABLE_MESSAGE =
  'Die KI ist gerade nicht erreichbar. Bitte gleich noch einmal versuchen.';
/** "Neu erzeugen" found another photo at the device when its image was ready. */
export const EQUIPMENT_CHANGED_MESSAGE =
  'Das Gerät hat inzwischen ein anderes Foto. Bitte noch einmal versuchen.';
const NOT_FOUND = 'Gerät nicht gefunden';

/** The image AI made no Gerätebild (AC-013); the Ausgangsfoto is stored all the same. */
export class EquipmentImageError extends Error {
  constructor() {
    super(EQUIPMENT_IMAGE_FAILED_MESSAGE);
    this.name = 'EquipmentImageError';
  }
}

// ---------- "Bild entsteht …" per device (this device only) ----------

const pending = new Set<Id>();
const listeners = new Set<() => void>();

function setPending(equipmentId: Id, on: boolean): void {
  if (on) pending.add(equipmentId);
  else pending.delete(equipmentId);
  for (const listener of listeners) listener();
}

function subscribePending(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Whether this device is making the device's Gerätebild right now. */
export function isEquipmentImagePending(equipmentId: Id): boolean {
  return pending.has(equipmentId);
}

/** "Bild entsteht …" on the tile and in "Gerät bearbeiten". */
export function useEquipmentImagePending(equipmentId: Id | undefined): boolean {
  const read = () => (equipmentId ? pending.has(equipmentId) : false);
  return useSyncExternalStore(subscribePending, read, read);
}

async function whilePending<T>(equipmentId: Id, work: () => Promise<T>): Promise<T> {
  setPending(equipmentId, true);
  try {
    return await work();
  } finally {
    setPending(equipmentId, false);
  }
}

// ---------- helpers ----------

function deviceOf(equipmentId: Id) {
  const device = getData().equipment.find((candidate) => candidate.id === equipmentId);
  if (!device) throw new Error(NOT_FOUND);
  return device;
}

/** One Gerätebild from the template; EquipmentImageError when the AI made none. */
async function generate(name: string, template: Blob): Promise<Blob> {
  let images: Blob[];
  try {
    ({ images } = await generateImagesAsync({
      prompt: name,
      styles: [],
      image: template,
      context: { kind: 'equipment', title: name },
      count: 1,
    }));
  } catch (error) {
    if (error instanceof OfflineError) throw error;
    throw new EquipmentImageError();
  }
  const image = images[0];
  if (!image) throw new EquipmentImageError();
  return image;
}

/**
 * Sets both paths; on a refusal the new uploads go again (WRITE_REJECTED_MESSAGE). Returns the
 * paths the device had before.
 */
async function save(
  householdId: Id,
  equipmentId: Id,
  paths: { image?: string; source?: string },
  uploaded: readonly string[],
): Promise<EquipmentPhotoPaths> {
  try {
    return await householdCall((transport) =>
      transport.setEquipmentPhotos(
        householdId,
        equipmentId,
        paths.image ?? null,
        paths.source ?? null,
      ),
    );
  } catch (error) {
    for (const path of uploaded) await removeQuietly(path);
    throw error instanceof OfflineError ? error : new Error(WRITE_REJECTED_MESSAGE);
  }
}

/** Deletes the files the call replaced; the server took the change, so nothing names them. */
async function dropReplaced(
  previous: EquipmentPhotoPaths,
  kept: { image?: string; source?: string },
): Promise<void> {
  for (const path of [previous.image_path, previous.source_photo_path]) {
    if (path && path !== kept.image && path !== kept.source) await removeQuietly(path);
  }
}

// ---------- commands ----------

/**
 * AC-001 – AC-005: the AI's suggestions for a photo (a JPEG from preparePhoto, 1024 px). Throws
 * AiError or OfflineError (nothing is sent).
 */
export async function recognizeEquipmentAsync(photo: Blob): Promise<EquipmentRecognitionReply> {
  const householdId = getState().activeHouseholdId;
  const data = await jpegDataUrl(photo);
  try {
    return await aiCall((transport) => transport.aiEquipment({ householdId, photo: data }));
  } catch (error) {
    if (error instanceof AiError) throw new AiError(error.reason, EQUIPMENT_AI_UNAVAILABLE_MESSAGE);
    throw error;
  }
}

/**
 * "Neues Foto" (REQ-003): `source` (1600 px) becomes the Ausgangsfoto, the Gerätebild is made from
 * `template` (1024 px); both replace what the device had. When the image AI fails the Ausgangsfoto
 * is stored with the device's current image and EquipmentImageError is thrown (AC-013).
 */
export async function setEquipmentPhoto(
  equipmentId: Id,
  source: Blob,
  template: Blob,
): Promise<void> {
  if (isOffline()) throw new OfflineError();
  const device = deviceOf(equipmentId);
  const householdId = getState().activeHouseholdId;
  await whilePending(equipmentId, async () => {
    const sourcePath = await uploadPhoto(householdId, 'equipment', equipmentId, source);
    let imagePath: string | undefined;
    let failure: EquipmentImageError | undefined;
    try {
      const image = await generate(device.name, template);
      imagePath = await uploadPhoto(householdId, 'equipment', equipmentId, image);
    } catch (error) {
      if (!(error instanceof EquipmentImageError)) {
        await removeQuietly(sourcePath);
        throw error;
      }
      failure = error;
    }
    // Without a new image the current one stays: read after the newest state, as another
    // member may have changed it while the AI worked.
    if (!imagePath) await pullQuietly();
    const kept = { image: imagePath ?? deviceOf(equipmentId).imagePath, source: sourcePath };
    const uploaded = imagePath ? [sourcePath, imagePath] : [sourcePath];
    const previous = await save(householdId, equipmentId, kept, uploaded);
    await dropReplaced(previous, kept);
    if (failure) throw failure;
  });
}

/**
 * "Zum Gerät" with a photo (AC-009, AC-010): a device without a Gerätebild gets the photo and its
 * image ('created'); one that has an image keeps it and nothing is stored ('kept').
 */
export async function adoptEquipmentPhoto(
  equipmentId: Id,
  source: Blob,
  template: Blob,
): Promise<'created' | 'kept'> {
  if (isOffline()) throw new OfflineError();
  if (deviceOf(equipmentId).imagePath) return 'kept';
  await setEquipmentPhoto(equipmentId, source, template);
  return 'created';
}

/** "Neu erzeugen" (AC-011): a new Gerätebild from the stored Ausgangsfoto; the old one goes. */
export async function regenerateEquipmentImage(equipmentId: Id): Promise<void> {
  if (isOffline()) throw new OfflineError();
  const device = deviceOf(equipmentId);
  const source = device.sourcePhotoPath;
  if (!source) throw new Error(EQUIPMENT_SOURCE_MISSING_MESSAGE);
  const householdId = getState().activeHouseholdId;
  await whilePending(equipmentId, async () => {
    const template = await loadPhoto(source, 'full');
    if (!template) throw new Error(EQUIPMENT_SOURCE_MISSING_MESSAGE);
    const image = await generate(device.name, template);
    const imagePath = await uploadPhoto(householdId, 'equipment', equipmentId, image);
    // The image took up to a minute: if another member set a new photo meanwhile, hers stays
    // (security check 0134). Narrows the race to the moment between this pull and the call.
    await pullQuietly();
    if (deviceOf(equipmentId).sourcePhotoPath !== source) {
      await removeQuietly(imagePath);
      throw new Error(EQUIPMENT_CHANGED_MESSAGE);
    }
    const kept = { image: imagePath, source };
    const previous = await save(householdId, equipmentId, kept, [imagePath]);
    await dropReplaced(previous, kept);
  });
}

/** "Bild entfernen" (AC-012, Entscheidung 7): both paths cleared, then both files deleted. */
export async function removeEquipmentImage(equipmentId: Id): Promise<void> {
  if (isOffline()) throw new OfflineError();
  const device = deviceOf(equipmentId);
  if (!device.imagePath && !device.sourcePhotoPath) return;
  const householdId = getState().activeHouseholdId;
  const previous = await save(householdId, equipmentId, {}, []);
  await dropReplaced(previous, {});
}
