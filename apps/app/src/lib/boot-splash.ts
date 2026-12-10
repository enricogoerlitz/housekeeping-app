import { Platform } from 'react-native';

// The static splash of index.html (spec 0093, REQ-004): the name and a bar until the app can show
// the login or the overview. Spec 0118, REQ-009 (R-16): it stays through the app's own start
// (fonts, session, cache), so there is no second picture, and fades out over the first screen.

/** As long as the fade-out of index.html's `#boot-splash` (its `transition` there). */
const FADE_OUT_MS = 220;

/** Whether the static splash still stands (always false off the web). */
export function bootSplashShown(): boolean {
  if (Platform.OS !== 'web' || typeof document === 'undefined') return false;
  return document.getElementById('boot-splash') !== null;
}

/** Fades the static splash out over the screen beneath it, then takes it away. */
export function removeBootSplash(): void {
  if (Platform.OS !== 'web' || typeof document === 'undefined') return;
  const splash = document.getElementById('boot-splash');
  if (!splash || splash.classList.contains('boot-leaving')) return;
  splash.classList.add('boot-leaving');
  // Two frames later the screen beneath has painted: the fade shows it, not an empty page.
  requestAnimationFrame(() =>
    requestAnimationFrame(() => {
      splash.classList.add('boot-leave');
      setTimeout(() => {
        splash.remove();
        document.getElementById('boot-splash-style')?.remove();
      }, FADE_OUT_MS);
    }),
  );
}
