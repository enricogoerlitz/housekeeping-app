// Spec 0231, REQ-004: the notes of last time, for the quiet line under „Zuletzt am …“.
import { collapseSpaces } from '../text';
import type { LastTime } from './training';

/** „Satz 2“, „Satz 1 und 3“, „Satz 1 bis 3“. */
function setNumbers(numbers: readonly number[]): string {
  const first = numbers[0]!;
  const last = numbers[numbers.length - 1]!;
  if (numbers.length > 2 && last - first === numbers.length - 1) return `Satz ${first} bis ${last}`;
  return numbers.length === 1
    ? `Satz ${first}`
    : `Satz ${numbers.slice(0, -1).join(', ')} und ${last}`;
}

/**
 * AC-017, AC-018: the note of the exercise, then those of its sets, also of one left open („Schulter
 * zwickt“); the same note at several sets stands once with their numbers.
 */
export function lastTimeNotes(lastTime: LastTime | undefined): string[] {
  if (!lastTime) return [];
  const { exercise } = lastTime;
  const bySet = new Map<string, number[]>();
  exercise.sets.forEach((set, index) => {
    const note = collapseSpaces(set.note ?? '');
    if (note !== '') bySet.set(note, [...(bySet.get(note) ?? []), index + 1]);
  });
  const own = collapseSpaces(exercise.note ?? '');
  return [
    ...(own === '' ? [] : [own]),
    ...[...bySet].map(([note, numbers]) => `${setNumbers(numbers)}: ${note}`),
  ];
}
