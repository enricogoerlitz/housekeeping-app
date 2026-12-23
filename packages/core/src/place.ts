import { periodContains, periodStart } from './calendar';
import type { ISODate } from './types';
import {
  calendarFromParams,
  readPageParams,
  SECTION_START,
  sectionOfOrigin,
  sectionOfPath,
  sectionOfStartPath,
  startPageHref,
  type Origin,
  type RawParams,
} from './url-params';

// Where the person is (spec 0019, REQ-005, REQ-006): the current address with its section and
// each section's start page as last left. The app keeps one PlaceState and feeds it every address
// the router shows; the decisions about "Zurück", the tab bar and windows in the browser history
// are the functions below (spec 0031, REQ-009).

export interface Place {
  href: string;
  section: Origin;
}

export interface PlaceState {
  current?: Place;
  /** The last address on another path, for a page that mounts after the router showed it. */
  previous?: Place;
  /**
   * The current address is being replaced (spec 0169, REQ-005): the page coming takes its place in
   * the history, so its opener is the one of the page replaced.
   */
  replacing?: boolean;
  startPages: Partial<Record<Origin, string>>;
}

const pathOf = (place: Place | undefined) => place?.href.split('?')[0];

export const EMPTY_PLACE: PlaceState = { startPages: {} };

/** The query of an address as the router holds it, without the route id that is in the path. */
export function placeQuery(params: RawParams): string {
  const pairs: string[] = [];
  for (const [name, value] of Object.entries(params)) {
    if (name === 'id' || value === undefined) continue;
    for (const entry of typeof value === 'string' ? [value] : value) {
      pairs.push(`${encodeURIComponent(name)}=${encodeURIComponent(entry)}`);
    }
  }
  return pairs.length > 0 ? `?${pairs.join('&')}` : '';
}

/** The five sections of the tab bar: their start pages always highlight themselves. */
const TAB_SECTIONS = new Set<Origin>(['uebersicht', 'essen', 'kalender', 'liste', 'haushalt']);

/**
 * The section a page highlights in the tab bar and the sidebar (spec 0057, REQ-003): the origin
 * named by `von` while "Zurück" leads there, else the page's own section. A tab's start page is
 * always its own, except "Erleben" with a restaurant or activity opened beside its list: its
 * "Zurück" leads to the origin too (`quickViewOrigin`). Replaces spec 0035, REQ-002 (highlight by the page).
 */
function highlightedSection(pathname: string, params: RawParams): Origin {
  const own = sectionOfPath(pathname);
  const start = sectionOfStartPath(pathname);
  const beside =
    start === 'essen' && (params.restaurant !== undefined || params.aktivitaet !== undefined);
  if (start !== undefined && TAB_SECTIONS.has(start) && !beside) return own;
  const von = params.von;
  return sectionOfOrigin(typeof von === 'string' ? von : undefined, own);
}

/**
 * The tab the bar marks for `section` (spec 0156, REQ-005): its own tab; a section without one in
 * `keep` keeps the tab marked before (`last`), else its home tab there (Sport's „Übungen“ hangs
 * under „Fortschritt“ on phones, R-35); any other section marks none.
 */
export function highlightedTab(input: {
  section: Origin | undefined;
  /** The tab key → the section it starts. */
  keyOf: Record<string, Origin>;
  /** The keys of the bar's tabs. */
  tabs: readonly string[];
  keep?: Partial<Record<Origin, string>>;
  last: string;
}): string {
  const { section, keyOf, tabs, keep, last } = input;
  if (section === undefined) return '';
  const own = Object.keys(keyOf).find((key) => keyOf[key] === section);
  if (own !== undefined && tabs.includes(own)) return own;
  const home = keep?.[section];
  if (home === undefined) return '';
  return tabs.includes(last) ? last : home;
}

/** The state after the router showed `pathname` with `params`. */
export function placeAfter(state: PlaceState, pathname: string, params: RawParams): PlaceState {
  const href = pathname + placeQuery(params);
  const start = sectionOfStartPath(pathname);
  return {
    current: { href, section: highlightedSection(pathname, params) },
    previous:
      state.replacing || pathOf(state.current) === pathname ? state.previous : state.current,
    startPages: start ? { ...state.startPages, [start]: startPageHref(href) } : state.startPages,
  };
}

