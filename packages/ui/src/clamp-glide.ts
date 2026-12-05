import { startNextFrame } from './next-frame';

/** The keyboard going (as `SINKING` in `keyboard-glide.ts`). */
const SINK = { duration: 250, easing: 'cubic-bezier(0.4, 0, 0.2, 1)' } as const;

/**
 * A scroll area grew (a window as the keyboard goes) and the browser cut its scroll position from
 * `before` to what it can still scroll: its content glides there from where it was, instead of
 * jumping by the difference in one frame (spec 0091, N-17).
 */
export function glideClamped(area: HTMLElement, before: number, reduced: boolean): void {
  const by = Math.round(area.scrollTop - before);
  const content = area.firstElementChild as HTMLElement | null;
  if (reduced || by >= 0 || !content || typeof content.animate !== 'function') return;
  startNextFrame(
    content.animate([{ transform: `translateY(${by}px)` }, { transform: 'translateY(0px)' }], SINK),
  );
}
