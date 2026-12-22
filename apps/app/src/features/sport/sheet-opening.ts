import { openKeyboardNow } from '@housekeeping/ui';
import { useCallback, useMemo, useState } from 'react';

/**
 * What a window wants from the tap that opens it (spec 0170, REQ-001): `true` a text field first,
 * `numeric`/`decimal` a number field first, so the iPhone opens the right keyboard at once; spec
 * 0200, REQ-001 (SC11-01): `text` a Notiz or a name that corrects as you type, so the keyboard
 * comes with its suggestion bar (skill rule 2, spec 0199).
 */
export type SheetTyping = boolean | 'text' | 'numeric' | 'decimal';

export interface SheetOpening<T> {
  /** What the window shows; it stays while the window slides out. */
  shown: { value: T; visible: boolean; opening: number } | undefined;
  /** Call inside the tap: each opening mounts a fresh window (its `key`, spec 0154, AC-002). */
  open: (value: T, typing?: SheetTyping) => void;
  close: () => void;
}

/**
 * A window of a Sport page that mounts anew for each opening (code review 5, D-02: the pattern
 * `{ visible, opening: before.opening + 1 }` stood eleven times) and, for a window with a field to
 * type in, calls `openKeyboardNow` in the tap (F-01). Render it with `key={shown.opening}`.
 */
export function useSheetOpening<T = undefined>(): SheetOpening<T> {
  const [shown, setShown] = useState<SheetOpening<T>['shown']>();
  const open = useCallback((value: T, typing: SheetTyping = false) => {
    if (typing === 'text') openKeyboardNow({ autoCorrect: true });
    else if (typing) openKeyboardNow(typing === true ? {} : { inputMode: typing });
    setShown((before) => ({ value, visible: true, opening: (before?.opening ?? 0) + 1 }));
  }, []);
  const close = useCallback(
    () => setShown((before) => before && { ...before, visible: false }),
    [],
  );
  return useMemo(() => ({ shown, open, close }), [shown, open, close]);
}
