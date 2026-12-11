// Spec 0110, AC-011: the Sport build's version of public/theme-boot.js. Sport is always Volt and
// follows only light, dark or system, so the page background before the first frame is Volt's
// `bg` (packages/ui/src/themes/volt.ts; scripts/theme-boot.test.mjs keeps them equal), never
// Housekeeping's beige. An external file: the CSP allows only same-origin scripts.
(() => {
  const BG = { light: '#F2F2EE', dark: '#0E1013' };
  let settings = {};
  try {
    settings = JSON.parse(window.localStorage.getItem('housekeeping.settings.v1') || '{}') || {};
  } catch {
    // Storage can be unavailable (private mode); the system appearance applies.
  }
  const appearance = settings.appearance;
  const prefersDark = window.matchMedia?.('(prefers-color-scheme: dark)').matches;
  const mode =
    appearance === 'dark' || appearance === 'light' ? appearance : prefersDark ? 'dark' : 'light';
  const color = BG[mode];
  document.documentElement.style.backgroundColor = color;
  document.documentElement.style.colorScheme = mode;
  document.documentElement.style.setProperty('--boot-bg', color);
  for (const meta of document.querySelectorAll('meta[name="theme-color"]')) {
    meta.setAttribute('content', color);
    meta.removeAttribute('media');
  }
})();