/**
 * Before the address is replaced (back to the remembered address after signing in): the entry
 * below is then not the current address, so nothing shown so far may be an opener (AC-018). The
 * start pages stay.
 */
export function forgetPlace(state: PlaceState): PlaceState {
  return { startPages: state.startPages };
}

/**
 * Before a page replaces the one shown in the history (a swipe through a list's entries, spec
 * 0034, REQ-008): "Zurück" of the page coming leads where the replaced one's did, so it is named
 * after that opener too (spec 0169, REQ-005).
 */
export function replacingPlace(state: PlaceState): PlaceState {
  return { ...state, replacing: true };
}

/** The start page of a section as last left, without window and detail (REQ-005). */
export function sectionHref(state: PlaceState, section: Origin): string {
  return state.startPages[section] ?? SECTION_START[section];
}

/**
 * Spec 0190, REQ-005 (K11-10): an entry under "Verwalten" that is a section's start page ("KI-Agent"
 * in the standard view, "Liste" or "Haushalt" left out of the tab bar) opens it as last left, like
 * its tab would: the chat that was open stays open. Any other entry opens as named.
 */
export function manageEntryHref(state: PlaceState, href: string): string {
  const section = sectionOfStartPath(href);
  return section ? sectionHref(state, section) : href;
}

/** What a tap on a section in the tab bar or the sidebar does (spec 0057, REQ-002). */
export type TabPress = { kind: 'top' } | { kind: 'today' } | { kind: 'open'; href: string };

/**
 * A tap on `section`: on its start page as last left (no window, no detail) the page scrolls to
 * the top; anywhere else the start page opens as last left (REQ-005). The calendar away from the
 * period of `today` goes to it instead, in week, month and year (spec 0114, REQ-015); the
 * overview on another day than today as well, like its "Heute" (spec 0129, REQ-001).
 */
export function tabPressAction(state: PlaceState, section: Origin, today?: ISODate): TabPress {
  const href = sectionHref(state, section);
  if (state.current?.href !== href) return { kind: 'open', href };
  // Spec 0136: Sport's calendar is the same page under /sport/kalender.
  const shown: Origin = section === 'sportkalender' ? 'kalender' : section;
  if (today !== undefined && !showsToday(shown, href, today)) return { kind: 'today' };
  // Spec 0186, REQ-012 (N10-13): in Zuhause's week of today the tab brings today up, where the
  // week stands when it opens; a scroll to its top left today under the fold.
  if (today !== undefined && section === 'kalender' && calendarViewOf(href, today) === 'week')
    return { kind: 'today' };
  return { kind: 'top' };
}

function paramsOf(href: string): Record<string, string> {
  const raw: Record<string, string> = {};
  for (const pair of (href.split('?')[1] ?? '').split('&')) {
    const [name = '', value = ''] = pair.split('=');
    if (name !== '') raw[decodeURIComponent(name)] = decodeURIComponent(value);
  }
  return raw;
}

function calendarViewOf(href: string, today: ISODate): string {
  return calendarFromParams(readPageParams('kalender', paramsOf(href)).values, today).view;
}

function showsToday(section: Origin, href: string, today: ISODate): boolean {
  if (section !== 'kalender' && section !== 'uebersicht') return true;
  const raw = paramsOf(href);
  if (section === 'uebersicht') {
    const day = readPageParams('uebersicht', raw).values.tag;
    return day === undefined || day === today;
  }
  const { view, day } = calendarFromParams(readPageParams('kalender', raw).values, today);
  return periodContains(view, periodStart(view, day), today);
}

/**
 * The `von` for a detail page of section `own` opened from here: the current section when it is
 * another one, so the page names it and leads back to it (REQ-006).
 */
export function originFor(state: PlaceState, own: Origin): Origin | undefined {
  const section = state.current?.section;
  return section === undefined || section === own ? undefined : section;
}

/**
 * The address a page at `pathname` was opened from: the current one while the page renders
 * first. A page in a tab that mounts only after the router showed it (expo-router mounts tabs
 * lazily) finds itself as the current address; then it is the one before. After a deep link
 * there is none before, which is no origin.
 */
