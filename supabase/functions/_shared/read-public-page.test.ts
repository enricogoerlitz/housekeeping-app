import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { isPinterestUrl, pinOf } from './pinterest.ts';
import { PAGE_READ_LIMITS, readPublicPage } from './read-public-page.ts';
import { robotsAllow } from './robots.ts';

// Spec 0069, REQ-016: the agent's own page reader and its Pinterest reader. Only what a page serves
// openly: robots.txt is kept, no login wall is passed, internal addresses and huge pages are refused.

const PAGE = 'https://rezepte.example/curry';
const PIN = 'https://www.pinterest.de/pin/123/';
const LONG = 'Zwiebeln würfeln und in Öl glasig dünsten. '.repeat(10);

type Reply = () => Response;
const html =
  (body: string): Reply =>
  () =>
    new Response(body, { headers: { 'content-type': 'text/html; charset=utf-8' } });
const text =
  (body: string): Reply =>
  () =>
    new Response(body, { headers: { 'content-type': 'text/plain' } });

function deps(replies: Record<string, Reply>, addresses: Record<string, string[]> = {}) {
  const asked: string[] = [];
  return {
    asked,
    fetch: (async (input: RequestInfo | URL) => {
      asked.push(String(input));
      return replies[String(input)]?.() ?? new Response('', { status: 404 });
    }) as typeof fetch,
    resolveDns: async (host: string) => addresses[host] ?? ['93.184.215.14'],
  };
}

beforeEach(() => vi.spyOn(console, 'error').mockImplementation(() => {}));
afterEach(() => vi.restoreAllMocks());

describe('robotsAllow', () => {
  const robots = `# Kommentar
User-agent: GPTBot
Disallow: /

User-agent: *
Disallow: /konto
Disallow: /*.pdf$
Allow: /konto/hilfe`;

  it('REQ-016: keeps the rules for everyone; the longest rule decides', () => {
    expect(robotsAllow(robots, '/rezepte/1')).toBe(true);
    expect(robotsAllow(robots, '/konto/daten')).toBe(false);
    expect(robotsAllow(robots, '/konto/hilfe/1')).toBe(true);
    expect(robotsAllow(robots, '/karte.pdf')).toBe(false);
    expect(robotsAllow(robots, '/karte.pdf?x=1')).toBe(true);
    expect(robotsAllow('', '/x')).toBe(true);
  });

  it('a group of its own for the app goes before the one for everyone', () => {
    const own = 'User-agent: *\nAllow: /\n\nUser-agent: HousekeepingApp\nDisallow: /';
    expect(robotsAllow(own, '/x')).toBe(false);
  });

  it('a hostile rule costs no time', () => {
    const started = Date.now();
    robotsAllow(`User-agent: *\nDisallow: /${'*a'.repeat(20_000)}`, `/${'a'.repeat(5000)}`);
    expect(Date.now() - started).toBeLessThan(500);
  });
});

