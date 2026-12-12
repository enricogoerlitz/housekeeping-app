// Spec 0110, REQ-007 (ADR-0025): one Expo app, two web builds. EXPO_PUBLIC_APP_VARIANT chooses at
// build time: `home` (Housekeeping, the default) or `sport`. Sport gets its own name, title,
// manifest, icons, start images, theme-boot.js and output folder; everything else is the same
// export of the same code. Any other value stops the build (AC-023).

/** What differs per variant. `public` overlays the export's files (same paths, other content). */
export const VARIANTS = {
  home: { dist: 'dist', title: 'Housekeeping', startUrl: '/', public: undefined },
  sport: { dist: 'dist-sport', title: 'Sport', startUrl: '/sport', public: 'public-sport' },
};

/** The variant of `value` (EXPO_PUBLIC_APP_VARIANT); unset or empty is `home`. Throws otherwise. */
export function appVariant(value) {
  const variant = value?.trim() || 'home';
  if (!Object.hasOwn(VARIANTS, variant)) {
    throw new Error(
      `EXPO_PUBLIC_APP_VARIANT="${variant}" is unknown; allowed: ${Object.keys(VARIANTS).join(', ')}`,
    );
  }
  return variant;
}

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1']);

function isLocalUrl(value) {
  try {
    return LOCAL_HOSTS.has(new URL(value).hostname);
  } catch {
    return false;
  }
}

/**
 * Problems with the two web addresses of the environment (decision 5): each build links to the
 * other variant, so both need EXPO_PUBLIC_HOME_WEB_ORIGIN and EXPO_PUBLIC_SPORT_WEB_ORIGIN, as a
 * bare origin. Only a build against a local Supabase may leave them out (the app then uses the
 * local dev ports); a deployed build never falls back to a hard-coded address.
 */
export function webOriginProblems(env) {
  const local = isLocalUrl(env.EXPO_PUBLIC_SUPABASE_URL?.trim() ?? '');
  const problems = [];
  for (const name of ['EXPO_PUBLIC_HOME_WEB_ORIGIN', 'EXPO_PUBLIC_SPORT_WEB_ORIGIN']) {
    const value = env[name]?.trim();
    if (!value) {
      if (!local) problems.push(`${name} is not set`);
      continue;
    }
    let url;
    try {
      url = new URL(value);
    } catch {
      problems.push(`${name} is not a URL`);
      continue;
    }
    if (url.origin !== value) problems.push(`${name} must be a bare origin like https://host`);
    // Plain http only for a local build: a deployed build must never point at the device itself.
    else if (url.protocol !== 'https:' && !(local && LOCAL_HOSTS.has(url.hostname))) {
      problems.push(`${name} must use https`);
    }
  }
  return problems;
}

/**
 * The Housekeeping head of index.html → the Sport head: name, title, status bar and boot colours
 * of Volt, the icon. Each text must be there, so a changed template stops the build instead of
 * leaving Housekeeping's look in Sport.
 */
const SPORT_HEAD = [
  ['<title>Housekeeping</title>', '<title>Sport</title>'],
  [
    '<meta name="apple-mobile-web-app-title" content="Housekeeping"',
    '<meta name="apple-mobile-web-app-title" content="Sport"',
  ],
  ['<div>Housekeeping</div>', '<div>Sport</div>'],
  ['Housekeeping braucht JavaScript.', 'Sport braucht JavaScript.'],
  [
    '<link rel="icon" href="/favicon.ico"',
    '<link rel="icon" type="image/svg+xml" href="/icons/icon.svg"',
  ],
  // Volt `bg` light and dark (packages/ui/src/themes/volt.ts) instead of Markthalle's.
  ['#FAF6EE', '#F2F2EE'],
  ['#faf6ee', '#f2f2ee'],
  ['#1B1613', '#0E1013'],
  ['#1b1613', '#0e1013'],
  // The boot splash: Volt `textMuted` and ink bar in light, lime bar in dark.
  ['#6f6152', '#5a5e66'],
  ['rgba(111, 97, 82, 0.16)', 'rgba(90, 94, 102, 0.16)'],
  ['#b4411f', '#15171b'],
  ['#b5a691', '#a3a8b0'],
  ['rgba(181, 166, 145, 0.18)', 'rgba(163, 168, 176, 0.18)'],
  ['#ec8a66', '#c9f03a'],
];

/** index.html of the export for `variant`; Housekeeping's stays as it is (AC-020). */
export function variantHtml(html, variant) {
  if (variant !== 'sport') return html;
  let result = html;
  for (const [from, to] of SPORT_HEAD) {
    if (!result.includes(from)) {
      throw new Error(`index.html no longer contains ${JSON.stringify(from)} for the Sport head`);
    }
    result = result.split(from).join(to);
  }
  return result;
}

/**
 * Problems of an export as `variant` (AC-019, AC-020): title, manifest (name, start, scope, id),
 * the home-screen name and icon. `manifest` is the text of manifest.webmanifest.
 */
export function variantProblems({ variant, html, manifest }) {
  const expected = VARIANTS[variant];
  if (!expected) return [`unknown variant ${variant}`];
  const problems = [];
  const title = /<title>([^<]*)<\/title>/.exec(html)?.[1];
  if (title !== expected.title)
    problems.push(`index.html title is "${title}", not "${expected.title}"`);
  const appTitle = /name="apple-mobile-web-app-title" content="([^"]*)"/.exec(html)?.[1];
  if (appTitle !== expected.title) {
    problems.push(`apple-mobile-web-app-title is "${appTitle}", not "${expected.title}"`);
  }
  if (!html.includes('<link rel="apple-touch-icon" href="/icons/icon-180.png"')) {
    problems.push('index.html has no apple-touch-icon');
  }
  if (!html.includes('<link rel="manifest" href="/manifest.webmanifest"')) {
    problems.push('index.html does not link the manifest');
  }
  if (variant === 'sport' && /Housekeeping/.test(html)) {
    problems.push('the Sport index.html still says "Housekeeping"');
  }
  let parsed;
  try {
    parsed = JSON.parse(manifest ?? '');
  } catch {
    return [...problems, 'manifest.webmanifest is missing or not JSON'];
  }
  if (parsed.name !== expected.title || parsed.short_name !== expected.title) {
    problems.push(
      `manifest name is "${parsed.name}"/"${parsed.short_name}", not "${expected.title}"`,
    );
  }
  if (parsed.start_url !== expected.startUrl) {
    problems.push(`manifest start_url is "${parsed.start_url}", not "${expected.startUrl}"`);
  }
  if (parsed.scope !== '/') problems.push('manifest scope must be "/"');
  if (variant === 'sport' && parsed.id !== '/sport') problems.push('manifest id must be "/sport"');
  return problems;
}
