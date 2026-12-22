// Own photos of activities and recipes (spec 0004, REQ-004). The photo is re-encoded in the
// browser (longest side 1600 px, JPEG): that drops the camera's metadata, location included, and
// the bytes are stripped once more to be sure. It is uploaded under a new name into the
// household's folder of the private bucket, then the row's photo_path is written (diff path),
// then the old file is deleted. A refused path deletes the new file again, so no file is left
// without a row. Deleting the old file can fail (offline in that moment): that file stays as an
// orphan, an accepted rest risk (plan.md).
//
// Display: photos are downloaded with the session (the bucket is private, never into the HTTP
// cache), checked (a JPEG of at most 1600 px: the bucket only checks the declared type), kept as
// bytes in the device storage next to the cache (bound to the user's session, cleared at sign-out,
// dropped with a household the user lost) and shown through blob: URLs. Offline only what is
// stored shows (AC-011). The store keeps up to 1 GB (spec 0071, REQ-002).
//
// Previews (spec 0071, REQ-001): next to every photo lies <uuid>.thumb.jpg of at most 480 px;
// lists and cards load only that. A photo without preview (older app) gets one from the first
// device that shows it: that device loads the photo once, scales it down and uploads the preview.
import type { Id } from '@housekeeping/core';
import { useEffect, useSyncExternalStore } from 'react';

import {
  deviceSession,
  hasPulledThisSession,
  isNetworkOffline,
  pullQuietly,
  onlineCall,
  WRITE_REJECTED_MESSAGE,
  type DeviceSession,
} from './backend';
import {
  evictMedia,
  MEDIA_INDEX_KEY,
  mediaHouseholdId,
  mediaKey,
  readMediaIndex,
  serially,
} from './media-cache';
import { useOffline } from './queries';
import {
  commitConfirmed,
  getData,
  getState,
  isOffline,
  OfflineError,
  peekState,
  updateData,
} from './store';
import { TransportError } from './transport';

export const PHOTO_UNUSABLE_MESSAGE = 'Dieses Bild können wir nicht verwenden';
export const PHOTO_FORBIDDEN_MESSAGE =
  'Das Foto ließ sich nicht speichern – dafür fehlt die Berechtigung';
export const PHOTO_UPLOAD_FAILED_MESSAGE =
  'Das Foto ließ sich gerade nicht hochladen – bitte noch einmal versuchen';
export const PHOTO_HOUSEHOLD_CHANGED_MESSAGE =
  'Das Foto wurde nicht gespeichert – du hast inzwischen den Haushalt gewechselt';

/** What a person may choose (AC-010); phone photos fit. */
const PHOTO_MAX_INPUT_BYTES = 15 * 1024 * 1024;
/** Longest side of the stored photo (AC-009). */
const PHOTO_MAX_SIDE = 1600;
const JPEG_QUALITY = 0.82;
/** Longest side and quality of a preview (spec 0071, REQ-001, decision 5): about 40–60 KB. */
const THUMB_MAX_SIDE = 480;
const THUMB_QUALITY = 0.72;
/** Photos kept on the device at most (spec 0071, REQ-002); the oldest photos go first beyond it. */
const MEDIA_BUDGET_BYTES = 1024 * 1024 * 1024;
/** Downloads at a time (spec 0071, REQ-002). */
const DOWNLOAD_SLOTS = 6;

const unusable = () => new Error(PHOTO_UNUSABLE_MESSAGE);

// ---------------------------------------------------------------------------------------------
// Preparing the chosen file (web)
// ---------------------------------------------------------------------------------------------

/** AC-010: an image of at most 15 MB, or "Dieses Bild können wir nicht verwenden". */
export function checkPhotoFile(file: Blob, maxBytes = PHOTO_MAX_INPUT_BYTES): void {
  if (!file.type.startsWith('image/') || file.size === 0 || file.size > maxBytes) {
    throw unusable();
  }
}

