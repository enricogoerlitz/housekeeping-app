// Spec 0231, REQ-001: how well a short form of the Mitschrift („latz“, „kh bank“) fits an exercise.
import { spelledAlike } from '../articles';
import { fuzzyIncludes, normalizeText } from '../text';

export interface NamedExercise {
  name: string;
  aliases: readonly string[];
}

/** The better the fit, the higher; 0 is none. */
export const EXERCISE_FIT = {
  /** Another name („bank“), or the name begins so („latz“ → Latzug breit). */
  start: 4,
  /** A word of it begins or ends so („bank“ → Kurzhantel-Bankdrücken, „curls“ → Hammercurls). */
  word: 3,
  /** The whole name with a typo. */
  typo: 2,
  /** In the middle of a word, or a word with a typo. */
  loose: 1,
} as const;

const wordsOf = (text: string) => text.split(/[ .-]+/).filter((word) => word !== '');

/** Every typed word begins or ends a word of the name; a single letter only begins one. */
function atWords(query: string, text: string): boolean {
  const words = wordsOf(text);
  const typed = wordsOf(query);
  return (
    typed.length > 0 &&
    typed.every((part) =>
      words.some((word) => word.startsWith(part) || (part.length > 2 && word.endsWith(part))),
    )
  );
}

function exerciseFit(typed: string, exercise: NamedExercise): number {
  const query = normalizeText(typed);
  if (query === '') return 0;
  const name = normalizeText(exercise.name);
  const aliases = exercise.aliases.map(normalizeText);
  if (name.startsWith(query) || aliases.includes(query)) return EXERCISE_FIT.start;
  const texts = [name, ...aliases];
  if (texts.some((text) => atWords(query, text))) return EXERCISE_FIT.word;
  if (texts.some((text) => spelledAlike(query, text))) return EXERCISE_FIT.typo;
  return texts.some((text) => fuzzyIncludes(query, text)) ? EXERCISE_FIT.loose : 0;
}

/** The exercises with the best fit between `from` and `to`, in their order. */
export function bestFits<T extends NamedExercise>(
  typed: string,
  exercises: readonly T[],
  from: number,
  to: number = EXERCISE_FIT.start,
): T[] {
  const fits = exercises
    .map((exercise) => ({ exercise, fit: exerciseFit(typed, exercise) }))
    .filter(({ fit }) => fit >= from && fit <= to);
  const best = Math.max(...fits.map(({ fit }) => fit));
  return fits.filter(({ fit }) => fit === best).map(({ exercise }) => exercise);
}
