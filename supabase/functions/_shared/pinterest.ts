// A Pinterest pin as text (spec 0069, REQ-016): what the pin's page serves to anyone in its meta tags
// — title, description, picture and the page the pin leads to. No sign-in, no internal interface.
import { metaTags } from './page-meta.ts';

const MAX_TEXT = 2000;
/** Pinterest's own domains by country; a name that only contains "pinterest" is not one. */
const HOST =
  /^(?:[a-z0-9-]+\.)*pinterest\.(?:com|de|at|ch|fr|it|es|nl|ca|ie|pt|se|dk|pl|co\.uk|com\.au)$/;

export const isPinterestHost = (host: string): boolean =>
  host.toLowerCase() === 'pin.it' || HOST.test(host.toLowerCase());

export function isPinterestUrl(address: string): boolean {
  try {
    return isPinterestHost(new URL(address).hostname);
  } catch {
    return false;
  }
}

export interface Pin {
  title?: string;
  description?: string;
  imageUrl?: string;
  /** The page the pin leads to, e.g. the recipe; loaded only through the same guards. */
  sourceUrl?: string;
}

export function pinOf(html: string): Pin {
  const tags = metaTags(html);
  const text = (name: string) => tags.get(name)?.trim().slice(0, MAX_TEXT) || undefined;
  const https = (name: string) => {
    const value = text(name);
    return value?.startsWith('https://') ? value : undefined;
  };
  const source = https('og:see_also') ?? https('pinterestapp:source');
  const pin: Pin = {
    title: text('og:title'),
    description: text('og:description'),
    imageUrl: https('og:image'),
    sourceUrl: source && !isPinterestUrl(source) ? source : undefined,
  };
  return Object.fromEntries(Object.entries(pin).filter(([, value]) => value !== undefined));
}
