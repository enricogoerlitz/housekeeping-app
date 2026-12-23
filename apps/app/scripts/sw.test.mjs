// Spec 0093, REQ-003 (ADR-0023): the service worker keeps one store across versions. It runs here
// in a sandbox with an in-memory Cache Storage and a recorded fetch, one sandbox per version.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const appDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const template = readFileSync(path.join(appDir, 'scripts/sw-template.js'), 'utf8');
const ORIGIN = 'https://house.example';

/** Cache Storage in memory, shared by the workers of one "device". */
function memoryCaches() {
  const stores = new Map();
  const keyOf = (request) => (typeof request === 'string' ? request : request.url);
  function open(name) {
    if (!stores.has(name)) stores.set(name, new Map());
    const entries = stores.get(name);
    return {
      async match(request) {
        const hit = entries.get(new URL(keyOf(request), ORIGIN).href);
        return hit ? hit.clone() : undefined;
      },
      async put(request, response) {
        entries.set(new URL(keyOf(request), ORIGIN).href, response.clone());
      },
      async delete(request) {
        return entries.delete(new URL(keyOf(request), ORIGIN).href);
      },
      async keys() {
        return [...entries.keys()].map((url) => new Request(url));
      },
    };
  }
  return {
    stores,
    api: {
      open: async (name) => open(name),
      keys: async () => [...stores.keys()],
      delete: async (name) => stores.delete(name),
      match: async () => undefined,
    },
  };
}

/** One worker build: the template with `manifest` injected, run against `device`. */
function worker(device, manifest, network = {}) {
  const listeners = {};
  const fetched = [];
  /** The cache mode of each fetch, by address (spec 0195). */
  const modes = new Map();
  const fetchFn = async (input) => {
    const url = new URL(typeof input === 'string' ? input : input.url, ORIGIN).href;
    fetched.push(url);
    modes.set(url, typeof input === 'string' ? 'default' : input.cache);
    if (network.hang) return new Promise(() => undefined);
    return new Response(`body of ${url}`, { status: 200 });
  };
  const self = {
    location: new URL(`${ORIGIN}/sw.js`),
    addEventListener: (type, listener) => {
      listeners[type] = listener;
    },
    skipWaiting: async () => undefined,
    clients: { claim: async () => undefined },
  };
  const source = template.replace('self.__WB_MANIFEST', JSON.stringify(manifest));
  vm.runInNewContext(source, {
    self,
    caches: device.api,
    fetch: fetchFn,
    Request,
    Response,
    URL,
    Promise,
    Set,
    Map,
    setTimeout,
    clearTimeout,
  });
  async function dispatch(type, init = {}) {
    let waited;
    let responded;
    const event = {
      ...init,
      waitUntil: (promise) => {
        waited = promise;
      },
      respondWith: (promise) => {
        responded = promise;
      },
    };
    listeners[type](event);
    if (waited) await waited;
    return responded;
  }
  return {
    fetched,
    modes,
    install: () => dispatch('install'),
    activate: () => dispatch('activate'),
    request: (url, mode = 'no-cors') =>
      dispatch('fetch', { request: { url: new URL(url, ORIGIN).href, method: 'GET', mode } }),
    message: (data) => dispatch('message', { data }),
  };
}

const FONT = 'assets/fonts/Inter_400Regular.51b6ad87261f18b6433ec52871ddfabc.ttf';
const OTHER_FONT = 'assets/fonts/Lora_600SemiBold.9a334f12e5bb77aa5827ed4029b3cafa.ttf';
const ICON = 'assets/icons/close-icon.808e1b1b9b53114ec2838071a7e6daa7@2x.png';

function manifest(version) {
  return [
    { url: 'index.html', revision: `index-${version}` },
    { url: 'theme-boot.js', revision: 'boot-1' },
    {
      url: `_expo/static/js/web/entry-${version === 1 ? 'aaaa' : 'bbbb'}${'0'.repeat(28)}.js`,
      revision: null,
    },
    { url: ICON, revision: null },
    { url: FONT, revision: null },
    { url: OTHER_FONT, revision: null },
  ];
}

test('AC-016: the install fetches every file but the fonts', async () => {
  const sw = worker(memoryCaches(), manifest(1));
  await sw.install();
  assert.ok(sw.fetched.some((url) => url.endsWith('/index.html')));
  assert.ok(sw.fetched.some((url) => url.includes('/entry-aaaa')));
  assert.equal(sw.fetched.filter((url) => url.endsWith('.ttf')).length, 0);
});

test('AC-014: a new version fetches only what changed; unchanged hashed files stay', async () => {
  const device = memoryCaches();
  const first = worker(device, manifest(1));
  await first.install();
  await first.activate();
  const second = worker(device, manifest(2));
  await second.install();
  assert.deepEqual(second.fetched.map((url) => new URL(url).pathname).sort(), [
    '/_expo/static/js/web/entry-bbbb0000000000000000000000000000.js',
    '/index.html',
  ]);
});

