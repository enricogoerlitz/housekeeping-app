// Generated from packages/core/src/meal-slot-match.ts by `pnpm gen:edge` — do not edit.
import { normalizeText } from './text.gen.ts';

// Spec 0069, REQ-030: the household names its Tageszeiten itself ("Vormittag", "Mittag", "Abend"),
// the agent says "Mittagessen". A name finds its slot exactly, else through a fixed group of obvious
// synonyms when exactly one slot of the household belongs to it. Two slots of one group or none:
// no match, never a guess. Shared with the edge function (gen-edge), which refuses what fails here.

const GROUPS: readonly (readonly string[])[] = [
  ['vormittag', 'vormittags', 'morgen', 'morgens', 'fruehstueck', 'breakfast'],
  ['mittag', 'mittags', 'mittagessen', 'mittagstisch', 'lunch'],
  ['nachmittag', 'nachmittags'],
  ['abend', 'abends', 'abendessen', 'abendbrot', 'nachtessen', 'dinner'],
];

const key = (name: string) => normalizeText(name).trim();

/** The slot a name means, or undefined when it is unknown or could mean two. */
export function matchMealSlot<T extends { name: string }>(
  slots: readonly T[],
  name: string,
): T | undefined {
  const wanted = key(name);
  if (!wanted) return undefined;
  const exact = slots.find((slot) => key(slot.name) === wanted);
  if (exact) return exact;
  const group = GROUPS.find((words) => words.includes(wanted));
  if (!group) return undefined;
  const inGroup = slots.filter((slot) => group.includes(key(slot.name)));
  return inGroup.length === 1 ? inGroup[0] : undefined;
}
