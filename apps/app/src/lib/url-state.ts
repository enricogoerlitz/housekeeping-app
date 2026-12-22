import {
  CLOSING_LOCK_MAX_MS,
  closingPatch,
  forgetPlace,
  EMPTY_PLACE,
  isOwnWindowOnTop,
  openedFromTab,
  openerOf,
  keptOpener,
  originBackPlan,
  originFor as originForPlace,
  pageTransition,
  pageParamsBefore,
  pageQuery,
  paramsWhileClosing,
  placeAfter,
  replacingPlace,
  readPageParams,
  tabPressAction,
  windowClosedByBack,
  type KeptOpener,
  type Origin,
  type PageKey,
  type PageParams,
  type PlaceState,
  type WindowEntry,
} from '@housekeeping/core';
import { useToday } from '@housekeeping/api';
import {
  Redirect,
  useGlobalSearchParams,
  useIsFocused,
  useLocalSearchParams,
  useNavigation,
  usePathname,
  useRouter,
  type Href,
} from 'expo-router';
import {
  createContext,
  createElement,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from 'react';
import { scrollShownToTop } from '@housekeeping/ui';
import { leaveToStartPage } from '@/features/shell/stack-transition';
import { Platform } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';

// Spec 0019 "Zustand in der Adresse": the only place of the app that reads route parameters
// (AC-054). Pages read and write their parameters through `usePageParams`, with the names and
// values of the list in core (`PAGE_PARAMS`), and follow one history rule (Decision 4): view,
// filter, search, sort, paging and the selection on wide screens replace the current entry;
// opening a window adds one, so the browser's Back, the swipe back, Escape, a tap outside and ✕
// close it alike (REQ-013). The decisions are pure functions in core (place.ts); this file only
// connects them to the router and the browser history.

type Raw = Record<string, string | string[] | undefined>;
type Query = Record<string, string | string[] | undefined>;

const isWeb = Platform.OS === 'web' && typeof window !== 'undefined';

// ---------- Windows in the browser history ----------

const windows: WindowEntry[] = [];
// Between ✕ (history back) and the popstate that restores the page, a change of parameters would
// be undone by that restore: it waits and applies after it (e.g. selecting what the window
// just created).
let closingWindow = false;
const afterClose: (() => void)[] = [];

// Spec 0174, REQ-004 (F6-05, E6-04): the parameters a window closed by ✕ leaves behind, read by its
// page from the tap on until the address has them (`paramsWhileClosing`).
let closing: { page: PageKey; patch: Record<string, unknown>; since: number } | undefined;
const closingListeners = new Set<() => void>();
let closingEnd: ReturnType<typeof setTimeout> | undefined;
function setClosing(next: Omit<NonNullable<typeof closing>, 'since'> | undefined): void {
  if (closing === next) return;
  clearTimeout(closingEnd);
  const lock = next && { ...next, since: Date.now() };
  closing = lock;
  // Spec 0187 (C10-03): ends by itself, also when the page that would clear it is gone.
  if (lock)
    closingEnd = setTimeout(() => {
      if (closing === lock) setClosing(undefined);
    }, CLOSING_LOCK_MAX_MS);
  for (const listener of [...closingListeners]) listener();
}
function subscribeClosing(listener: () => void): () => void {
  closingListeners.add(listener);
  return () => closingListeners.delete(listener);
}
// A lock past its time counts no more, also before its timer has told the pages.
const closingNow = () =>
  closing && closingPatch(closing, closing.page, Date.now()) ? closing : undefined;
/** How long a closed window's parameters must stay away before the page reads the address alone. */
const ADDRESS_SETTLE_MS = 250;
const notClosing = () => undefined;

function location(): string {
  return window.location.pathname + window.location.search + window.location.hash;
}
function entryId(): unknown {
  return (window.history.state as { id?: unknown } | null)?.id;
}

/** The Navigation API's part used here (Chromium; Safari since 26.2). */
interface NavigationKeys {
  currentEntry: { key: string } | null;
  addEventListener(
    type: 'navigate',
    listener: (event: Event & { navigationType: string; destination: { key: string } }) => void,
  ): void;
}
const navigationApi = (): NavigationKeys | undefined =>
  (window as unknown as { navigation?: NavigationKeys }).navigation;
/** The browser's key of the current history entry; the router's id is shared by a window's copy. */
function entryKey(): string | undefined {
  return navigationApi()?.currentEntry?.key;
}

// Spec 0075, AC-078 (Enrico on the iPhone): a closed window's entry stays in the history ahead of
// the page; in the chat, the swipe from the right edge of the installed app (Forward) opened
// "Verlauf" again. There, Forward to such an entry changes nothing: it is cancelled where the
// browser lets it be, else the page goes back at once, and neither step reaches the router.
// Elsewhere Back and Forward reopen a window as before (spec 0029, AC-004).
const NO_FORWARD_INTO_WINDOWS: ReadonlySet<PageKey> = new Set(['ki-agent']);
const closedWindows = new Set<string>();
let bouncing = false;

// The router does not know a history entry that only differs in a window's parameters (it would
// remount the page to restore it). The window entry is a copy of the page's own entry; going back
// to that copy is caught here first, before the router's own listener, and only closes the window.
if (isWeb) {
  navigationApi()?.addEventListener('navigate', (event) => {
    if (
      event.navigationType === 'traverse' &&
      event.cancelable &&
      closedWindows.has(event.destination.key)
    )
      event.preventDefault();
  });
  window.addEventListener(
    'popstate',
    (event) => {
      if (bouncing) {
        bouncing = false;
        event.stopImmediatePropagation();
        return;
      }
      const key = entryKey();
      if (key !== undefined && closedWindows.has(key)) {
        event.stopImmediatePropagation();
        bouncing = true;
        window.history.back();
        return;
      }
      const top = windowClosedByBack(windows, entryId(), location());
      closingWindow = false;
      // A Back of the router's own: no window of ours closes.
      if (!top) setClosing(undefined);
      if (top) {
        windows.pop();
        if (top.key !== undefined) closedWindows.add(top.key);
        event.stopImmediatePropagation();
        top.close();
      }
      afterClose.splice(0).forEach((apply) => apply());
    },
    true,
  );
}

/** Runs `apply` once a window closing by ✕ has left the history, or at once when none is. */
export function afterWindowClosed(apply: () => void): void {
  if (closingWindow) afterClose.push(apply);
  else apply();
}

function openWindowEntry(apply: () => void, close: () => void, page: PageKey): void {
  if (!isWeb) return apply();
  const base = location();
  window.history.pushState(window.history.state, '', base);
  windows.push({
    entryId: entryId(),
    base,
    close,
    key: NO_FORWARD_INTO_WINDOWS.has(page) ? entryKey() : undefined,
  });
  apply();
}

function ownWindowOnTop(): boolean {
  return isWeb && isOwnWindowOnTop(windows, entryId(), location());
}

// ---------- Reading and writing a page's parameters ----------

export interface PageAddress<K extends PageKey> {
  /** The valid parameters of the page; invalid ones are ignored and removed (AC-034, AC-039). */
  params: PageParams<K>;
  /** Changes parameters in place (view, filter, search, sort, paging, selection). */
  replace: (patch: PageParams<K>) => void;
  /**
   * Opens a window: the address changes in a new history entry. `below` changes the entry under
   * the window too, e.g. to the view the window belongs to (spec 0036, AC-017).
   */
  open: (patch: PageParams<K>, below?: PageParams<K>) => void;
  /**
   * Closes a window: back one entry when it was opened here, otherwise (the address was loaded
   * with it) the parameters change in place, so ✕ never leaves the app (AC-042).
   */
  close: (patch: PageParams<K>) => void;
}

const PreviewAddressContext = createContext<
  { page: PageKey; params: Record<string, unknown> } | undefined
>(undefined);

/**
 * Draws a page as it would show with `params`, e.g. the neighbour tab beside a tab swipe (spec
 * 0034, REQ-007): `usePageParams(page)` inside reads these and writes nothing.
 */
export function PagePreview<K extends PageKey>(props: {
  page: K;
  params: PageParams<K>;
  children: ReactNode;
}) {
  return createElement(
    PreviewAddressContext.Provider,
    { value: { page: props.page, params: props.params as Record<string, unknown> } },
    props.children,
  );
}

const LocalAddressContext = createContext<PageAddress<PageKey> | undefined>(undefined);

/**
 * An entry shown beside another page (spec 0075, REQ-003: a recipe beside the agent's chat) keeps
 * its parameters and windows here instead of in the address: that belongs to the page, and each
 * would clear away the other's windows as unknown values.
 */
export function LocalPageParams(props: { children: ReactNode }) {
  const [params, setParams] = useState<PageParams<PageKey>>({});
  const address = useMemo(() => {
    const patch = (next: PageParams<PageKey>) => setParams((current) => ({ ...current, ...next }));
    return { params, replace: patch, open: patch, close: patch };
  }, [params]);
  return createElement(LocalAddressContext.Provider, { value: address }, props.children);
}

const ignore = () => undefined;

export function usePageParams<K extends PageKey>(page: K): PageAddress<K> {
  const preview = useContext(PreviewAddressContext);
  const previewing = preview?.page === page;
  const local = useContext(LocalAddressContext) as unknown as PageAddress<K> | undefined;
  const raw = useLocalSearchParams<Raw>();
  // On the page's own route: router.setParams would set them on the focused route above it.
  const navigation = useNavigation();
  const rawKey = JSON.stringify(raw);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- the parameters' content, not identity
  const read = useMemo(() => readPageParams(page, raw), [page, rawKey]);

  const setParams = useCallback(
    (query: Query) => (navigation.setParams as unknown as (params: Query) => void)(query),
    [navigation],
  );
  const replace = useCallback(
    (patch: PageParams<K>) => {
      afterWindowClosed(() => setParams(pageQuery(page, patch)));
    },
    [page, setParams],
  );

  // Invalid values and defaults leave the address (the route id stays, it is part of the path).
  const invalid = read.invalid.filter((name) => name !== 'id').join(',');
  useEffect(() => {
    if (invalid && !previewing && !local)
      setParams(Object.fromEntries(invalid.split(',').map((name) => [name, undefined])));
  }, [invalid, previewing, local, setParams]);

  const leaving = useSyncExternalStore(subscribeClosing, closingNow, notClosing);
  const pending =
    !previewing && !local && leaving?.page === page
      ? (leaving.patch as Partial<PageParams<K>>)
      : undefined;
  const shown = paramsWhileClosing(read.values, pending);
  useEffect(() => {
    if (!pending || !shown.arrived) return;
    // Spec 0180, REQ-003 (F8-04): the router may show the window's parameters once more after
    // they arrived; read with the patch until the address stood still for a moment.
    const settled = setTimeout(() => setClosing(undefined), ADDRESS_SETTLE_MS);
    return () => clearTimeout(settled);
  }, [pending, shown.arrived]);
  const values = shown.values;
  const open = useCallback(
    (patch: PageParams<K>, below?: PageParams<K>) => {
      // A window opened again before the address had the last closing: this one counts.
      if (closing?.page === page) setClosing(undefined);
      // Back to the entry below restores its whole address, also what changed inside the window.
      const before = pageParamsBefore(page, { ...values, ...below });
      openWindowEntry(
        () => replace(patch),
        () => replace(before),
        page,
      );
    },
    [page, replace, values],
  );
  const close = useCallback(
    (patch: PageParams<K>) => {
      // A second tap before the browser went back (a quick double tap on ✕ or beside the window)
      // would go back once more, out of the page.
      if (closingWindow) return;
      if (ownWindowOnTop()) {
        closingWindow = true;
        setClosing({ page, patch: patch as Record<string, unknown> });
        window.history.back();
      } else {
        // A window opened by a link (no entry of its own) leaves through the same guard.
        setClosing({ page, patch: patch as Record<string, unknown> });
        replace(patch);
      }
    },
    [page, replace],
  );
  if (previewing) {
    return {
      params: preview.params as PageParams<K>,
      replace: ignore,
      open: ignore,
      close: ignore,
    };
  }
  return local ?? { params: values, replace, open, close };
}

// ---------- Where the person is: sections, origins, start pages ----------

let place: PlaceState = EMPTY_PLACE;
const placeListeners = new Set<() => void>();

function subscribePlace(listener: () => void): () => void {
  placeListeners.add(listener);
  return () => placeListeners.delete(listener);
}
const placeSnapshot = () => place.current;

/** Call right before `router.replace` of a whole address (see `forgetPlace` in core). */
export function forgetCurrentPlace(): void {
  place = forgetPlace(place);
}

/**
 * Call right before `router.replace` of the page by a neighbour (a swipe through a list's entries):
 * its "Zurück" keeps the opener of the page replaced (spec 0169, REQ-005).
 */
export function replaceCurrentPage(): void {
  place = replacingPlace(place);
}

/**
 * Mount once inside the router: remembers the current address, its section and each section's
 * start page as last left (REQ-005).
 */
export function PlaceTracker(): null {
  const pathname = usePathname();
  const params = useGlobalSearchParams<Raw>();
  const key = JSON.stringify(params);
  useEffect(() => {
    // From the router, not from the browser's address: on the web the router writes that only
    // after this effect, so it would still be the page before (Zurück from "Verwalten" left "/"
    // remembered as "/verwalten", and "Übersicht" then opened "Verwalten" again).
    place = placeAfter(place, pathname, params);
    for (const listener of placeListeners) listener();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the parameters' content
  }, [pathname, key]);
  return null;
}

/** The section highlighted in the tab bar and the sidebar (REQ-006). */
export function useActiveSection(): Origin | undefined {
  return useSyncExternalStore(subscribePlace, placeSnapshot, placeSnapshot)?.section;
}

/**
 * Choosing a section in the tab bar or the sidebar: its start page, also from inside it; on that
 * start page a second tap scrolls it to the top (spec 0057, REQ-002).
 */
export function usePressSection(): (section: Origin) => void {
  const router = useRouter();
  const reducedMotion = useReducedMotion();
  const today = useToday();
  return useCallback(
    (section: Origin) => {
      const action = tabPressAction(place, section, today);
      // Spec 0114, REQ-015 and spec 0129: in the calendar or the overview away from today, its
      // "Heute".
      const toToday = action.kind === 'today' ? tabToToday[section] : undefined;
      if (toToday) {
        toToday();
        return;
      }
      if (action.kind !== 'open') {
        scrollShownToTop(!reducedMotion);
        return;
      }
      // Spec 0114, REQ-010 (R-18): the active tab again, on a page above its start page: back to it
      // like "Zurück", the page sliding out to the right.
      const current = place.current;
      if (
        current?.section === section &&
        pageTransition({ back: true, from: current.href, to: action.href }) === 'pop'
      )
        leaveToStartPage();
      router.navigate(action.href as never);
    },
    [router, reducedMotion, today],
  );
}

const tabToToday: Partial<Record<Origin, () => void>> = {};

/**
 * A start page's "Heute" for the tab bar and the sidebar while the page is shown: a tap on its
 * section there, away from today, goes to it the same way (calendar: spec 0114, REQ-015;
 * overview: spec 0129, REQ-001). A copy drawn beside a swipe (`PagePreview`) never takes it.
 */
export function useTabToday(section: Origin, toToday: () => void, shown: boolean): void {
  const latest = useRef(toToday);
  const preview = useContext(PreviewAddressContext);
  const active = shown && preview === undefined;
  useEffect(() => {
    latest.current = toToday;
  });
  useEffect(() => {
    if (!active) return undefined;
    const own = () => latest.current();
    tabToToday[section] = own;
    return () => {
      if (tabToToday[section] === own) tabToToday[section] = undefined;
    };
  }, [section, active]);
}

/**
 * The `von` for a detail page of section `own` opened from here: the current section when it is
 * another one, so the page names it and leads back to it (REQ-006).
 */
export function originFor(own: Origin): Origin | undefined {
  return originForPlace(place, own);
}

export interface OriginBack {
  section: Origin;
  /** "‹ Übersicht": the name of the origin. */
  label: string;
  back: () => void;
  /**
   * Like `back`, after the page's content was deleted (spec 0114, REQ-001): where `back` would add
   * an entry, the page's own entry is replaced, so the browser's Back never shows it again.
   */
  leave: () => void;
}

/**
 * "Zurück" of a detail page (REQ-006): to the previous entry when that is the origin (with its
 * state), otherwise to the origin's start page; never out of the app (AC-018). `von` is the
 * page's parameter, `own` its section without one.
 */
export function useOriginBack(
  von: Origin | undefined,
  own: Origin,
  /** Without `von`: the page's own list instead of the section's start, e.g. "Märkte". */
  home?: { label: string; href: string },
  /**
   * The title of the entry at the opener's address, when the page was opened from an entry of
   * its own section, e.g. a collection (spec 0088, REQ-008).
   */
  titleOf?: (openerPath: string) => string | undefined,
): OriginBack {
  const router = useRouter();
  const pathname = usePathname();
  // The address the page was opened from, as it was while the page rendered first with its
  // address (spec 0186, REQ-002: the stack may show the page again for another entry).
  const opener = useKeptOpener(pathname);
  const openerTitle = opener ? titleOf?.(opener.href.split('?')[0] ?? opener.href) : undefined;
  const plan = originBackPlan({ von, own, opener, place, home, openerTitle });
  const { historyBack, href } = plan;
  const back = useCallback(() => {
    // Also where it opens the origin anew: still a way back (spec 0082, REQ-004). The page left
    // slides out as a copy, frame by frame, also inside its own section (spec 0186, REQ-004,
    // N10-04): the stack's slide ran by the clock while the list below drew again, and its
    // first frames were all that showed of it. By the router, no Back of the browser, it slides
    // out all the same (spec 0088, REQ-003).
    leaveToStartPage();
    if (!historyBack) router.navigate(href as never);
    else if (isWeb) window.history.back();
    else router.back();
  }, [historyBack, href, router]);
  const leave = useCallback(() => {
    // Spec 0114, REQ-002 (R-20): the page slides out as a copy, frame by frame, while the deletion
    // re-renders the lists below; the stack's own slide lost its frames to that and jumped.
    // Spec 0186, REQ-007 (N10-08): the copy covers the page at once, with the question that
    // deleted it, so that question never vanishes and comes back in the copy.
    leaveToStartPage({ cover: true });
    if (!historyBack) router.replace(href as never);
    else if (isWeb) window.history.back();
    else router.back();
  }, [historyBack, href, router]);
  return { section: plan.section, label: plan.label, back, leave };
}

/**
 * Back to the section a page without its own section was opened from, named like on every other
 * page ("‹ Übersicht"); "‹ Verwalten" when it was loaded directly (the settings, review 03.12.,
 * finding 44).
 */
export function useOpenerBack(fallback: Origin): OriginBack {
  const opener = useKeptOpener(usePathname());
  return useOriginBack(opener?.section, fallback);
}

/**
 * Spec 0187, REQ-005 (B10-04): counts the openings of a page that stays mounted between them (a
 * tab outside the bar, like "Verwalten"). Shown again from one of the five tabs, the number grows:
 * as the page's `key` it starts anew, at the top and with "Zurück" to that tab. Back from a page
 * under it, the number stays and the page keeps its place.
 */
export function useOpening(): number {
  const focused = useIsFocused();
  const pathname = usePathname();
  const [seen, setSeen] = useState({ focused, count: 0 });
  if (seen.focused !== focused) {
    const anew = focused && openedFromTab(openerOf(place, pathname));
    setSeen({ focused, count: seen.count + (anew ? 1 : 0) });
  }
  return seen.count;
}

/** The opener of the page at `pathname`, kept while it shows that address. */
function useKeptOpener(pathname: string) {
  const focused = useIsFocused();
  const [kept, setKept] = useState<KeptOpener>(() => keptOpener(undefined, place, pathname));
  const now = keptOpener(kept, place, pathname, focused);
  if (now !== kept) setKept(now);
  return now.opener;
}

// ---------- Old addresses ----------

/**
 * Forwards an old address to its new path with every parameter, plus `extra` (spec 0070, REQ-011:
 * `/rezepte` and `/aktivitaeten` → `/erleben`), so bookmarks and shared links keep working.
 */
export function ForwardWithParams(props: { pathname: string; extra?: Record<string, string> }) {
  const params = useLocalSearchParams<Record<string, string>>();
  return createElement(Redirect, {
    href: { pathname: props.pathname, params: { ...params, ...props.extra } } as Href,
  });
}
