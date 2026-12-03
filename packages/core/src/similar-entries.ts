import { editDistance, normalizeText } from './text';
import type { Id } from './types';
import { linkHost } from './web-link';

// "Gibt es das schon?" (spec 0076, REQ-008, decision 1): what the household already has that a new
// recipe, restaurant or activity may be. Only a question; names may repeat.

export interface SimilarEntry {
  id: Id;
  name: string;
  /** "same" name, "similar" name, or only the same "website" (a chain shares it). */
  reason: 'same' | 'similar' | 'website';
}

/** The window names at most this many. */
const MAX_HITS = 5;
const MIN_TYPO_LENGTH = 8;
const MAX_TYPOS = 2;

// Many places have a page here; only the same page is the same website.
const SHARED_HOSTS =
  /(^|\.)(instagram|facebook|tiktok|youtube|google|tripadvisor|lieferando|wikipedia|linktr)\.[a-z.]+$/;

/** The words of a name without case, umlauts and punctuation. */
function wordsOf(name: string): string[] {
  return normalizeText(name)
    .split(/[^\p{L}\p{N}]+/u)
    .filter((word) => word !== '');
}

function nameReason(a: readonly string[], b: readonly string[]): 'same' | 'similar' | undefined {
  if (a.length === 0 || b.length === 0) return undefined;
  const [left, right] = [a.join(''), b.join('')];
  if (left === right) return 'same';
  const [whole, otherWhole] = [` ${a.join(' ')} `, ` ${b.join(' ')} `];
  if (whole.includes(otherWhole) || otherWhole.includes(whole)) return 'similar';
  if (Math.min(left.length, right.length) < MIN_TYPO_LENGTH) return undefined;
  return editDistance(left, right) <= MAX_TYPOS ? 'similar' : undefined;
}

/** "peterpane.de"; on a platform with the page: "instagram.com/enzo". */
function websiteKey(url: string | undefined): string | undefined {
  if (!url?.trim()) return undefined;
  const host = linkHost(url.trim());
  if (!SHARED_HOSTS.test(host)) return host;
  const path = /^[a-z][a-z0-9+.-]*:\/\/[^/?#]*([^?#]*)/i.exec(url.trim())?.[1] ?? '';
  return host + path.replace(/\/+$/, '').toLowerCase();
}

const ORDER = { same: 0, similar: 1, website: 2 } as const;

/** The entries the new one may already be, the closest first. */
export function similarEntries(
  candidate: { name: string; websiteUrl?: string },
  existing: readonly { id: Id; name: string; websiteUrl?: string }[],
): SimilarEntry[] {
  const words = wordsOf(candidate.name);
  const website = websiteKey(candidate.websiteUrl);
  return existing
    .flatMap((entry): SimilarEntry[] => {
      const reason =
        nameReason(words, wordsOf(entry.name)) ??
        (website !== undefined && websiteKey(entry.websiteUrl) === website ? 'website' : undefined);
      return reason ? [{ id: entry.id, name: entry.name, reason }] : [];
    })
    .sort((a, b) => ORDER[a.reason] - ORDER[b.reason])
    .slice(0, MAX_HITS);
}