/** The size that fits into max × max, keeping the aspect ratio; never larger than the original. */
export function fitWithin(
  width: number,
  height: number,
  max = PHOTO_MAX_SIDE,
): { width: number; height: number } {
  const scale = Math.min(1, max / Math.max(width, height));
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

/** APP1 (Exif, XMP), APP13 (IPTC) and comments: where cameras and apps write location and names. */
const METADATA_MARKERS = new Set([0xe1, 0xed, 0xfe]);
const START_OF_SCAN = 0xda;

/**
 * The JPEG without its metadata segments; the image data is unchanged. Refuses bytes that are no
 * JPEG (PHOTO_UNUSABLE_MESSAGE).
 */
export function stripJpegMetadata(bytes: Uint8Array): Uint8Array<ArrayBuffer> {
  const at = (index: number) => bytes[index] ?? -1;
  if (at(0) !== 0xff || at(1) !== 0xd8) throw unusable();
  const parts: Uint8Array[] = [bytes.subarray(0, 2)];
  let offset = 2;
  for (;;) {
    if (at(offset) !== 0xff) throw unusable();
    const marker = at(offset + 1);
    if (marker === 0xff) {
      offset += 1; // fill byte before a marker
      continue;
    }
    if (marker === START_OF_SCAN) {
      parts.push(bytes.subarray(offset));
      break;
    }
    const length = (at(offset + 2) << 8) | at(offset + 3);
    const end = offset + 2 + length;
    if (at(offset + 3) < 0 || length < 2 || end > bytes.length) throw unusable();
    if (!METADATA_MARKERS.has(marker)) parts.push(bytes.subarray(offset, end));
    offset = end;
  }
  const out = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let position = 0;
  for (const part of parts) {
    out.set(part, position);
    position += part.length;
  }
  return out;
}

/**
 * Web only: the chosen file as the JPEG that gets stored — decoded (camera rotation applied),
 * drawn at most 1600 px (or `maxSide`: the AI gets 1280 or 1024 px, spec 0040; a preview 480 px)
 * on a canvas and encoded at quality 0.82 (or `quality`), metadata stripped. Throws
 * PHOTO_UNUSABLE_MESSAGE for a file that is no usable image (AC-010) or larger than `maxBytes`.
 */
export async function preparePhoto(
  file: Blob,
  maxSide = PHOTO_MAX_SIDE,
  quality = JPEG_QUALITY,
  maxBytes?: number,
): Promise<Blob> {
  checkPhotoFile(file, maxBytes);
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch {
    throw unusable();
  }
  try {
    const size = fitWithin(bitmap.width, bitmap.height, maxSide);
    const canvas = document.createElement('canvas');
    canvas.width = size.width;
    canvas.height = size.height;
    const context = canvas.getContext('2d');
    if (!context) throw unusable();
    context.drawImage(bitmap, 0, 0, size.width, size.height);
    const encoded = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, 'image/jpeg', quality),
    );
    if (!encoded || encoded.type !== 'image/jpeg') throw unusable();
    const bytes = stripJpegMetadata(new Uint8Array(await encoded.arrayBuffer()));
    return new Blob([bytes], { type: 'image/jpeg' });
  } finally {
    bitmap.close();
  }
}

/** A storage or network error as the German message the photo form shows. */
export function toPhotoError(error: unknown): Error {
  if (error instanceof OfflineError) return error;
  if (error instanceof TransportError) {
    if (error.code === 'too_large' || error.code === 'invalid_mime') return unusable();
    if (error.code === 'access_denied') return new Error(PHOTO_FORBIDDEN_MESSAGE);
  }
  return new Error(PHOTO_UPLOAD_FAILED_MESSAGE);
}

// ---------------------------------------------------------------------------------------------
// Photos on the device
// ---------------------------------------------------------------------------------------------

export type PhotoSize = 'full' | 'thumb';

/** The preview of a photo: <uuid>.thumb.jpg in the same folder (spec 0071, decision 4). */
export function thumbPath(path: string): string {
  return path.replace(/\.jpg$/, '.thumb.jpg');
}

const storagePath = (path: string, size: PhotoSize) => (size === 'thumb' ? thumbPath(path) : path);

/** The device budget: 1 GB, at most half of what the browser allows this origin. */
export function mediaBudgetFor(quota: number | undefined): number {
  if (!quota || !Number.isFinite(quota)) return MEDIA_BUDGET_BYTES;
  return Math.min(MEDIA_BUDGET_BYTES, Math.floor(quota / 2));
}