test('AC-015: the page comes from the store at once, even when the network hangs', async () => {
  const device = memoryCaches();
  const installed = worker(device, manifest(1));
  await installed.install();
  await installed.activate();
  const offline = worker(device, manifest(1), { hang: true });
  const response = await offline.request('/rezepte/abc', 'navigate');
  assert.equal(await response.text(), `body of ${ORIGIN}/index.html`);
  assert.deepEqual(offline.fetched, []);
});

test('AC-016: a font the page loads is stored and served from the store next time', async () => {
  const device = memoryCaches();
  const sw = worker(device, manifest(1));
  await sw.install();
  await sw.activate();
  const first = await sw.request(`/${FONT}`);
  assert.equal(first.status, 200);
  const fetchedBefore = sw.fetched.length;
  const again = await sw.request(`/${FONT}`);
  assert.equal(await again.text(), `body of ${ORIGIN}/${FONT}`);
  assert.equal(sw.fetched.length, fetchedBefore);
});

test('AC-016: fonts the page loaded before the worker controlled it are stored on request', async () => {
  const device = memoryCaches();
  const sw = worker(device, manifest(1));
  await sw.install();
  await sw.activate();
  await sw.message({ type: 'cache-fonts', urls: [`${ORIGIN}/${FONT}`] });
  const offline = worker(device, manifest(1), { hang: true });
  const response = await offline.request(`/${FONT}`);
  assert.equal(await response.text(), `body of ${ORIGIN}/${FONT}`);
});

test('AC-017: a navigation with index.html missing from the store stores index.html, never the visited address', async () => {
  const device = memoryCaches();
  const sw = worker(device, manifest(1));
  await sw.activate();
  const page = await sw.request('/manifest.json', 'navigate');
  assert.equal(await page.text(), `body of ${ORIGIN}/index.html`);
  assert.deepEqual(sw.fetched, [`${ORIGIN}/index.html`]);
});

test('AC-017: addresses outside the list (other origin, version.json) are never stored', async () => {
  const device = memoryCaches();
  const sw = worker(device, manifest(1));
  await sw.install();
  await sw.activate();
  const before = sw.fetched.length;
  await sw.message({
    type: 'cache-fonts',
    urls: ['https://evil.example/x.ttf', `${ORIGIN}/version.json`, 'not a url', 42],
  });
  await sw.message('cache-fonts');
  assert.equal(sw.fetched.length, before);
  assert.equal(await sw.request('/version.json'), undefined);
  assert.equal(await sw.request('https://abc.supabase.co/auth/v1/token'), undefined);
  assert.equal(await sw.request('/auth/v1/token'), undefined);
});

test('AC-018: after the new worker took over the page is the new one and gone files are removed', async () => {
  const device = memoryCaches();
  const first = worker(device, manifest(1));
  await first.install();
  await first.activate();
  await first.request(`/${FONT}`);
  // A store of the old scheme is cleared too.
  await device.api.open('housekeeping-precache-old');
  const second = worker(device, manifest(2));
  await second.install();
  await second.activate();
  const page = await second.request('/', 'navigate');
  assert.equal(await page.text(), `body of ${ORIGIN}/index.html`);
  const keys = [...device.stores.get('housekeeping-files').keys()].map((url) => new URL(url));
  assert.ok(keys.some((url) => url.searchParams.get('__rev') === 'index-2'));
  assert.ok(!keys.some((url) => url.searchParams.get('__rev') === 'index-1'));
  assert.ok(!keys.some((url) => url.pathname.includes('entry-aaaa')));
  assert.ok(
    keys.some((url) => url.pathname === `/${FONT}`),
    'the used font stays',
  );
  assert.ok(!device.stores.has('housekeeping-precache-old'));
});

test('spec 0195 AC-007: hashed files come from the HTTP cache, at install and for the fonts', async () => {
  const device = memoryCaches();
  const sw = worker(device, manifest(1));
  await sw.install();
  await sw.activate();
  await sw.message({ type: 'cache-fonts', urls: [`${ORIGIN}/${FONT}`] });
  const entry = `${ORIGIN}/_expo/static/js/web/entry-aaaa${'0'.repeat(28)}.js`;
  assert.equal(sw.modes.get(entry), 'default');
  assert.equal(sw.modes.get(`${ORIGIN}/${ICON}`), 'default');
  assert.equal(sw.modes.get(`${ORIGIN}/${FONT}`), 'default');
});

test('spec 0195 AC-008: files with a revision are fetched fresh, past the HTTP cache', async () => {
  const sw = worker(memoryCaches(), manifest(1));
  await sw.install();
  assert.equal(sw.modes.get(`${ORIGIN}/index.html`), 'reload');
  assert.equal(sw.modes.get(`${ORIGIN}/theme-boot.js`), 'reload');
});