export function openerOf(state: PlaceState, pathname: string): Place | undefined {
  if (state.replacing)
    return state.previous && pathOf(state.previous) !== pathname ? state.previous : undefined;
  if (state.current && pathOf(state.current) !== pathname) return state.current;
  return state.previous && pathOf(state.previous) !== pathname ? state.previous : undefined;
}

/** The opener a page remembered for the address it was shown with. */
export interface KeptOpener {
  pathname: string;
  opener: Place | undefined;
}

/**
 * The opener of a page, kept while it shows the same address (spec 0186, REQ-002, N10-02): the
 * stack shows a page again for another entry when one of its kind is open already (a recipe in
 * "Erleben", then one from the calendar), and that page then names the opener at that time.
 * While another page lies over it (`focused` false), the router's address is that page's, so the
 * opener stays as it was (spec 0187, AC-006: "‹ Liste" of "Verwalten" after "Märkte").
 */
export function keptOpener(
  kept: KeptOpener | undefined,
  state: PlaceState,
  pathname: string,
  focused = true,
): KeptOpener {
  if (kept !== undefined && (kept.pathname === pathname || !focused)) return kept;
  return { pathname, opener: openerOf(state, pathname) };
}

/**
 * Spec 0187, REQ-005 (B10-04): a page that stays mounted between two openings ("Verwalten", a tab
 * outside the bar) and is shown again from one of the five tabs is opened anew: its "Zurück" names
 * that tab, and it starts at the top. Back from a page under it, it keeps its place.
 */
export function openedFromTab(opener: Place | undefined): boolean {
  return opener !== undefined && TAB_SECTIONS.has(opener.section);
}

/**
 * The quick view beside a start page's list (wide screens), opened from another section: its ✕
 * and the header's "‹ Kalender" lead back there (spec 0035, REQ-002). Without `von`, or from the
 * own section, ✕ only closes it.
 */
export function quickViewOrigin(von: Origin | undefined, own: Origin): Origin | undefined {
  return von === undefined || von === own ? undefined : von;
}

const SECTION_LABEL: Record<Origin, string> = {
  uebersicht: 'Übersicht',
  essen: 'Erleben',
  kalender: 'Kalender',
  liste: 'Liste',
  haushalt: 'Haushalt',
  verwalten: 'Verwalten',
  reisen: 'Urlaub & Reisen',
  agent: 'Agent',
  sport: 'Sport',
  trainings: 'Trainings',
  katalog: 'Übungen',
  fortschritt: 'Fortschritt',
  sportkalender: 'Kalender',
};

export interface OriginBackPlan {
  section: Origin;
  /** "‹ Übersicht": the name of the origin. */
  label: string;
  /** Back one history entry: the entry below is the origin, with its state. */
  historyBack: boolean;
  /** Otherwise this address. */
  href: string;
}

/**
 * "Zurück" of a detail page (REQ-006): to the previous entry when that is the origin or the
 * page's own list, otherwise to the origin's start page; never out of the app (AC-018). `von` is the page's parameter, `own`
 * its section without one, `home` its own list instead of the section's start (e.g. "Märkte").
 */
export function originBackPlan(input: {
  von: Origin | undefined;
  own: Origin;
  opener: Place | undefined;
  place: PlaceState;
  home?: { label: string; href: string };
  /**
   * The title of the entry of the own section the page was opened from, e.g. a collection: back
   * leads there, so "‹ Grillabend" names it (spec 0088, REQ-008).
   */
  openerTitle?: string;
  /**
   * Spec 0201, REQ-009 (SH11-14): back only to the section's start page, never to another page of
   * the section (a training opened from a training: „‹ Trainings“ leads to the list it names).
   */
  listOnly?: boolean;
}): OriginBackPlan {
  const { von, own, opener, place, home, openerTitle } = input;
  const section = von ?? own;
  const ownList = von === undefined ? home : undefined;
  const historyBack =
    opener !== undefined &&
    ((opener.section === section &&
      (input.listOnly !== true || pathOf(opener) === SECTION_START[section])) ||
      (ownList !== undefined && pathOf(opener) === ownList.href));
  const fromEntry = von === undefined && historyBack && openerTitle !== undefined;
  return {
    section,
    label: fromEntry ? openerTitle : (ownList?.label ?? SECTION_LABEL[section]),
    historyBack,
    href: ownList?.href ?? sectionHref(place, section),
  };
}