describe('readPublicPage', () => {
  it('REQ-016: the text of an open page, cut to its limit', async () => {
    const fake = deps({ [PAGE]: html(`<h1>Curry</h1><p>${LONG.repeat(200)}</p>`) });
    const page = await readPublicPage(PAGE, fake);
    expect(page).toMatchObject({ ok: true, url: PAGE });
    if (!page.ok) return;
    expect(page.text).toContain('Curry');
    expect(page.text.length).toBeLessThanOrEqual(PAGE_READ_LIMITS.chars);
  });

  it('REQ-016: robots.txt forbids it: the page is never asked for', async () => {
    const fake = deps({
      'https://rezepte.example/robots.txt': text('User-agent: *\nDisallow: /curry'),
      [PAGE]: html(LONG),
    });
    expect(await readPublicPage(PAGE, fake)).toEqual({ ok: false, reason: 'not_allowed' });
    expect(fake.asked).toEqual(['https://rezepte.example/robots.txt']);
  });

  it('security check G3 (finding 6): a robots.txt answering 5xx counts as unreachable, 404 as none', async () => {
    const down = deps({
      'https://rezepte.example/robots.txt': () => new Response('down', { status: 503 }),
      [PAGE]: html(LONG),
    });
    expect(await readPublicPage(PAGE, down)).toEqual({ ok: false, reason: 'unreadable' });
    expect(down.asked).toEqual(['https://rezepte.example/robots.txt']);
    const none = deps({
      'https://rezepte.example/robots.txt': () => new Response('nope', { status: 404 }),
      [PAGE]: html(LONG),
    });
    expect(await readPublicPage(PAGE, none)).toMatchObject({ ok: true });
  });

  it('a redirect to a host that forbids it gives nothing of that page', async () => {
    const other = 'https://anders.example/geheim';
    const fake = deps({
      [PAGE]: () => new Response(null, { status: 302, headers: { location: other } }),
      [other]: html(LONG),
      'https://anders.example/robots.txt': text('User-agent: *\nDisallow: /geheim'),
    });
    expect(await readPublicPage(PAGE, fake)).toEqual({ ok: false, reason: 'not_allowed' });
  });

  it('a login wall and a page without text are not readable', async () => {
    const wall = deps({ [PAGE]: () => new Response('Login', { status: 401 }) });
    expect(await readPublicPage(PAGE, wall)).toEqual({ ok: false, reason: 'unreadable' });
    const empty = deps({ [PAGE]: html('<div id="root"></div>') });
    expect(await readPublicPage(PAGE, empty)).toEqual({ ok: false, reason: 'unreadable' });
  });

  it('internal addresses are never asked for, also after a redirect', async () => {
    for (const url of [
      'https://127.0.0.1/',
      'https://169.254.169.254/latest/meta-data/',
      'https://[::1]/',
      'http://rezepte.example/',
      'https://localhost/',
    ]) {
      const fake = deps({});
      expect(await readPublicPage(url, fake), url).toEqual({ ok: false, reason: 'unreadable' });
      expect(fake.asked, url).toEqual([]);
    }
    const inside = deps({ [PAGE]: html(LONG) }, { 'rezepte.example': ['10.0.0.5'] });
    expect(await readPublicPage(PAGE, inside)).toEqual({ ok: false, reason: 'unreadable' });
    expect(inside.asked).toEqual([]);
    const hop = deps({
      [PAGE]: () => new Response(null, { status: 302, headers: { location: 'https://10.0.0.5/' } }),
    });
    expect(await readPublicPage(PAGE, hop)).toEqual({ ok: false, reason: 'unreadable' });
    expect(hop.asked).not.toContain('https://10.0.0.5/');
  });

  it('a huge page is refused', async () => {
    const fake = deps({ [PAGE]: html('x'.repeat(PAGE_READ_LIMITS.bytes + 1)) });
    expect(await readPublicPage(PAGE, fake)).toEqual({ ok: false, reason: 'unreadable' });
  });
});

describe('the Pinterest reader', () => {
  const pin = `<meta property="og:title" content="Kichererbsen-Curry &amp; Reis">
<meta property="og:description" content="Cremig und schnell">
<meta property="og:image" content="https://i.pinimg.com/a.jpg">
<meta property="og:see_also" content="${PAGE}">`;

  it('knows pins by their host, not by their name', () => {
    expect(isPinterestUrl(PIN)).toBe(true);
    expect(isPinterestUrl('https://pin.it/abc')).toBe(true);
    expect(isPinterestUrl('https://pinterest.de.boese.example/pin/1')).toBe(false);
    expect(isPinterestUrl('https://example.com/pinterest.de')).toBe(false);
  });

  it('reads title, text, picture and the page behind the pin', () => {
    expect(pinOf(pin)).toEqual({
      title: 'Kichererbsen-Curry & Reis',
      description: 'Cremig und schnell',
      imageUrl: 'https://i.pinimg.com/a.jpg',
      sourceUrl: PAGE,
    });
    expect(pinOf('<meta property="og:see_also" content="https://www.pinterest.de/x">')).toEqual({});
  });

  it('REQ-016: a pin gives its text and the recipe page behind it', async () => {
    const fake = deps({ [PIN]: html(pin), [PAGE]: html(`<p>${LONG}</p>`) });
    const page = await readPublicPage(PIN, fake);
    expect(page.ok && page.text).toContain('Kichererbsen-Curry');
    expect(page.ok && page.text).toContain('Zwiebeln würfeln');
  });

  it('the page behind a pin has the same guards; the pin itself stays readable', async () => {
    const fake = deps(
      { [PIN]: html(pin), [PAGE]: html(LONG) },
      { 'rezepte.example': ['10.0.0.5'] },
    );
    const page = await readPublicPage(PIN, fake);
    expect(page.ok && page.text).toContain('Cremig und schnell');
    expect(fake.asked).not.toContain(PAGE);
  });

  it('a pin that leads off Pinterest, or only shows the login, is not readable', async () => {
    const away = deps({
      'https://pin.it/abc': () =>
        new Response(null, { status: 302, headers: { location: 'https://boese.example/' } }),
    });
    expect(await readPublicPage('https://pin.it/abc', away)).toMatchObject({ ok: false });
    expect(away.asked).not.toContain('https://boese.example/');
    const login = deps({ [PIN]: html('<title>Pinterest</title><p>Melde dich an</p>') });
    expect(await readPublicPage(PIN, login)).toEqual({ ok: false, reason: 'unreadable' });
  });
});

