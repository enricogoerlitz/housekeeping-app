/** How long a photo fades in the first time it shows. */
const FADE_MS = 120;
/** Enough for every photo of the lists of a session; the oldest are forgotten first. */
const REMEMBERED = 600;

const shown = new Set<string>();

type Source = { uri?: string } | number;

/**
 * The fade of a photo (spec 0070, AC-041): only the first time this session; a photo shown before
 * stands at once, so a list that mounts again after a tab swipe does not flash. Bundled images
 * (numbers) are there at once.
 */
export function photoFadeMs(source: Source): number {
  if (typeof source === 'number' || !source.uri) return 0;
  return shown.has(source.uri) ? 0 : FADE_MS;
}

export function markPhotoShown(source: Source): void {
  if (typeof source === 'number' || !source.uri) return;
  shown.delete(source.uri);
  shown.add(source.uri);
  if (shown.size > REMEMBERED) {
    const oldest = shown.values().next().value;
    if (oldest !== undefined) shown.delete(oldest);
  }
}