/**
 * Spec 0197, REQ-006 (D11-05): "Zurück" leads to the page "Verwalten", which on wide screens only
 * repeats the sidebar; there the page shows no "‹ Verwalten".
 */
export function backLeadsToHub(plan: OriginBackPlan): boolean {
  return plan.href.split('?')[0] === SECTION_START.verwalten;
}

/** The start pages of the tab bar: changing between them never slides (spec 0088). */
const TAB_START_PATHS = new Set([...TAB_SECTIONS].map((section) => SECTION_START[section]));

/**
 * How a change of the shown tab moves on phones (spec 0088, decision 1): forward to a page that is
 * no start page of the tab bar (a detail page, a page outside the bar) it slides in over the page
 * before, back from such a page it slides out; between start pages, and after loading, it cuts.
 */
export function pageTransition(input: {
  back: boolean;
  from: string | undefined;
  to: string;
}): 'cut' | 'push' | 'pop' {
  if (input.from === undefined) return 'cut';
  const above = (path: string) => !TAB_START_PATHS.has(path.split('?')[0] ?? path);
  if (input.back) return above(input.from) ? 'pop' : 'cut';
  return above(input.to) ? 'push' : 'cut';
}

/**
 * A window opened by the person on the web: the browser entry below it (same router entry id, the
 * address without the window) and how to tell the router that the window is closed.
 */
export interface WindowEntry {
  entryId: unknown;
  base: string;
  close: () => void;
  /**
   * The browser's own key of the window's history entry (Navigation API), where it has one: a
   * closed window's entry stays reachable by Forward, and that must not open it again (spec 0075,
   * AC-078).
   */
  key?: string;
}

/**
 * The window a browser Back closes: the top one, when Back went to the copy of its page's entry
 * below it. Any other Back belongs to the router.
 */
export function windowClosedByBack(
  windows: readonly WindowEntry[],
  entryId: unknown,
  location: string,
): WindowEntry | undefined {
  const top = windows[windows.length - 1];
  return top && entryId === top.entryId && location === top.base ? top : undefined;
}

/** True when the window shown was opened in this session: closing it goes back one entry (AC-042). */
export function isOwnWindowOnTop(
  windows: readonly WindowEntry[],
  entryId: unknown,
  location: string,
): boolean {
  const top = windows[windows.length - 1];
  return top !== undefined && entryId === top.entryId && location !== top.base;
}

/**
 * Spec 0174, REQ-004 (F6-05, E6-04): a window closed through the address is closed from the tap
 * on. `history.back()` reaches the page a few frames later; until the address has `patch`, the page
 * reads it with `patch` applied (`arrived` false), so the window renders closed in the same frame
 * as it resets and leaves with what it showed last.
 */
export function paramsWhileClosing<T extends Record<string, unknown>>(
  values: T,
  patch: Partial<T> | undefined,
): { values: T; arrived: boolean } {
  if (!patch) return { values, arrived: true };
  const arrived = Object.entries(patch).every(
    ([name, value]) => JSON.stringify(values[name]) === JSON.stringify(value),
  );
  return arrived ? { values, arrived } : { values: { ...values, ...patch }, arrived };
}

/**
 * Spec 0187 (C10-03): the longest a closed window's parameters cover the address. The page that
 * clears the lock once the address has them may unmount first (✕, then at once Back from a stack
 * page); without an end, the next arrival with a window parameter would stay covered. Spec 0209,
 * REQ-007 (C13-01): as long as a window closing by ✕ may hold the history
 * (`CLOSING_WINDOW_MAX_MS`), else the window shows again between the two ends.
 */
export const CLOSING_LOCK_MAX_MS = 3000;

/** The parameters a window closing on `page` still lays over the address, while the lock holds. */
export function closingPatch(
  lock: { page: string; patch: Record<string, unknown>; since: number } | undefined,
  page: string,
  now: number,
): Record<string, unknown> | undefined {
  if (!lock || lock.page !== page) return undefined;
  return now - lock.since < CLOSING_LOCK_MAX_MS ? lock.patch : undefined;
}