interface StorageManagerLike {
  estimate?: () => Promise<{ quota?: number }>;
  persist?: () => Promise<boolean>;
}

let budget: Promise<number> | undefined;
/**
 * Asks once per app start for persistent storage (the browser then does not clear it under
 * pressure) and how much it allows.
 */
function mediaBudget(): Promise<number> {
  budget ??= (async () => {
    const manager = (globalThis as { navigator?: { storage?: StorageManagerLike } }).navigator
      ?.storage;
    try {
      await manager?.persist?.();
      return mediaBudgetFor((await manager?.estimate?.())?.quota);
    } catch {
      return MEDIA_BUDGET_BYTES;
    }
  })();
  return budget;
}

interface StoredMedia {
  type: string;
  bytes: ArrayBuffer;
}

function isStoredMedia(value: unknown): value is StoredMedia {
  return (
    typeof value === 'object' &&
    value !== null &&
    typeof (value as StoredMedia).type === 'string' &&
    (value as StoredMedia).bytes instanceof ArrayBuffer
  );
}

/** Still the signed-in session that began the work (not signed out, no other user since). */
function isCurrent(session: DeviceSession): boolean {
  return !session.signal.aborted && deviceSession()?.epoch === session.epoch;
}

/**
 * Keeps a photo on the device, unless the session ended meanwhile (its storage is cleared or
 * belongs to the next user). A full or broken storage only costs the offline copy, never the
 * action.
 */
function rememberMedia(path: string, photo: Blob, session: DeviceSession): Promise<void> {
  const { storage } = session;
  return serially(async () => {
    const bytes = await photo.arrayBuffer();
    const index = readMediaIndex(await storage.get(MEDIA_INDEX_KEY)).filter(
      (entry) => entry.path !== path,
    );
    index.push({ path, size: bytes.byteLength, at: Date.now() });
    const { kept, dropped } = evictMedia(
      index,
      await mediaBudget(),
      new Set(Object.keys(peekState()?.households ?? {})),
    );
    if (!isCurrent(session)) return;
    const stored: StoredMedia = { type: 'image/jpeg', bytes };
    await storage.setMany([
      [mediaKey(path), stored],
      [MEDIA_INDEX_KEY, kept],
    ]);
    if (dropped.length > 0) await storage.del(dropped.map(mediaKey));
  }).catch((error: unknown) => {
    console.warn(`Storing a photo failed: ${error instanceof Error ? error.name : 'unknown'}`);
  });
}

function forgetMedia(paths: readonly string[], session: DeviceSession): Promise<void> {
  const { storage } = session;
  return serially(async () => {
    const index = readMediaIndex(await storage.get(MEDIA_INDEX_KEY)).filter(
      (entry) => !paths.includes(entry.path),
    );
    if (!isCurrent(session)) return;
    await storage.setMany([[MEDIA_INDEX_KEY, index]]);
    await storage.del(paths.map(mediaKey));
  }).catch((error: unknown) => {
    console.warn(`Forgetting a photo failed: ${error instanceof Error ? error.name : 'unknown'}`);
  });
}

/**
 * A downloaded photo as the device keeps and shows it, or undefined. The bucket checks only the
 * type the uploader declared, so the bytes must start like a JPEG and, where the platform can
 * decode images, be one of at most 1600 px (what preparePhoto stores). Typed image/jpeg whatever
 * the download said.
 */
export async function verifyDownloadedPhoto(downloaded: Blob): Promise<Blob | undefined> {
  const bytes = new Uint8Array(await downloaded.arrayBuffer());
  if (bytes[0] !== 0xff || bytes[1] !== 0xd8 || bytes[2] !== 0xff) return undefined;
  const photo = new Blob([bytes], { type: 'image/jpeg' });
  const decode = (globalThis as { createImageBitmap?: typeof createImageBitmap }).createImageBitmap;
  if (typeof decode !== 'function') return photo;
  let bitmap: ImageBitmap;
  try {
    bitmap = await decode(photo);
  } catch {
    return undefined;
  }
  try {
    return Math.max(bitmap.width, bitmap.height) <= PHOTO_MAX_SIDE ? photo : undefined;
  } finally {
    bitmap.close();
  }
}

