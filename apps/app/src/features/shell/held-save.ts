import { deviceSession, NotSavedError } from '@housekeeping/api';
import { toast } from '@housekeeping/ui';
import { useEffect, useRef, useState } from 'react';

import { errorMessage, FAILED_MESSAGE } from '@/features/shell/error-message';

/**
 * Spec 0192, REQ-005 (O11-01), shared with the article window by spec 0203, REQ-018 (O12-02): a
 * window that waits for the server (`commitHeld`) and, when the connection is lost, stays open
 * with what was typed. `notSaved` turns "Speichern"/"Fertig" into "Erneut versuchen".
 */
export function useHeldSave(): {
  saving: boolean;
  notSaved: boolean;
  /** Call when the user edits again: the old hint no longer fits. */
  clearNotSaved: () => void;
  /** False once the window was closed, e.g. by ✕ while the save was running. */
  isOpen: () => boolean;
  /**
   * Runs `save`; on failure returns the window's message (a lost connection: "Nicht gespeichert –
   * keine Verbindung."), or toasts it with `name` when the window is gone meanwhile.
   */
  run: <T>(
    save: () => Promise<T>,
    name: string,
  ) => Promise<{ ok: true; value: T } | { ok: false; message: string }>;
} {
  const [saving, setSaving] = useState(false);
  const [notSaved, setNotSaved] = useState(false);
  const open = useRef(true);
  useEffect(
    () => () => {
      open.current = false;
    },
    [],
  );
  const run = async <T>(save: () => Promise<T>, name: string) => {
    const session = deviceSession();
    setSaving(true);
    setNotSaved(false);
    try {
      const value = await save();
      // Spec 0221, REQ-003: the session ended meanwhile; what a window says after a save names
      // titles.
      if (deviceSession() !== session) return { ok: false as const, message: FAILED_MESSAGE };
      // On success the caller closes the window; no state to reset in a window that is going.
      if (open.current) setSaving(false);
      return { ok: true as const, value };
    } catch (caught) {
      const message = errorMessage(caught, FAILED_MESSAGE);
      if (!open.current) {
        // Spec 0221, REQ-003: not on the sign-in page, nor to whoever signs in next.
        if (deviceSession() === session) toast.show({ message: `${name}: ${message}` });
      } else {
        setNotSaved(caught instanceof NotSavedError);
        setSaving(false);
      }
      return { ok: false as const, message };
    }
  };
  return {
    saving,
    notSaved,
    clearNotSaved: () => setNotSaved(false),
    isOpen: () => open.current,
    run,
  };
}