// Nachtrag spec 0069 (11.12.2026): a TikTok page is drawn by script, its plain text is too short.
// read_page reads it like "Mit KI ausfüllen" (spec 0040): description and subtitles from the
// page's own JSON, only on TikTok and its CDNs, robots.txt of the link and the video page kept.
describe('the TikTok reader', () => {
  const SHORT = 'https://vm.tiktok.com/ZGd44Fkha/';
  const VIDEO = 'https://www.tiktok.com/@koch/video/7717775273915206934';
  const SUB = 'https://v16-webapp.tiktokcdn-eu.com/sub/de/?a=1988';
  const video = (desc: string) => {
    const item = {
      id: '7717775273915206934',
      desc,
      author: { uniqueId: 'koch' },
      video: { subtitleInfos: [{ LanguageCodeName: 'deu-DE', Format: 'webvtt', Url: SUB }] },
    };
    const data = {
      __DEFAULT_SCOPE__: { 'webapp.video-detail': { itemInfo: { itemStruct: item } } },
    };
    return `<html><head><script id="__UNIVERSAL_DATA_FOR_REHYDRATION__" type="application/json">${JSON.stringify(data)}</script></head><body><div id="app"></div></body></html>`;
  };
  const moved =
    (location: string): Reply =>
    () =>
      new Response(null, { status: 301, headers: { location } });
  const subtitles = text('WEBVTT\n\n00:00:00.160 --> 00:00:01.800\nHack mit Milch verkneten\n');

  it('Nachtrag 0069: a TikTok short link gives the description and the subtitles', async () => {
    const fake = deps({
      [SHORT]: moved(`${VIDEO}?_r=1&_t=x`),
      [`${VIDEO}?_r=1&_t=x`]: html(video('Pfefferbrötchen: 6 Brötchen, 500 g Hackfleisch')),
      [SUB]: subtitles,
    });
    const page = await readPublicPage(SHORT, fake);
    expect(page).toMatchObject({ ok: true, url: VIDEO });
    if (!page.ok) return;
    expect(page.text).toContain('Beschreibung: Pfefferbrötchen: 6 Brötchen, 500 g Hackfleisch');
    expect(page.text).toContain('Untertitel: Hack mit Milch verkneten');
  });

  it('Nachtrag 0069: robots.txt of the link or of the video page forbids it: not read', async () => {
    const link = deps({
      'https://vm.tiktok.com/robots.txt': text('User-agent: *\nDisallow: /'),
      [SHORT]: moved(VIDEO),
    });
    expect(await readPublicPage(SHORT, link)).toEqual({ ok: false, reason: 'not_allowed' });
    expect(link.asked).toEqual(['https://vm.tiktok.com/robots.txt']);
    const page = deps({
      'https://www.tiktok.com/robots.txt': text('User-agent: *\nDisallow: /@'),
      [SHORT]: moved(VIDEO),
      [VIDEO]: html(video('Pfefferbrötchen')),
      [SUB]: subtitles,
    });
    expect(await readPublicPage(SHORT, page)).toEqual({ ok: false, reason: 'not_allowed' });
  });

  it('Nachtrag 0069: a TikTok link that leaves TikTok, or a page without the video, is not readable', async () => {
    const away = deps({ [SHORT]: moved('https://boese.example/') });
    expect(await readPublicPage(SHORT, away)).toEqual({ ok: false, reason: 'unreadable' });
    expect(away.asked).not.toContain('https://boese.example/');
    const shell = deps({ [SHORT]: moved(VIDEO), [VIDEO]: html('<div id="app"></div>') });
    expect(await readPublicPage(SHORT, shell)).toEqual({ ok: false, reason: 'unreadable' });
    const inside = deps({ [SHORT]: moved(VIDEO) }, { 'vm.tiktok.com': ['10.0.0.5'] });
    expect(await readPublicPage(SHORT, inside)).toEqual({ ok: false, reason: 'unreadable' });
    expect(inside.asked).toEqual([]);
  });
});
