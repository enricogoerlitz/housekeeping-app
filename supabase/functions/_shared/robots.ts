// robots.txt for the pages the agent reads on its own (spec 0069, REQ-016): a page whose site asks
// machines to stay away is not read.
import { fetchPublic, PublicFetchError, type PublicFetchDeps } from './fetch-public.ts';

/** The product token of our user agent (fetch-public.ts). */
const AGENT = 'housekeepingapp';
const MAX_BYTES = 256 * 1024;
const TIMEOUT_MS = 4000;
const MAX_RULES = 1000;
const MAX_PATTERN = 500;

/** `*` is any text, `$` at the end the end of the path; indexOf only, so it costs linear time. */
function matches(pattern: string, path: string): boolean {
  const atEnd = pattern.endsWith('$');
  const [first = '', ...rest] = (atEnd ? pattern.slice(0, -1) : pattern).split('*');
  if (!path.startsWith(first)) return false;
  if (rest.length === 0) return !atEnd || path === first;
  const last = atEnd ? rest.pop()! : undefined;
  let at = first.length;
  for (const part of rest) {
    const found = path.indexOf(part, at);
    if (found === -1) return false;
    at = found + part.length;
  }
  return last === undefined || (path.length - last.length >= at && path.endsWith(last));
}

/** Whether `path` (with its query) may be read: the app's own group, else the one for everyone. */
export function robotsAllow(robots: string, path: string): boolean {
  const groups = new Map<string, { allow: boolean; pattern: string }[]>();
  let current: string[] = [];
  let naming = false;
  let rules = 0;
  for (const line of robots.split(/\r?\n/)) {
    const text = line.split('#')[0]!;
    const colon = text.indexOf(':');
    if (colon === -1) continue;
    const field = text.slice(0, colon).trim().toLowerCase();
    const value = text.slice(colon + 1).trim();
    if (field === 'user-agent') {
      if (!naming) current = [];
      naming = true;
      current.push(value.toLowerCase());
      if (!groups.has(value.toLowerCase())) groups.set(value.toLowerCase(), []);
    } else if (field === 'allow' || field === 'disallow') {
      naming = false;
      rules += 1;
      // An empty Disallow forbids nothing.
      if (value === '' || rules > MAX_RULES) continue;
      const rule = { allow: field === 'allow', pattern: value.slice(0, MAX_PATTERN) };
      for (const agent of current) groups.get(agent)?.push(rule);
    }
  }
  let decided: { allow: boolean; pattern: string } | undefined;
  for (const rule of groups.get(AGENT) ?? groups.get('*') ?? []) {
    const longer = rule.pattern.length - (decided?.pattern.length ?? -1);
    if ((longer > 0 || (longer === 0 && rule.allow)) && matches(rule.pattern, path)) decided = rule;
  }
  return decided?.allow ?? true;
}

/**
 * A site without a robots.txt allows; one whose robots.txt cannot be reached is left alone, also
 * when it answers 5xx (security check G3: a broken server is no permission).
 */
export async function robotsOf(
  address: string,
  deps: PublicFetchDeps,
): Promise<'allowed' | 'forbidden' | 'unreachable'> {
  let url: URL;
  try {
    url = new URL(address);
  } catch {
    return 'unreachable';
  }
  try {
    const robots = await fetchPublic(
      new URL('/robots.txt', url).href,
      { maxBytes: MAX_BYTES, contentTypes: ['text/plain'], timeoutMs: TIMEOUT_MS, maxRedirects: 2 },
      deps,
    );
    const rules = new TextDecoder().decode(robots.bytes);
    return robotsAllow(rules, `${url.pathname}${url.search}`) ? 'allowed' : 'forbidden';
  } catch (error) {
    if (!(error instanceof PublicFetchError)) throw error;
    const none =
      error.reason === 'wrong_type' ||
      (error.reason === 'http_status' && (error.status === undefined || error.status < 500));
    return none ? 'allowed' : 'unreachable';
  }
}
