import { glide } from './glide';

/** How long the old page fades, and how long it waits at most for the new page's photos. */
const FADE_MS = 260;
const PHOTOS_MS = 400;

/**
 * Changes what a page shows with a crossfade (spec 0090, REQ-010, U-37): an inert copy of the page
 * (`Screen`, around `anchor`) as it stands now lies over it, `change` runs underneath, and the copy
 * fades once the new page's photos are there (at most PHOTOS_MS), so no empty card shows. Outside
 * a page, or off the web, `change` just runs.
 */
export function crossfadeScreen(anchor: unknown, change: () => void): void {
  const page =
    typeof Element !== 'undefined' && anchor instanceof Element
      ? anchor.closest('[data-screen]')
      : null;
  if (typeof document === 'undefined' || !(page instanceof HTMLElement)) {
    change();
    return;
  }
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
  change();
  const started = Date.now();
  const fade = () =>
    glide({
      duration: FADE_MS,
      onFrame: (share) => {
        copy.style.opacity = String(1 - share);
      },
      onDone: () => copy.remove(),
    });
  const waitForPhotos = () => {
    const loading = [...page.querySelectorAll('img')].some((image) => !image.complete);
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
