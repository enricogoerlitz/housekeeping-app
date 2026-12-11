// The agent's own page reader (spec 0069, REQ-016), the fallback when Foundry's web search gives
// nothing good; no Google results. It reads only what a page serves openly: the SSRF guard of
// fetch-public.ts, a size and a time limit, robots.txt of every host that answers, and a page behind
// a sign-in (401, 403, no text) is "not readable", never worked around.
import { fetchPublic, PublicFetchError, type PublicFetchDeps } from './fetch-public.ts';
import { pageText } from './page-text.ts';
import { isPinterestHost, isPinterestUrl, pinOf } from './pinterest.ts';
import { robotsOf } from './robots.ts';
import { isTikTokHost, readTikTok } from './tiktok.ts';

export const PAGE_READ_LIMITS = { bytes: 2 * 1024 * 1024, chars: 12_000, timeoutMs: 8000 } as const;
const REDIRECTS = 3;
/** pin.it goes over a few addresses of Pinterest. */
const PIN_REDIRECTS = 5;
/** Less text than this is a sign-in page or an empty shell. */
const MIN_CHARS = 100;

export type PublicPage =
  { ok: true; url: string; text: string } | { ok: false; reason: 'not_allowed' | 'unreadable' };

const UNREADABLE = { ok: false, reason: 'unreadable' } as const;
const NOT_ALLOWED = { ok: false, reason: 'not_allowed' } as const;

type Loaded = { ok: true; url: string; html: string } | Exclude<PublicPage, { ok: true }>;

async function load(address: string, deps: PublicFetchDeps): Promise<Loaded> {
  const pin = isPinterestUrl(address);
  const robots = await robotsOf(address, deps);
  if (robots !== 'allowed') return robots === 'forbidden' ? NOT_ALLOWED : UNREADABLE;
  try {
    const page = await fetchPublic(
      address,
      {
        maxBytes: PAGE_READ_LIMITS.bytes,
        contentTypes: ['text/html', 'application/xhtml+xml', 'text/plain'],
        timeoutMs: PAGE_READ_LIMITS.timeoutMs,
        maxRedirects: pin ? PIN_REDIRECTS : REDIRECTS,
        ...(pin ? { allowHost: isPinterestHost } : {}),
      },
      deps,
    );
    // Redirected: the rules of the address that answered count too.
    if (page.url !== new URL(address).href && (await robotsOf(page.url, deps)) !== 'allowed')
      return NOT_ALLOWED;
    const raw = new TextDecoder().decode(page.bytes);
    return {
      ok: true,
      url: page.url,
      html: page.contentType === 'text/plain' ? `<pre>${raw}</pre>` : raw,
    };
  } catch (error) {
    if (!(error instanceof PublicFetchError)) throw error;
    // Only the reason, never the address.
    console.error('agent_page_unread', { reason: error.reason });
    return UNREADABLE;
  }
}

async function readPage(address: string, deps: PublicFetchDeps): Promise<PublicPage> {
  const page = await load(address, deps);
  if (!page.ok) return page;
  const text = pageText(page.html, PAGE_READ_LIMITS.chars);
  return text.length < MIN_CHARS ? UNREADABLE : { ok: true, url: page.url, text };
}

/** A pin: its own words, then the page it leads to when that one may be read. */
async function readPin(address: string, deps: PublicFetchDeps): Promise<PublicPage> {
  const page = await load(address, deps);
  if (!page.ok) return page;
  const pin = pinOf(page.html);
  if (!pin.title && !pin.description) return UNREADABLE;
  const source = pin.sourceUrl ? await readPage(pin.sourceUrl, deps) : undefined;
  const lines = [
    pin.title,
    pin.description,
    pin.sourceUrl ? `Seite hinter dem Pin: ${pin.sourceUrl}` : undefined,
    source?.ok ? source.text : undefined,
  ];
  const text = lines.filter(Boolean).join('\n').slice(0, PAGE_READ_LIMITS.chars);
  return { ok: true, url: page.url, text };
}

function isTikTokUrl(address: string): boolean {
  try {
    return isTikTokHost(new URL(address).hostname);
  } catch {
    return false;
  }
}

/**
 * A TikTok video (Nachtrag 11.12.2026): its page is drawn by script, so its plain text is empty.
 * Read like "Mit KI ausfüllen" (spec 0040): description and subtitles from the page's JSON, every
 * request on TikTok and its CDNs; robots.txt of the link and of the video page it leads to.
 */
async function readTikTokVideo(address: string, deps: PublicFetchDeps): Promise<PublicPage> {
  const robots = await robotsOf(address, deps);
  if (robots !== 'allowed') return robots === 'forbidden' ? NOT_ALLOWED : UNREADABLE;
  const video = await readTikTok(address, deps);
  if (
    video.resolvedUrl &&
    video.resolvedUrl !== new URL(address).href &&
    (await robotsOf(video.resolvedUrl, deps)) !== 'allowed'
  )
    return NOT_ALLOWED;
  if (!video.text) return UNREADABLE;
  return {
    ok: true,
    url: video.resolvedUrl ?? address,
    text: video.text.slice(0, PAGE_READ_LIMITS.chars),
  };
}

export function readPublicPage(address: string, deps: PublicFetchDeps): Promise<PublicPage> {
  if (isPinterestUrl(address)) return readPin(address, deps);
  if (isTikTokUrl(address)) return readTikTokVideo(address, deps);
  return readPage(address, deps);
}
