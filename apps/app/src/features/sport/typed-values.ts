import type { Id } from '@housekeeping/core';
import { useEffect, useRef } from 'react';

// Spec 0230, REQ-005: what stands typed in a sheet of a training, so the values are not gone without
// a word when someone deletes that training meanwhile (`gone-training.ts` asks).

export interface TypedValues {
  /** The training the sheet writes to. */
  workoutId: Id;
  /** The typed values in words („Bankdrücken · Satz 1: 12 × 60 kg“); undefined: nothing typed. */
  text: string | undefined;
  /** Saves them as the sheet's button does. */
  save: () => void;
  close: () => void;
}

const open = new Map<symbol, TypedValues>();

/** Every sheet that edits a training calls this; undefined while it is closed. */
export function useTypedValues(typed: TypedValues | undefined): void {
  const key = useRef<symbol>(undefined);
  useEffect(() => {
    key.current ??= Symbol('sheet');
    if (typed) open.set(key.current, typed);
    else open.delete(key.current);
  });
  useEffect(
    () => () => {
      // The sheet goes in the same render as its training: whoever asks why it is gone does so in
      // the same round of effects and still finds it.
      queueMicrotask(() => {
        if (key.current) open.delete(key.current);
      });
    },
    [],
  );
}

/** Closes the sheets of a training that is gone and returns what stood typed in them. */
export function takeTypedValues(workoutId: Id): TypedValues[] {
  const found = [...open].filter(([, typed]) => typed.workoutId === workoutId);
  for (const [key, typed] of found) {
    open.delete(key);
    typed.close();
  }
  return found.map(([, typed]) => typed).filter((typed) => typed.text !== undefined);
}
