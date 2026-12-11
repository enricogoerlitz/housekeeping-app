// Generated from packages/core/src/agent-target.ts by `pnpm gen:edge` — do not edit.
import { normalizeText } from './text.gen.ts';

// Spec 0113, REQ-002: how a name of the agent finds a row of the household. `findTarget` is the
// app's rule when it applies a proposal (agent-apply.ts: the id the agent read, else the exact
// name); `matchTarget` tells the model the same before it answers, and names near rows when there
// is no exact one, so it can take the meant one or ask. Copied into the edge functions by
// `pnpm gen:edge`, so it imports nothing but text.ts.

export interface TargetRow {
  id: string;
  name: string;
}

export type TargetMatch =
  | { status: 'linked'; id: string; name: string }
  | { status: 'ambiguous'; candidates: string[] }
  | { status: 'new'; similar: string[] };

/** Near names named at most (a survey shows up to six answers). */
const MAX_CANDIDATES = 6;

/** Words that make no two names alike. */
const FILLER = new Set([
  'und',
  'mit',
  'der',
  'die',
  'das',
  'den',
  'dem',
  'des',
  'ein',
  'eine',
  'von',
  'fuer',
  'zum',
  'zur',
  'aus',
  'auf',
  'bei',
  'nach',
]);

/** The app's rule: the id the agent read, else the first row of exactly that name. */
export function findTarget<T extends { id: string }>(
  rows: readonly T[],
  query: { id?: string; name: string },
  nameOf: (row: T) => string,
): T | undefined {
  if (query.id) {
    const hit = rows.find((row) => row.id === query.id);
    if (hit) return hit;
  }
  const name = normalizeText(query.name);
  return rows.find((row) => normalizeText(nameOf(row)) === name);
}

const words = (value: string) =>
  normalizeText(value)
    .split(/[^a-z0-9]+/)
    .filter((word) => word.length >= 3 && !FILLER.has(word));

/** One word of a name is in a word of the other ("fahrt" in "hinfahrt", "curry" in "curry"). */
function alike(a: readonly string[], b: readonly string[]): boolean {
  return a.some((x) => b.some((y) => x.includes(y) || y.includes(x)));
}

export function matchTarget(
  rows: readonly TargetRow[],
  query: { id?: string; name: string },
): TargetMatch {
  const byId = query.id ? rows.find((row) => row.id === query.id) : undefined;
  if (byId) return { status: 'linked', id: byId.id, name: byId.name };
  const name = normalizeText(query.name);
  // Exactly the rows findTarget could take; it takes the first of several.
  const exact = rows.filter((row) => normalizeText(row.name) === name);
  if (exact.length === 1) return { status: 'linked', id: exact[0]!.id, name: exact[0]!.name };
  if (exact.length > 1)
    return {
      status: 'ambiguous',
      candidates: exact.slice(0, MAX_CANDIDATES).map((row) => row.name),
    };
  const own = words(query.name);
  const near = rows.filter((row) => alike(own, words(row.name))).map((row) => row.name);
  return near.length > 1
    ? { status: 'ambiguous', candidates: near.slice(0, MAX_CANDIDATES) }
    : { status: 'new', similar: near };
}

const nameWords = (value: string) =>
  normalizeText(value)
    .split(/[^a-z0-9]+/)
    .filter(Boolean);

/**
 * Spec 0103, REQ-004, moved here for spec 0123 (REQ-003): a member by her name, else the only one
 * with this first name, else the only one with all these words in her name ("Nadja" for
 * "Beispiel-Nadja"); a ticket says "Enrico Goerlitz", the agent "Enrico". Edge and app both use it.
 */
export function matchMember(rows: readonly TargetRow[], name: string): TargetMatch {
  const wanted = normalizeText(name);
  const exact = rows.find((row) => normalizeText(row.name) === wanted);
  if (exact) return { status: 'linked', id: exact.id, name: exact.name };
  const given = nameWords(name);
  const first = rows.filter((row) => nameWords(row.name)[0] === given[0]);
  if (first.length === 1) return { status: 'linked', id: first[0]!.id, name: first[0]!.name };
  const words = rows.filter((row) => given.every((word) => nameWords(row.name).includes(word)));
  if (words.length === 1 && first.length === 0)
    return { status: 'linked', id: words[0]!.id, name: words[0]!.name };
  const near = first.length > 1 ? first : words;
  return near.length > 1
    ? { status: 'ambiguous', candidates: near.slice(0, MAX_CANDIDATES).map((row) => row.name) }
    : { status: 'new', similar: [] };
}