/**
 * The DOWNLOAD_SLOTS of one device session (spec 0198, C11-04): a download of an ended session
 * that never comes back keeps its slot in that session's pool, not in the next one's.
 */
interface DownloadSlots {
  epoch: number;
  active: number;
  waiting: (() => void)[];
}
let downloadSlots: DownloadSlots | undefined;

function slotsOf(session: DeviceSession): DownloadSlots {
  if (downloadSlots?.epoch !== session.epoch) {
    downloadSlots = { epoch: session.epoch, active: 0, waiting: [] };
  }
  return downloadSlots;
}

/** Runs a download once one of the DOWNLOAD_SLOTS is free; a finished one hands its slot on. */
async function inDownloadSlot<T>(session: DeviceSession, task: () => Promise<T>): Promise<T> {
  const slots = slotsOf(session);
  if (slots.active < DOWNLOAD_SLOTS) slots.active += 1;
  else await new Promise<void>((resolve) => slots.waiting.push(resolve));
  try {
    return await task();
  } finally {
    const next = slots.waiting.shift();
    if (next) next();
    else slots.active -= 1;
  }
}

/** Whether some screen still wants the photo; a load nobody waits for any more is skipped. */
type Wanted = () => boolean;

async function storedMedia(path: string, session: DeviceSession): Promise<Blob | undefined> {
  const stored = await session.storage.get(mediaKey(path));
  return isStoredMedia(stored) ? new Blob([stored.bytes], { type: 'image/jpeg' }) : undefined;
}

/**
 * Downloads, checks and keeps a file of household-media. `missing` when the server has no such
 * file (a preview an older app never made), undefined when it cannot be loaded now.
 */
async function download(
  path: string,
  session: DeviceSession,
  wanted?: Wanted,
): Promise<Blob | 'missing' | undefined> {
  // A download is a read: it also runs below the minimum app version (spec 0014, AC-025).
  if (isNetworkOffline()) return undefined;
  return inDownloadSlot(session, async () => {
    if (!isCurrent(session) || (wanted && !wanted())) return undefined;
    try {
      // The session's signal cancels the download at sign-out or when another user signs in.
      const downloaded = await onlineCall((transport) =>
        transport.downloadMedia(path, session.signal),
      );
      const photo = await verifyDownloadedPhoto(downloaded);
      if (!photo) {
        console.warn('A stored photo is no usable JPEG; the placeholder shows instead');
        return undefined;
      }
      if (!isCurrent(session)) return undefined;
      await rememberMedia(path, photo, session);
      return photo;
    } catch (error) {
      if (error instanceof TransportError && error.code === 'not_found') return 'missing';
      // Gone, foreign, cancelled or no network: no photo, the screen shows its placeholder.
      if (!(error instanceof TransportError) && !(error instanceof OfflineError)) {
        console.warn(`Loading a photo failed: ${error instanceof Error ? error.name : 'unknown'}`);
      }
      return undefined;
    }
  });
}

/** Previews shown offline in place of their photo: the photo follows once online. */
const standIns = new WeakSet<Blob>();

async function fetchPhoto(
  path: string,
  session: DeviceSession,
  wanted?: Wanted,
): Promise<Blob | undefined> {
  // Photos of a household that left the device are not shown (its photos were dropped with it).
  if (!peekState()?.households[mediaHouseholdId(path)]) return undefined;
  const stored = await storedMedia(path, session);
  if (!isCurrent(session)) return undefined;
  if (stored) return stored;
  // AC-011: offline a photo seen only in a list shows as its stored preview.
  if (isNetworkOffline()) {
    const preview = await storedMedia(thumbPath(path), session);
    if (preview) standIns.add(preview);
    return preview;
  }
  const downloaded = await download(path, session, wanted);
  return downloaded === 'missing' ? undefined : downloaded;
}

/** Previews this session made or tried to upload: never asked for or uploaded again. */
const backfilled = new Set<string>();

/**
 * Whether a row of the current cache still names the photo (own photo or video poster), checked
 * after this session's first pull: a device with an old cache must not bring back as a preview a
 * photo another member removed (security check 0071).
 */
