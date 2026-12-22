// A row that scrolls sideways fades out at an edge where more follows, so a chip there reads as
// "more this way" instead of being cut into a half circle (review 0003).

import { createContext } from 'react';

/** How wide the fade is: about half a chip's height. */
const FADE = 28;

export interface ScrollFade {
  start: boolean;
  end: boolean;
}

/** Which edges fade: the start once scrolled, the end while more follows (1 px for rounding). */
export function scrollFade(row: { offset: number; content: number; view: number }): ScrollFade {
  return {
    start: row.offset > 1,
    end: row.offset + row.view < row.content - 1,
  };
}

/**
 * Where an arrow of the row scrolls to (review 03.12.): most of a frame on or back, so the item cut
 * at the edge stands whole afterwards; never past either end.
 */
export function pageOffset(
  row: { offset: number; content: number; view: number },
  direction: 1 | -1,
): number {
  const next = row.offset + direction * Math.round(row.view * 0.8);
  return Math.max(0, Math.min(next, row.content - row.view));
}

/**
 * The CSS mask for those edges; undefined when nothing fades. A row fades to the right, a column
 * (the sidebar's "Verwalten", spec 0197, REQ-007) to the bottom.
 */
export function scrollFadeMask(
  fade: ScrollFade,
  direction: 'to right' | 'to bottom' = 'to right',
): string | undefined {
  if (!fade.start && !fade.end) return undefined;
  const start = fade.start ? FADE : 0;
  const end = fade.end ? FADE : 0;
  return `linear-gradient(${direction}, transparent 0px, #000 ${start}px, #000 calc(100% - ${end}px), ${fade.end ? 'transparent' : '#000'} 100%)`;
}

/**
 * Where a row scrolls so an item (its start and end in the row's content, px) stands whole and
 * clear of the fades: a chip just chosen at the end must not stay half under the fade, "Unfertig
 * (4" (iPhone click-through, review 0004, iN-08). Undefined when it stands so already.
 */
export function revealOffset(
  row: { offset: number; content: number; view: number },
  item: { start: number; end: number },
  /** Room kept at both edges: the fade, or an arrow over it (spec 0208, REQ-009). */
  margin = FADE,
): number | undefined {
  let next = row.offset;
  if (item.end + margin > next + row.view) next = item.end + margin - row.view;
  if (item.start - margin < next) next = item.start - margin;
  next = Math.min(Math.max(next, 0), Math.max(row.content - row.view, 0));
  return Math.abs(next - row.offset) < 1 ? undefined : next;
}

/** Set by a `ScrollRow` for its items: a chosen chip hands its element over to be revealed. */
export const ScrollRowRevealContext = createContext<((item: unknown) => void) | undefined>(
  undefined,
);
