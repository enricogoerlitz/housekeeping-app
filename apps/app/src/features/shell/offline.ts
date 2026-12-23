import {
  OfflineError,
  onWriteRejected,
  useAppVersionState,
  useOffline,
  useSyncState,
} from '@housekeeping/api';
import { editLockReason } from '@housekeeping/core';
import { toast } from '@housekeeping/ui';
import { useEffect, useRef, useSyncExternalStore } from 'react';

export const OFFLINE_EDIT_HINT = 'Offline – zum Bearbeiten brauchst du Netz';
/** The banner above every page without network (spec 0019, REQ-010, AC-029). */
export const OFFLINE_BANNER_TEXT = 'Offline – Lesen, Einkaufen und Packen gehen';
/** Below the minimum app version with network (spec 0018, AC-023; ADR-0015). */
const VERSION_EDIT_HINT = 'Bitte neu laden, um zu bearbeiten';

/**
 * For actions that need the network (everything except reading and the store-mode actions):
 * `disabled` greys the control out, `hint` explains why — offline, or a version the server no
 * longer supports.
 */
export function useOnlineOnly(): { offline: boolean; disabled: boolean; hint: string | undefined } {
  const offline = useOffline();
  const networkOffline = useSyncState().status === 'offline';
  const version = useAppVersionState();
  const reason = editLockReason({ writesLocked: offline, networkOffline, version });
  return {
    offline,
    disabled: offline,
    hint:
      reason === 'version'
        ? VERSION_EDIT_HINT
        : reason === 'offline'
          ? OFFLINE_EDIT_HINT
          : undefined,
  };
}

function subscribeConnection(listener: () => void): () => void {
  const target = globalThis as {
    addEventListener?: (type: string, listener: () => void) => void;
    removeEventListener?: (type: string, listener: () => void) => void;
  };
  target.addEventListener?.('online', listener);
  target.addEventListener?.('offline', listener);
  return () => {
    target.removeEventListener?.('online', listener);
    target.removeEventListener?.('offline', listener);
  };
}

const deviceOnline = () => globalThis.navigator?.onLine !== false;

/**
 * Whether the device has a connection at all (the browser's `onLine`), also without a signed-in
 * engine: the login page and a first load that never finished (spec 0192, REQ-006, REQ-011).
 */
export function useDeviceOnline(): boolean {
  return useSyncExternalStore(subscribeConnection, deviceOnline, () => true);
}

/** "● 2 Änderungen warten auf Netz" under the offline banner (spec 0192, REQ-010). */
export function pendingText(count: number): string {
  return count === 1 ? '1 Änderung wartet auf Netz' : `${count} Änderungen warten auf Netz`;
}

/**
 * Spec 0192, REQ-010 (O11-07): once changes that waited offline are all sent, say so once.
 */
export function useSentNotice(): void {
  const { unsent, status } = useSyncState();
  const waited = useRef(false);
  // A refused change is no "gesendet": its own toast says it did not work (security check 0192).
  useEffect(
    () =>
      onWriteRejected(() => {
        waited.current = false;
      }),
    [],
  );
  useEffect(() => {
    if (unsent > 0 && status === 'offline') waited.current = true;
    else if (unsent === 0 && waited.current && status !== 'offline') {
      waited.current = false;
      toast.show({ message: 'Alle Änderungen gesendet' });
    }
  }, [unsent, status]);
}

export const OFFLINE_UNDO_HINT = 'Offline – zum Rückgängigmachen brauchst du Netz';

/**
 * Wraps the "Rückgängig" of a toast: offline the undo is refused (it is a write) with a calm hint
 * instead of an error.
 */
export function undoAction(restore: () => void): () => void {
  return () => {
    try {
      restore();
    } catch (error) {
      if (!(error instanceof OfflineError)) throw error;
      toast.show({ message: OFFLINE_UNDO_HINT });
    }
  };
}