function stillNamed(path: string): boolean {
  if (!hasPulledThisSession()) return false;
  const data = peekState()?.households[mediaHouseholdId(path)];
  if (!data) return false;
  return (
    data.recipes.some(
      (recipe) => recipe.photoPath === path || recipe.videos.some((video) => video.poster === path),
    ) ||
    data.activities.some((activity) => activity.photoPath === path) ||
    data.restaurants.some((restaurant) => restaurant.photoPath === path) ||
    data.equipment.some((device) => device.imagePath === path || device.sourcePhotoPath === path)
  );
}

/** The preview made from the photo, or undefined where the platform cannot draw it. */
async function makeThumb(photo: Blob): Promise<Blob | undefined> {
  try {
    return await preparePhoto(photo, THUMB_MAX_SIDE, THUMB_QUALITY);
  } catch {
    return undefined;
  }
}

/**
 * The preview from the device, else downloaded; a photo without one (spec 0071, decision 4) gets
 * it here: the photo is loaded (device, else server), scaled down, kept and uploaded once. Offline
 * a stored photo gives the preview without the network. Where no preview can be made, the photo
 * itself shows.
 */
async function fetchThumb(
  path: string,
  session: DeviceSession,
  wanted?: Wanted,
): Promise<Blob | undefined> {
  if (!peekState()?.households[mediaHouseholdId(path)]) return undefined;
  const thumb = thumbPath(path);
  const tried = `${session.epoch}:${thumb}`;
  const stored = await storedMedia(thumb, session);
  if (!isCurrent(session)) return undefined;
  if (stored) return stored;
  if (!backfilled.has(tried) && !isNetworkOffline()) {
    const downloaded = await download(thumb, session, wanted);
    if (downloaded !== 'missing') return downloaded;
  }
  const photo = await loadPhoto(path);
  if (!photo || !isCurrent(session)) return undefined;
  const small = await makeThumb(photo);
  if (!small) {
    backfilled.add(tried);
    return photo;
  }
  if (!isCurrent(session)) return undefined;
  await rememberMedia(thumb, small, session);
  if (!backfilled.has(tried) && !isNetworkOffline() && stillNamed(path) && isCurrent(session)) {
    backfilled.add(tried);
    try {
      await onlineCall((transport) => transport.uploadMedia(thumb, small));
    } catch (error) {
      // Another device was faster, no permission, no network: this device keeps its own copy.
      console.warn(
        `Uploading a preview failed: ${error instanceof TransportError ? error.code : 'unknown'}`,
      );
    }
  }
  return isCurrent(session) ? small : undefined;
}

const loading = new Map<string, Promise<Blob | undefined>>();

function requestPhoto(path: string, size: PhotoSize, wanted?: Wanted): Promise<Blob | undefined> {
  const session = deviceSession();
  if (!session) return Promise.resolve(undefined);
  // Per session: a load the previous user began is never handed to the next one.
  const key = `${session.epoch}:${storagePath(path, size)}`;
  const running = loading.get(key);
  if (running) return running;
  const task = (
    size === 'thumb' ? fetchThumb(path, session, wanted) : fetchPhoto(path, session, wanted)
  ).finally(() => loading.delete(key));
  loading.set(key, task);
  return task;
}

/**
 * The photo (or its preview) from the device storage, else downloaded (online) and stored;
 * undefined if neither.
 */
export function loadPhoto(path: string, size: PhotoSize = 'full'): Promise<Blob | undefined> {
  return requestPhoto(path, size);
}

/** What a screen shows for a photo: `uri` once it is there (blob: URL), `loading` while fetched. */
export interface PhotoView {
  uri?: string;
  loading: boolean;
}

const LOADING: PhotoView = Object.freeze({ loading: true });
const NO_PHOTO: PhotoView = Object.freeze({ loading: false });

/** A photo some screen shows: one blob: URL while any screen holds it. */
interface ShownPhoto {
  refs: number;
  view: PhotoView;
  fetching: boolean;
  /** The view shows the preview offline in place of the photo (AC-011). */
  standIn: boolean;
}

