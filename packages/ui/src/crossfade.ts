import { cubicBezier, glide } from './glide';

/** How long the old page fades, and how long it waits at most for the new page's photos. */
const FADE_MS = 260;
const PHOTOS_MS = 400;
const CROSSFADE_CURVE = cubicBezier(0.25, 0.1, 0.25, 1);
/** How long the copy waits at most for its own photos. */
const DECODE_MS = 150;
/** As long, while a window still leaves over the page (spec 0116, R-21): about its flight. */
const LEAVING_DECODE_MS = 280;

/**
 * Changes what a page shows with a crossfade (spec 0090, REQ-010, U-37): an inert copy of the page
 * (`Screen`, around `anchor`) as it stands now lies over it, `change` runs underneath, and the copy
 * fades once the new page's photos are there (at most PHOTOS_MS), so no empty card shows. Outside
 * a page, or off the web, `change` just runs.
 */
export function crossfadeScreen(
  anchor: unknown,
  change: () => void,
  /** Runs as the fade starts, e.g. the toast that names the change (spec 0090, N-18). */
  onFade?: () => void,
  /**
   * Spec 0116, REQ-003 (R-21): called at once with the fade; for a change made behind a window
   * that leaves now (`afterSheetLeaves`). The page changes under its copy while the window goes,
   * and the copy fades as soon as the window is out: before, the page stood still for about
   * 0.3 s after it, while the copy's photos were drawn and the new page rendered.
   */
  fadeAfter?: (then: () => void) => void,
  /**
   * Spec 0171, REQ-010 (BL-07): runs once the copy is gone and the new page stands, e.g. a toast
   * that finds its place on the page as it is then, not under the fading copy.
   */
  onFaded?: () => void,
): void {
  const page =
    typeof Element !== 'undefined' && anchor instanceof Element
      ? anchor.closest('[data-screen]')
      : null;
  if (typeof document === 'undefined' || !(page instanceof HTMLElement)) {
    // No page to copy: the change waits for the window, as before (REQ-010).
    const now = () => {
      change();
      onFade?.();
      onFaded?.();
    };
    if (fadeAfter) fadeAfter(now);
    else now();
    return;
  }
  const root = page;
  let windowGone = fadeAfter === undefined;
  let fadeWhenGone: (() => void) | undefined;
  fadeAfter?.(() => {
    windowGone = true;
    fadeWhenGone?.();
  });
  const box = page.getBoundingClientRect();
  const copy = page.cloneNode(true) as HTMLElement;
  // A clone starts at the top of every scroll area: the places are taken now.
  const scrolled: [number, number][] = [];
  page.querySelectorAll('*').forEach((element, index) => {
    if (element.scrollTop > 0) scrolled.push([index, element.scrollTop]);
  });
  copy.setAttribute('inert', '');
  copy.setAttribute('aria-hidden', 'true');
  copy.setAttribute('data-crossfade', '');
  copy.removeAttribute('data-testid');
  copy.querySelectorAll('[id]').forEach((element) => element.removeAttribute('id'));
  copy
    .querySelectorAll('[data-testid]')
    .forEach((element) => element.removeAttribute('data-testid'));
  Object.assign(copy.style, {
    position: 'fixed',
    top: `${box.top}px`,
    left: `${box.left}px`,
    width: `${box.width}px`,
    height: `${box.height}px`,
    margin: '0',
    pointerEvents: 'none',
    zIndex: '1',
  });
  document.body.appendChild(copy);
  const elements = copy.querySelectorAll('*');
  for (const [index, value] of scrolled) {
    const element = elements[index];
    if (element) element.scrollTop = value;
  }
  // A cloned photo is drawn anew: the copy shows only once its photos are, else its cards stood
  // empty over the page for a few frames (iPhone simulator).
  const photos = [...copy.querySelectorAll('img')].filter(
    (image) => typeof image.decode === 'function',
  );
  // Behind a leaving window the change waits for one drawn frame: the window's flight is on the
  // compositor by then, and the long re-render does not hold it at its start (REQ-002).
  const begin = () => {
    if (fadeAfter && typeof requestAnimationFrame !== 'undefined')
      requestAnimationFrame(() => setTimeout(swap, 0));
    else swap();
  };
  if (photos.length === 0) {
    begin();
    return;
  }
  copy.style.opacity = '0';
  const decoded = Promise.all(photos.map((image) => image.decode().catch(() => undefined)));
  // Behind a leaving window there is time: its photos are drawn before the copy shows (R-21).
  const late = new Promise((resolve) =>
    setTimeout(resolve, fadeAfter ? LEAVING_DECODE_MS : DECODE_MS),
  );
  void Promise.race([decoded, late]).then(() => {
    copy.style.opacity = '1';
    begin();
  });

  function swap() {
    change();
    const started = Date.now();
    const fade = () => {
      onFade?.();
      glide({
        duration: FADE_MS,
        // Visibly from the first frame, with the toast that names the change (N-18).
        easing: CROSSFADE_CURVE,
        onFrame: (share) => {
          copy.style.opacity = String(1 - share);
        },
        onDone: () => {
          copy.remove();
          onFaded?.();
        },
      });
    };
    const waitForPhotos = () => {
      if (!windowGone) {
        fadeWhenGone = waitForPhotos;
        return;
      }
      const loading = [...root.querySelectorAll('img')].some((image) => !image.complete);
      if (
        !loading ||
        Date.now() - started > PHOTOS_MS ||
        typeof requestAnimationFrame === 'undefined'
      )
        fade();
      else requestAnimationFrame(waitForPhotos);
    };
    // The new page draws in the frames after the change; its photos are looked at from then on.
    if (typeof requestAnimationFrame === 'undefined') waitForPhotos();
    else requestAnimationFrame(() => requestAnimationFrame(waitForPhotos));
  }
}
