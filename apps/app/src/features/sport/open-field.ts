import { KeptTrackFieldSchema, type KeptTrackField, type OpenTrackField } from '@housekeeping/core';
import { Platform } from 'react-native';

// Spec 0232, REQ-009: the cell of a Strecke that was open when the page went (a reload). Its save goes
// into the offline queue, whose write to the device is not finished in that moment; the tab's
// session storage takes the typed text at once. The page enters it when it is back.

const KEY = 'sport-offenes-feld';
/** A reload takes seconds; whatever is older belongs to a tab left long ago. */
const KEPT_MS = 2 * 60_000;

function storage(): Storage | undefined {
  if (Platform.OS !== 'web') return undefined;
  try {
    return globalThis.sessionStorage;
  } catch {
    return undefined;
  }
}

export function keepOpenField(workoutId: string, open: OpenTrackField): void {
  try {
    const kept: KeptTrackField = { ...open, workoutId, at: Date.now() };
    storage()?.setItem(KEY, JSON.stringify(kept));
  } catch {
    // Full or blocked storage: as before, only what the device could still write is kept.
  }
}

/** The kept cell of this training, once; anything else that is kept goes as well. */
export function takeOpenField(workoutId: string): OpenTrackField | undefined {
  try {
    const raw = storage()?.getItem(KEY);
    if (!raw) return undefined;
    clearOpenField();
    const kept = KeptTrackFieldSchema.parse(JSON.parse(raw));
    const age = Date.now() - kept.at;
    return kept.workoutId === workoutId && age >= 0 && age <= KEPT_MS ? kept : undefined;
  } catch {
    return undefined;
  }
}

/** Entered, or signed out. */
export function clearOpenField(): void {
  try {
    storage()?.removeItem(KEY);
  } catch {
    // Nothing kept.
  }
}