// The photos on screen are an external store for useSyncExternalStore: every change replaces the
// view object of its path and notifies, so React re-reads the snapshot after a photo loaded.
const shown = new Map<string, ShownPhoto>();
const photoListeners = new Set<() => void>();

/**
 * Photos no screen shows any more keep their URL, so a list opened again has them in its first
 * frame (spec 0034, AC-009); beyond this many the one let go longest ago is revoked.
 */
const KEPT_PHOTOS = 24;
/** Paths of the photos no screen shows, the one let go longest ago first. */
const kept: string[] = [];

/**
 * Photos arriving within one frame notify once: every notification is a synchronous React
 * commit, and a list of ~170 rows loading its photos one commit each hit React's update limit
 * (error #185).
 */
const NOTIFY_DELAY_MS = 16;
let notifyTimer: ReturnType<typeof setTimeout> | undefined;

function notifyPhotos(): void {
  if (notifyTimer !== undefined) return;
  notifyTimer = setTimeout(notifyPhotosNow, NOTIFY_DELAY_MS);
  // The end of the session notifies at once, so no pending notification outlives it.
  deviceSession()?.signal.addEventListener('abort', notifyPhotosNow, { once: true });
}

function notifyPhotosNow(): void {
  clearTimeout(notifyTimer);
  notifyTimer = undefined;
  for (const listener of photoListeners) listener();
}

export function subscribePhotos(onChange: () => void): () => void {
  photoListeners.add(onChange);
  return () => {
    photoListeners.delete(onChange);
  };
}

/** The current view of a photo; the same object until it changes. */
export function photoView(path: string | undefined, size: PhotoSize = 'full'): PhotoView {
  if (!path) return NO_PHOTO;
  return shown.get(storagePath(path, size))?.view ?? LOADING;
}

function unkeep(path: string): void {
  const index = kept.indexOf(path);
  if (index >= 0) kept.splice(index, 1);
}

function drop(path: string, entry: ShownPhoto): void {
  if (shown.get(path) !== entry) return;
  shown.delete(path);
  unkeep(path);
  if (entry.view.uri) URL.revokeObjectURL(entry.view.uri);
}

function fetchShown(path: string, size: PhotoSize, key: string, entry: ShownPhoto): void {
  if (entry.fetching) return;
  entry.fetching = true;
  const session = deviceSession();
  // A photo scrolled away before its download's turn is not loaded (spec 0071, REQ-002); one
  // shown again meanwhile (a new entry for the same file) is still wanted.
  const wanted = () => (shown.get(key)?.refs ?? 0) > 0;
  void requestPhoto(path, size, wanted).then((photo) => {
    entry.fetching = false;
    // Every screen let go meanwhile: no URL to create.
    if (shown.get(key) !== entry || entry.refs === 0) return;
    // A stand-in stays until its photo is there.
    if (!photo && entry.view.uri) return;
    if (entry.view.uri) URL.revokeObjectURL(entry.view.uri);
    entry.standIn = photo ? standIns.has(photo) : false;
    entry.view = photo ? { uri: URL.createObjectURL(photo), loading: false } : NO_PHOTO;
    // The URL belongs to the session that loaded it: sign-out revokes it.
    if (photo && session) {
      session.signal.addEventListener('abort', () => {
        drop(key, entry);
        notifyPhotosNow();
      });
    }
    notifyPhotos();
  });
}

/**
 * A screen shows the photo: it is loaded (device storage, else downloaded) unless it is already
 * there; a photo that could not be loaded is tried again. Returns the release; after the last
 * screen let go the photo is kept for the next one, up to `KEPT_PHOTOS`.
 */
export function showPhoto(photoPath: string, size: PhotoSize = 'full'): () => void {
  const path = storagePath(photoPath, size);
  let entry = shown.get(path);
  if (!entry) {
    entry = { refs: 0, view: LOADING, fetching: false, standIn: false };
    shown.set(path, entry);
  }
  entry.refs += 1;
  unkeep(path);
  if (!entry.view.uri || (entry.standIn && !isNetworkOffline())) {
    fetchShown(photoPath, size, path, entry);
  }
  const held = entry;
  let released = false;
  return () => {
    if (released) return;
    released = true;
    held.refs -= 1;
    if (held.refs > 0) return;
    // After the current commit, so a screen that re-mounts keeps it as it is.
    queueMicrotask(() => {
      if (shown.get(path) !== held || held.refs > 0) return;
      if (!held.view.uri) {
        shown.delete(path);
        return;
      }
      kept.push(path);
      while (kept.length > KEPT_PHOTOS) {
        const oldest = kept[0];
        const entryOfOldest = oldest === undefined ? undefined : shown.get(oldest);
        if (oldest === undefined || !entryOfOldest) kept.shift();
        else drop(oldest, entryOfOldest);
      }
    });
  };
}

