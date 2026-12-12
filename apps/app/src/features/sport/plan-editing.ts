import { useSyncExternalStore } from 'react';

// Spec 0154, REQ-017 (AC-029): „Plan ändern“ of an exercise: its open sets' fields are the plan
// until „Fertig“. Shared by the exercise's ⋯ (ExerciseTools) and its set table, which sit apart.

let editing: ReadonlySet<string> = new Set();
const listeners = new Set<() => void>();

export function setPlanEditing(exerciseId: string, on: boolean): void {
  if (editing.has(exerciseId) === on) return;
  const next = new Set(editing);
  if (on) next.add(exerciseId);
  else next.delete(exerciseId);
  editing = next;
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function usePlanEditing(exerciseId: string): boolean {
  return useSyncExternalStore(
    subscribe,
    () => editing.has(exerciseId),
    () => false,
  );
}
