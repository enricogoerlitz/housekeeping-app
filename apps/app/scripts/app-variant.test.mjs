// Spec 0110, REQ-007, REQ-012: the two web builds of the one app. Pins the variant choice, the Sport
// head of index.html, the Sport manifest and what check-web-export demands of each variant.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

import {
  appVariant,
  variantHtml,
  variantProblems,
  VARIANTS,
  webOriginProblems,
} from './app-variant.mjs';

const appDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (relative) => readFileSync(path.join(appDir, relative), 'utf8');
// The template as `expo export` writes it: the app's name for %WEB_TITLE%, the favicon of app.json.
const exportedHtml = read('public/index.html')
  .replace('%WEB_TITLE%', 'Housekeeping')
  .replace('</head>', '<link rel="icon" href="/favicon.ico"/></head>');
const homeManifest = read('public/manifest.webmanifest');
const sportManifest = read('public-sport/manifest.webmanifest');

test('AC-023: an unknown EXPO_PUBLIC_APP_VARIANT stops; unset is Housekeeping', () => {
  assert.equal(appVariant(undefined), 'home');
  assert.equal(appVariant(''), 'home');
  assert.equal(appVariant('sport'), 'sport');
  assert.throws(() => appVariant('sprot'), /sprot.*unknown/);
});

test('AC-023: build:web with EXPO_PUBLIC_APP_VARIANT=sprot fails before the export', () => {
  const run = spawnSync(process.execPath, [path.join(appDir, 'scripts/build-web.mjs')], {
    env: { ...process.env, EXPO_PUBLIC_APP_VARIANT: 'sprot' },
    encoding: 'utf8',
  });
  assert.notEqual(run.status, 0);
  assert.match(run.stderr, /EXPO_PUBLIC_APP_VARIANT="sprot" is unknown/);
});

test('AC-019: the Sport head says "Sport" in Volt and nowhere "Housekeeping"', () => {
  const html = variantHtml(exportedHtml, 'sport');
  assert.match(html, /<title>Sport<\/title>/);
  assert.match(html, /apple-mobile-web-app-title" content="Sport"/);
  assert.doesNotMatch(html, /Housekeeping/);
  // Volt dark before the first frame (AC-011), not Markthalle's beige or brown.
  assert.match(html, /#0e1013/);
  assert.doesNotMatch(html, /#faf6ee|#1b1613/i);
  assert.deepEqual(variantProblems({ variant: 'sport', html, manifest: sportManifest }), []);
});

test('AC-020: the build without variant keeps the Housekeeping head and manifest', () => {
  assert.equal(variantHtml(exportedHtml, 'home'), exportedHtml);
  assert.deepEqual(
    variantProblems({ variant: 'home', html: exportedHtml, manifest: homeManifest }),
    [],
  );
  assert.equal(VARIANTS.home.dist, 'dist');
});

test('AC-019: the Sport manifest starts in /sport with its own id and the whole site as scope', () => {
  const manifest = JSON.parse(sportManifest);
  assert.equal(manifest.name, 'Sport');
  assert.equal(manifest.short_name, 'Sport');
  assert.equal(manifest.id, '/sport');
  assert.equal(manifest.start_url, '/sport');
  assert.equal(manifest.scope, '/');
  assert.equal(manifest.orientation, 'portrait');
  // Spec 0200, REQ-019: light ground first, the dark one under color_scheme_dark.
  assert.equal(manifest.background_color, '#F2F2EE');
  assert.equal(manifest.color_scheme_dark.background_color, '#0E1013');
  for (const icon of manifest.icons) {
    assert.ok(existsSync(path.join(appDir, 'public-sport', icon.src)), icon.src);
  }
});

test('AC-019: a Housekeeping manifest or title in the Sport build is a problem', () => {
  const html = variantHtml(exportedHtml, 'sport');
  assert.notDeepEqual(variantProblems({ variant: 'sport', html, manifest: homeManifest }), []);
  assert.notDeepEqual(
    variantProblems({ variant: 'sport', html: exportedHtml, manifest: sportManifest }),
    [],
  );
});

test('AC-019: the Sport build has an icon and a start image for every file Housekeeping links', () => {
  for (const href of exportedHtml.matchAll(/href="\/((?:icons|splash)\/[^"]+)"/g)) {
    assert.ok(existsSync(path.join(appDir, 'public-sport', href[1])), href[1]);
  }
});

test('decision 5: a deployed build needs both web addresses as bare https origins', () => {
  const remote = { EXPO_PUBLIC_SUPABASE_URL: 'https://abc.supabase.co' };
  assert.deepEqual(webOriginProblems(remote), [
    'EXPO_PUBLIC_HOME_WEB_ORIGIN is not set',
    'EXPO_PUBLIC_SPORT_WEB_ORIGIN is not set',
  ]);
  assert.deepEqual(
    webOriginProblems({
      ...remote,
      EXPO_PUBLIC_HOME_WEB_ORIGIN: 'https://house.kuschel-nest.de',
      EXPO_PUBLIC_SPORT_WEB_ORIGIN: 'https://sport.kuschel-nest.de',
    }),
    [],
  );
  assert.equal(
    webOriginProblems({
      ...remote,
      EXPO_PUBLIC_HOME_WEB_ORIGIN: 'http://house.kuschel-nest.de',
      EXPO_PUBLIC_SPORT_WEB_ORIGIN: 'https://sport.kuschel-nest.de/sport',
    }).length,
    2,
  );
  assert.deepEqual(webOriginProblems({ EXPO_PUBLIC_SUPABASE_URL: 'http://127.0.0.1:54321' }), []);
});

test('security check 0110: a cloud build refuses local http addresses, a local build allows them', () => {
  const local = {
    EXPO_PUBLIC_HOME_WEB_ORIGIN: 'http://localhost:8081',
    EXPO_PUBLIC_SPORT_WEB_ORIGIN: 'http://127.0.0.1:8791',
  };
  assert.deepEqual(
    webOriginProblems({ ...local, EXPO_PUBLIC_SUPABASE_URL: 'https://abc.supabase.co' }),
    ['EXPO_PUBLIC_HOME_WEB_ORIGIN must use https', 'EXPO_PUBLIC_SPORT_WEB_ORIGIN must use https'],
  );
  assert.deepEqual(
    webOriginProblems({ ...local, EXPO_PUBLIC_SUPABASE_URL: 'http://127.0.0.1:54321' }),
    [],
  );
});