/**
 * A stored photo for an Image: `uri` once it is there (blob: URL), `loading` while it is fetched.
 * Offline only photos loaded before show (AC-011); back online it tries again.
 */
export function usePhoto(path: string | undefined, size: PhotoSize = 'full'): PhotoView {
  const offline = useOffline();
  const view = useSyncExternalStore(
    subscribePhotos,
    () => photoView(path, size),
    () => photoView(path, size),
  );
  // `offline` re-runs the effect, so a photo that could not be loaded is tried again online.
  useEffect(() => {
    if (!path) return;
    return showPhoto(path, size);
  }, [path, size, offline]);
  return view;
}

// ---------------------------------------------------------------------------------------------
// Setting and removing
// ---------------------------------------------------------------------------------------------

type PhotoTable = 'activities' | 'recipes' | 'restaurants';
/** The folders of household-media; a device's pictures go through equipment-photos (spec 0134). */
type MediaFolder = PhotoTable | 'equipment' | 'workouts';

const NOT_FOUND: Record<PhotoTable, string> = {
  activities: 'Aktivität nicht gefunden',
  recipes: 'Rezept nicht gefunden',
  restaurants: 'Restaurant nicht gefunden',
};

function photoPathOf(table: PhotoTable, id: Id): string | undefined {
  const rows: readonly { id: Id; photoPath?: string }[] = getData()[table];
  const row = rows.find((candidate) => candidate.id === id);
  if (!row) throw new Error(NOT_FOUND[table]);
  return row.photoPath;
}

function withPhotoPath<T extends { id: Id; photoPath?: string }>(
  rows: readonly T[],
  id: Id,
  photoPath: string | undefined,
): T[] {
  return rows.map((row) => (row.id === id ? { ...row, photoPath } : row));
}

function writePhotoPath(table: PhotoTable, id: Id, photoPath: string | undefined): void {
  updateData((data) => {
    if (table === 'activities') {
      return { ...data, activities: withPhotoPath(data.activities, id, photoPath) };
    }
    if (table === 'restaurants') {
      return { ...data, restaurants: withPhotoPath(data.restaurants, id, photoPath) };
    }
    return { ...data, recipes: withPhotoPath(data.recipes, id, photoPath) };
  });
}

/**
 * Deleting a file must not fail the action that made it unused; a leftover file is logged (the
 * nightly sweep takes it). Its preview goes with it.
 */
export async function removeQuietly(path: string): Promise<void> {
  const paths = [path, thumbPath(path)];
  try {
    await onlineCall((transport) => transport.removeMedia(paths));
  } catch (error) {
    console.warn(
      `Removing a photo failed: ${error instanceof TransportError ? error.code : 'unknown'}`,
    );
  }
  const session = deviceSession();
  if (session) await forgetMedia(paths, session);
}

/**
 * Uploads a prepared JPEG under a new name in the row's folder and keeps it on the device; returns
 * its path. Its preview follows; a preview that fails is made later by the device that shows it
 * (spec 0071, decision 4). German messages from toPhotoError. Also the poster of a recipe video
 * (spec 0046). `preview: false` for a picture that is small itself (spec 0135, Mitschrift).
 */
