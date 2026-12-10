import { glide, LEAVE_CURVE } from './glide';
import { leavingPage } from './page-exit';
import type { SheetFlight } from './sheet-exit';

// Copies still leaving; a window coming up meanwhile hurries them away (spec 0090, U-27).
const leavingCopies = new Map<HTMLElement, () => void>();
/** How fast a hurried copy fades. */
const HURRY_MS = 120;

/**
 * A window opens while another one still leaves ("Neu" › "Rezept"): the leaving one fades at once
 * instead of standing as a second sheet behind the new one.
 *
 * @public Metro resolves the import of the native twin to this file on the web.
 */
export function hurryLeavingCopies(): void {
  for (const [copy, stop] of [...leavingCopies]) {
    leavingCopies.delete(copy);
    stop();
    copy.setAttribute('data-sheet-exit', 'hurried');
    const from = Number(getComputedStyle(copy).opacity) || 1;
    glide({
      duration: HURRY_MS,
      onFrame: (share) => {
        copy.style.opacity = String(from * (1 - share));
      },
      onDone: () => copy.remove(),
    });
  }
}

/**
 * Spec 0029, REQ-001 for a window whose page removes it while open (`{open ? <…Sheet/> : null}`):
 * React drops it at once, so an inert copy of its layer takes its place and fades out (or slides
 * down) instead of vanishing. Call it while the window is still on the page; a window that stays
 * (React's StrictMode remount) leaves no copy.
 *
 * Spec 0090: the copy moves by frames (glide.ts), so the page re-rendering after the address
 * changed cannot eat the slide; it shows the places its content was scrolled to (REQ-004); a
 * window dragged away flies on as the drag began it (`flight`, REQ-003); a window that stood on
 * the keyboard leaves from where it stood, down past the screen edge, while the keyboard goes.
 *
 * @public Metro resolves the import of the native twin to this file on the web.
 */
export function fadeOutCopy(
  node: unknown,
  options: {
    slide: boolean;
    ms: number;
    flight?: SheetFlight;
    exit?: Animation;
    exitElapsed?: number;
  },
): void {
  if (typeof document === 'undefined' || !(node instanceof HTMLElement)) return;
  let layer = node;
  while (layer.parentElement && layer.parentElement !== document.body) layer = layer.parentElement;
  if (layer.parentElement !== document.body) return;
  const copy = layer.cloneNode(true) as HTMLElement;
  // A clone keeps typed text but not the option chosen in a select: the time would read "– : 00"
  // while it leaves (spec 0119, REQ-006).
  const chosen = [...layer.querySelectorAll('select')].map((select) => select.selectedIndex);
  copy.querySelectorAll('select').forEach((select, index) => {
    select.selectedIndex = chosen[index] ?? select.selectedIndex;
  });
  const next = layer.nextSibling;
  // A clone starts at the top of every scroll area: the places are taken now, while laid out.
  const scrolled: [number, number][] = [];
  layer.querySelectorAll('*').forEach((element, index) => {
    if (element.scrollTop > 0) scrolled.push([index, element.scrollTop]);
  });
  const original = layer.querySelector<HTMLElement>('[data-sheet-part="panel"]');
  // A flight started at the tap, taken now: the window's own is cancelled once it is gone.
  const exitEffect = options.exit?.effect as KeyframeEffect | null | undefined;
  const exitTime = options.exitElapsed;
  const exitFrames = exitEffect ? exitEffect.getKeyframes() : undefined;
  const exitTiming = exitEffect ? exitEffect.getTiming() : undefined;
  const top = original?.getBoundingClientRect().top;
  queueMicrotask(() => {
    if (node.isConnected) return;
    copy.setAttribute('inert', '');
    copy.setAttribute('aria-hidden', 'true');
    copy.setAttribute('data-sheet-exit', '');
    copy.style.pointerEvents = 'none';
    copy.querySelectorAll('[id]').forEach((element) => element.removeAttribute('id'));
    // No longer a window: Escape handlers and focus traps look for [aria-modal].
    copy
      .querySelectorAll('[aria-modal]')
      .forEach((element) => element.removeAttribute('aria-modal'));
    copy.querySelectorAll('[role="dialog"]').forEach((element) => element.removeAttribute('role'));
    // Spec 0088, decision 4: its page goes under a page sliding in; the window stays with it there
    // instead of sliding down over the page coming.
    const page = leavingPage();
    // In the window's own place among the layers: one opened since then stays above the copy.
    const anchor = layer.isConnected ? layer : next?.isConnected ? next : null;
    if (page) page.appendChild(copy);
    else document.body.insertBefore(copy, anchor);
    const elements = copy.querySelectorAll('*');
    for (const [index, value] of scrolled) {
      const element = elements[index];
      if (element) element.scrollTop = value;
    }
    if (page) {
      setTimeout(() => copy.remove(), 450);
      return;
    }
    const scrim = copy.querySelector<HTMLElement>('[data-sheet-part="scrim"]');
    const panel = copy.querySelector<HTMLElement>('[data-sheet-part="panel"]');
    const remove = () => {
      leavingCopies.delete(copy);
      copy.remove();
    };
    if (!panel) {
      remove();
      return;
    }
    if (exitFrames && exitTiming && typeof panel.animate === 'function') {
      // Started at the tap (spec 0090, AC-028): the copy goes on with it where it stands.
      const going = panel.animate(exitFrames, {
        duration: exitTiming.duration,
        easing: exitTiming.easing,
        fill: 'forwards',
      });
      if (typeof exitTime === 'number') going.currentTime = exitTime;
      going.onfinish = remove;
      const late = setTimeout(remove, Number(exitTiming.duration) + 100);
      leavingCopies.set(copy, () => {
        clearTimeout(late);
        going.pause();
      });
      return;
    }
    if (!options.slide) {
      const stop = glide({
        duration: options.ms,
        onFrame: (share) => {
          panel.style.opacity = String(1 - share);
          if (scrim) scrim.style.opacity = String(1 - share);
        },
        onDone: remove,
      });
      leavingCopies.set(copy, stop);
      return;
    }
    // The keyboard goes with the window (B-03): the copy stands on the screen edge, not on the
    // keyboard, and starts from where the window was seen.
    for (let parent = panel.parentElement; parent && parent !== copy; parent = parent.parentElement)
      parent.style.paddingBottom = '0px';
    panel.style.transform = 'none';
    const rest = panel.getBoundingClientRect().top;
    const from = top === undefined ? 0 : top - rest;
    const screenBottom = document.documentElement.clientHeight || window.innerHeight;
    // Down past the bottom of the screen, whatever stood below it.
    const away = Math.max(panel.offsetHeight, Math.round(screenBottom - rest));
    const flight = options.flight;
    panel.style.transform = `translateY(${from}px)`;
    const stop = glide({
      duration: flight ? Math.max(1, flight.duration * (1 - flight.t)) : options.ms,
      easing: flight ? (share) => share : LEAVE_CURVE,
      onFrame: (share) => {
        // A dragged window keeps the curve its flight began with.
        const eased = flight
          ? (flight.easing(flight.t + share * (1 - flight.t)) - flight.easing(flight.t)) /
            (1 - flight.easing(flight.t) || 1)
          : share;
        panel.style.transform = `translateY(${from + (away - from) * eased}px)`;
        if (scrim) scrim.style.opacity = String(1 - share);
      },
      onDone: remove,
    });
    leavingCopies.set(copy, stop);
  });
}