export async function uploadPhoto(
  householdId: Id,
  table: MediaFolder,
  id: Id,
  photo: Blob,
  options: { preview: boolean } = { preview: true },
): Promise<string> {
  const path = `${householdId}/${table}/${id}/${crypto.randomUUID()}.jpg`;
  try {
    await onlineCall((transport) => transport.uploadMedia(path, photo));
  } catch (error) {
    throw toPhotoError(error);
  }
  const session = deviceSession();
  if (session) await rememberMedia(path, photo, session);
  if (!options.preview) return path;
  const small = await makeThumb(photo);
  if (small) {
    try {
      await onlineCall((transport) => transport.uploadMedia(thumbPath(path), small));
      if (session) await rememberMedia(thumbPath(path), small, session);
    } catch (error) {
      console.warn(
        `Uploading a preview failed: ${error instanceof TransportError ? error.code : 'unknown'}`,
      );
    }
  }
  return path;
}

/**
 * Whether the file a photo change made unused may go now. A recipe's cover can move into its list
 * of further photos on another device (set_recipe_cover, spec 0071): a recipe file goes only when
 * the newest state names it nowhere; without that state it stays for the nightly sweep.
 */
async function unusedNow(table: PhotoTable, path: string): Promise<boolean> {
  if (table !== 'recipes') return true;
  if (!(await pullQuietly())) return false;
  return !getData().recipes.some(
    (recipe) => recipe.photoPath === path || recipe.photos.includes(path),
  );
}

async function setPhoto(table: PhotoTable, id: Id, photo: Blob): Promise<void> {
  if (isOffline()) throw new OfflineError();
  photoPathOf(table, id); // an unknown row is refused before anything is uploaded
  const householdId = getState().activeHouseholdId;
  const path = await uploadPhoto(householdId, table, id, photo);
  // The upload took a while: the photo goes to the row it was chosen for, in that household, or
  // nowhere. Checked in the same turn as the commit below, so nothing can change in between; the
  // file it replaces is the one the row names now (another device may have changed it).
  let replaced: string | undefined;
  try {
    if (getState().activeHouseholdId !== householdId) {
      throw new Error(PHOTO_HOUSEHOLD_CHANGED_MESSAGE);
    }
    replaced = photoPathOf(table, id);
  } catch (refusal) {
    await removeQuietly(path);
    throw refusal;
  }
  try {
    await commitConfirmed({ path: 'diff' }, () => writePhotoPath(table, id, path));
  } catch (error) {
    await removeQuietly(path);
    throw error instanceof OfflineError ? error : new Error(WRITE_REJECTED_MESSAGE);
  }
  // Only now is the replaced file unused: the server took the change of photo_path.
  if (replaced && (await unusedNow(table, replaced))) await removeQuietly(replaced);
}

async function removePhoto(table: PhotoTable, id: Id): Promise<void> {
  if (isOffline()) throw new OfflineError();
  const old = photoPathOf(table, id);
  if (!old) return;
  await commitConfirmed({ path: 'diff' }, () => writePhotoPath(table, id, undefined));
  if (await unusedNow(table, old)) await removeQuietly(old);
}

/**
 * Sets the activity's own photo (a JPEG from preparePhoto) and deletes the one it replaces
 * (AC-009). Online only (OfflineError); German messages from toPhotoError.
 */
export function setActivityPhoto(activityId: Id, photo: Blob): Promise<void> {
  return setPhoto('activities', activityId, photo);
}

/** Removes the activity's photo: the path is cleared, then the file is deleted. */
export function removeActivityPhoto(activityId: Id): Promise<void> {
  return removePhoto('activities', activityId);
}

/** Sets the recipe's own photo; it is shown instead of the sample photo (AC-017). */
export function setRecipePhoto(recipeId: Id, photo: Blob): Promise<void> {
  return setPhoto('recipes', recipeId, photo);
}

/**
 * Sets the restaurant's own photo (spec 0024, REQ-004, AC-012) and deletes the one it replaces.
 * Online only (OfflineError); German messages from toPhotoError.
 */
export function setRestaurantPhoto(restaurantId: Id, photo: Blob): Promise<void> {
  return setPhoto('restaurants', restaurantId, photo);
}

/** Removes the restaurant's photo: the path is cleared, then the file is deleted (AC-013). */
export function removeRestaurantPhoto(restaurantId: Id): Promise<void> {
  return removePhoto('restaurants', restaurantId);
}

/** Removes the recipe's own photo; the sample photo shows again (AC-018). */
export function removeRecipePhoto(recipeId: Id): Promise<void> {
  return removePhoto('recipes', recipeId);
}
