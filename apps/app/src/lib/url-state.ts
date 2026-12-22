import {
  CLOSING_LOCK_MAX_MS,
  entriesToPass,
  layerLeftByBack,
  withLayerEntry,
  withoutEntriesFrom,
  type LayerEntry,
  closingPatch,
  forgetPlace,
  EMPTY_PLACE,
  isOwnWindowOnTop,
  openedFromTab,
  openerOf,
  keptOpener,
  manageEntryHref,
  originBackPlan,
  backLeadsToHub,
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
import {
  openBackLayers,
  scrollShownToTop,
  subscribeBackLayers,
  useBreakpoint,
  type BackLayer,
} from '@housekeeping/ui';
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

/** A window's entry, with the browser's key and index of it where the Navigation API has them. */
type OwnWindow = WindowEntry & { at?: { key: string; index: number }; layer?: number };
const windows: OwnWindow[] = [];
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
interface NavigationEntry {
  key: string;
  index: number;
  url: string | null;
}
interface NavigationKeys {
  currentEntry: NavigationEntry | null;
  entries(): NavigationEntry[];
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

// ---------- Layers in the browser history (spec 0190) ----------

// A11-01, D11-01: the browser's Back closes the top layer over the page first – a window, menu,
// question, photo or the edit mode of a page (`useBackLayer` in packages/ui) – the way Escape
// does, and asks where something was typed (A11-02). A layer without an address of its own gets
// an entry here, a copy of its page's entry; only the Navigation API's key and index tell the two
// apart, so without it everything stays as before (decision 3). The decisions are in core
// (`back-layers.ts`).
const navigation = isWeb ? navigationApi() : undefined;
const layersInHistory = navigation !== undefined && typeof navigation.entries === 'function';
let layerEntries: readonly LayerEntry[] = [];
/** The key of the entry shown, known still when a popstate has already changed it. */
let shownKey = isWeb ? entryKey() : undefined;
// The app's own Backs past a closed layer's entry, on their way. Until the browser reports it,
// every write to the history waits (decision 4): else the next page lands on the entry that Back
// is about to leave.
let ownBacks = 0;
let ownBackTo: { url: string; state: unknown } | undefined;
const heldWrites: (() => void)[] = [];
let ownBackLate: ReturnType<typeof setTimeout> | undefined;
/** A Back that never arrives (it always does, within a frame) must not hold the history for long. */
const OWN_BACK_MAX_MS = 1000;
const raw = layersInHistory
  ? {
      push: window.history.pushState.bind(window.history),
      replace: window.history.replaceState.bind(window.history),
      go: window.history.go.bind(window.history),
    }
  : undefined;

function currentEntry(): NavigationEntry | undefined {
  return navigation?.currentEntry ?? undefined;
}

/** A push at `index` dropped every entry from there on: the app's records of them go too. */
function forgetEntriesFrom(index: number): void {
  layerEntries = withoutEntriesFrom(layerEntries, index);
  for (let at = windows.length - 1; at >= 0; at -= 1) {
    const place = windows[at]?.at;
    if (place && place.index >= index) windows.splice(at, 1);
  }
}

function pushEntry(url: string): void {
  (raw?.push ?? window.history.pushState.bind(window.history))(window.history.state, '', url);
  const now = currentEntry();
  if (now) forgetEntriesFrom(now.index);
  shownKey = now?.key;
}

interface SettledOptions {
  /** Also waits one task while a layer's entry is shown. */
  afterTick?: boolean;
  /** The Back of a window closing by ✕ itself, which does not wait for that closing. */
  closing?: boolean;
}

/** Runs `write` once no Back of the app's own (a layer's, a window's ✕) is on its way. */
function whenHistorySettled(write: () => void, options: SettledOptions = {}): void {
  if (!layersInHistory) return write();
  if (ownBacks > 0 || (closingWindow && !options.closing)) {
    heldWrites.push(() => whenHistorySettled(write, options));
    return;
  }
  // A window opened by a menu entry: the menu closes in the commit after the tap and leaves its
  // entry first, so the window's entry does not stay above a dead one (AC-004).
  const top = layerEntries[layerEntries.length - 1];
  if (options.afterTick && top?.layer !== undefined && top.key === entryKey()) {
    setTimeout(() => whenHistorySettled(write, { closing: options.closing }));
    return;
  }
  write();
}

function flushHeldWrites(): void {
  for (const write of heldWrites.splice(0)) write();
}

/** Back one entry, past the waiting writes: a step the app takes inside a popstate. */
function rawBack(): void {
  if (raw) raw.go(-1);
  else window.history.back();
}

function goBackOwn(steps: number): void {
  if (!raw) return;
  ownBacks += 1;
  ownBackTo = { url: location(), state: window.history.state };
  clearTimeout(ownBackLate);
  ownBackLate = setTimeout(settleOwnBack, OWN_BACK_MAX_MS);
  raw.go(-steps);
}

function settleOwnBack(): void {
  ownBacks = 0;
  clearTimeout(ownBackLate);
  shownKey = entryKey();
  // The page's address as it was on the entry left (changed while the layer was open).
  const to = ownBackTo;
  ownBackTo = undefined;
  if (to && raw && (to.url !== location() || entryId() !== (to.state as { id?: unknown })?.id))
    raw.replace(to.state, '', to.url);
  flushHeldWrites();
}

/** The popstate of the app's own Back past a closed layer. */
function ownLayerBack(event: Event): boolean {
  if (ownBacks === 0) return false;
  event.stopImmediatePropagation();
  ownBacks -= 1;
  if (ownBacks === 0) settleOwnBack();
  return true;
}

/** Puts the entry a Back just left back in place, so the layer keeps it until it has decided. */
function restoreEntry(fromKey: string | undefined): NavigationEntry | undefined {
  const left = navigation?.entries().find((entry) => entry.key === fromKey)?.url;
  const url = left ? new URL(left) : undefined;
  pushEntry(url ? url.pathname + url.search + url.hash : location());
  return currentEntry();
}

/** A Back from a layer's entry: the layer goes Escape's way (REQ-001, REQ-002). */
function layerBack(event: Event, fromKey: string | undefined): boolean {
  const to = currentEntry();
  if (!layersInHistory || !to) return false;
  const left = layerLeftByBack(layerEntries, fromKey, to.index);
  if (!left) return false;
  event.stopImmediatePropagation();
  layerEntries = layerEntries.slice(0, -1);
  const layer = openBackLayers().find((one) => one.id === left.layer);
  if (!layer) {
    // Its layer closed while a page stood over it: this Back goes on to the page below.
    rawBack();
    return true;
  }
  const now = restoreEntry(fromKey);
  if (now) layerEntries = withLayerEntry(layerEntries, { ...left, key: now.key, index: now.index });
  layer.back();
  return true;
}

/** A Back from a window's own entry while its window is a layer: it asks like ✕ (REQ-002). */
function windowBack(event: Event, top: OwnWindow, fromKey: string | undefined): boolean {
  const layer = openBackLayers().find((one) => one.id === top.layer);
  if (!layersInHistory || !layer) return false;
  event.stopImmediatePropagation();
  const now = restoreEntry(fromKey);
  if (now) {
    top.at = { key: now.key, index: now.index };
    if (top.key !== undefined) top.key = now.key;
  }
  // The entry put back in place is still the window's own.
  if (!windows.includes(top)) windows.push(top);
  layer.back();
  return true;
}

function layerOpened(layer: BackLayer): void {
  const now = currentEntry();
  const top = windows[windows.length - 1];
  // The window just opened through the address: its entry is the layer's.
  if (top && top.layer === undefined && top.at?.key === now?.key) {
    top.layer = layer.id;
    return;
  }
  whenHistorySettled(() => {
    if (!openBackLayers().includes(layer)) return;
    pushEntry(location());
    const at = currentEntry();
    if (at)
      layerEntries = withLayerEntry(layerEntries, {
        key: at.key,
        index: at.index,
        layer: layer.id,
      });
  });
}

function layerClosed(layer: BackLayer): void {
  const own = windows.find((one) => one.layer === layer.id);
  if (own) {
    // The window leaves through its address (✕, Back); its entry is the window's.
    own.layer = undefined;
    return;
  }
  whenHistorySettled(() => {
    const at = layerEntries.findIndex((entry) => entry.layer === layer.id);
    if (at < 0) return;
    const entry = layerEntries[at];
    if (!entry) return;
    if (at < layerEntries.length - 1 || entry.key !== entryKey()) {
      // A page or another layer stands over its entry: a Back passes it later.
      layerEntries = layerEntries.map((one) =>
        one === entry ? { ...one, layer: undefined } : one,
      );
      return;
    }
    // Also past the entries right below whose layers closed meanwhile.
    let steps = 1;
    while (
      layerEntries[at - steps]?.layer === undefined &&
      layerEntries[at - steps]?.index === entry.index - steps
    )
      steps += 1;
    layerEntries = layerEntries.slice(0, at - steps + 1);
    goBackOwn(steps);
  });
}

/**
 * The browser's Back for the app's own "‹", ✕ and leaving a deleted entry (AC-005): past the
 * entries of the layers and windows over the page (or over the window at `above`) in one step.
 */
function historyBack(above?: number, closing = false): void {
  if (!layersInHistory || !raw) {
    window.history.back();
    return;
  }
  whenHistorySettled(() => raw.go(-(passOwnEntries(above) + 1)), { closing });
}

/** Forgets the entries a Back is about to pass over the page (or the window at `above`): how many. */
function passOwnEntries(above?: number): number {
  const now = currentEntry();
  if (!now) return 0;
  const indexes = [
    ...layerEntries.map((entry) => entry.index),
    ...windows.flatMap((one) => (one.at ? [one.at.index] : [])),
  ];
  const pass = entriesToPass(indexes, now.index, above);
  layerEntries = withoutEntriesFrom(layerEntries, now.index - pass + 1);
  return pass;
}

if (layersInHistory && raw) {
  subscribeBackLayers((change) =>
    change.kind === 'open' ? layerOpened(change.layer) : layerClosed(change.layer),
  );
  // The router writes the history too: its writes wait for the app's own Back (decision 4).
  const history = window.history;
  history.pushState = (data: unknown, unused: string, url?: string | URL | null) =>
    whenHistorySettled(() => {
      raw.push(data, unused, url);
      const now = currentEntry();
      if (now) forgetEntriesFrom(now.index);
      shownKey = now?.key;
    });
  history.replaceState = (data: unknown, unused: string, url?: string | URL | null) =>
    whenHistorySettled(() => raw.replace(data, unused, url));
  // The router's Back leaves its page: past the entries of the layers still over it (a question
  // that ended the shopping and leaves, AC-005).
  history.go = (delta?: number) =>
    whenHistorySettled(() => raw.go(delta && delta < 0 ? delta - passOwnEntries() : delta));
  history.back = () => history.go(-1);
  history.forward = () => history.go(1);
}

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
      const from = shownKey;
      shownKey = entryKey();
      if (bouncing) {
        bouncing = false;
        event.stopImmediatePropagation();
        return;
      }
      const key = entryKey();
      if (key !== undefined && closedWindows.has(key)) {
        event.stopImmediatePropagation();
        bouncing = true;
        rawBack();
        return;
      }
      if (ownLayerBack(event) || layerBack(event, from)) return;
      const top = windowClosedByBack(windows, entryId(), location());
      if (top && !closingWindow && windowBack(event, top, from)) return;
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
      // Spec 0190: what waited for the window's ✕.
      if (ownBacks === 0) flushHeldWrites();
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
  // Spec 0190, AC-004: opened from a menu, after the menu's entry has left the history.
  whenHistorySettled(
    () => {
      const base = location();
      pushEntry(base);
      const at = currentEntry();
      windows.push({
        entryId: entryId(),
        base,
        close,
        key: NO_FORWARD_INTO_WINDOWS.has(page) ? entryKey() : undefined,
        at: at && { key: at.key, index: at.index },
      });
      apply();
    },
    { afterTick: true },
  );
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
        // Spec 0190, AC-005: past a question still standing over the window, in one step.
        historyBack(windows[windows.length - 1]?.at?.index, true);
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

/** The address an entry under "Verwalten" opens: a section's start page as last left (spec 0190). */
export function manageHref(href: string): string {
  return manageEntryHref(place, href);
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

/** The `ansicht` of the address shown, e.g. for the tab's title (spec 0194, REQ-013). */
export function useShownView(): string {
  const params = useGlobalSearchParams<Raw>();
  return typeof params.ansicht === 'string' ? params.ansicht : '';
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
  /**
   * For the page's header: on wide screens nothing where "Zurück" would only lead to the page
   * "Verwalten", which repeats the sidebar (spec 0197, REQ-006).
   */
  header: { backLabel?: string; onBack?: () => void };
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
  /** Spec 0201, REQ-009: back only to the section's start page (`originBackPlan`). */
  listOnly?: boolean,
): OriginBack {
  const router = useRouter();
  const pathname = usePathname();
  // The address the page was opened from, as it was while the page rendered first with its
  // address (spec 0186, REQ-002: the stack may show the page again for another entry).
  const opener = useKeptOpener(pathname);
  const openerTitle = opener ? titleOf?.(opener.href.split('?')[0] ?? opener.href) : undefined;
  const plan = originBackPlan({ von, own, opener, place, home, openerTitle, listOnly });
  const { historyBack: backInHistory, href } = plan;
  const toHub = backLeadsToHub(plan);
  const { isWide } = useBreakpoint();
  const back = useCallback(() => {
    // Also where it opens the origin anew: still a way back (spec 0082, REQ-004). The page left
    // slides out as a copy, frame by frame, also inside its own section (spec 0186, REQ-004,
    // N10-04): the stack's slide ran by the clock while the list below drew again, and its
    // first frames were all that showed of it. By the router, no Back of the browser, it slides
    // out all the same (spec 0088, REQ-003).
    leaveToStartPage();
    if (!backInHistory) router.navigate(href as never);
    else if (isWeb) historyBack();
    else router.back();
  }, [backInHistory, href, router]);
  const leave = useCallback(() => {
    // Spec 0114, REQ-002 (R-20): the page slides out as a copy, frame by frame, while the deletion
    // re-renders the lists below; the stack's own slide lost its frames to that and jumped.
    // Spec 0186, REQ-007 (N10-08): the copy covers the page at once, with the question that
    // deleted it, so that question never vanishes and comes back in the copy.
    leaveToStartPage({ cover: true });
    if (!backInHistory) router.replace(href as never);
    else if (isWeb) historyBack();
    else router.back();
  }, [backInHistory, href, router]);
  const header = isWide && toHub ? {} : { backLabel: plan.label, onBack: back };
  return { section: plan.section, label: plan.label, back, leave, header };
}

/**
 * Back to the section a page without its own section was opened from, named like on every other
 * page ("‹ Übersicht"); "‹ Verwalten" when it was loaded directly (the settings, review 03.12.,
 * finding 44).
 */
export function useOpenerBack(fallback: Origin, options?: { listOnly?: boolean }): OriginBack {
  const opener = useKeptOpener(usePathname());
  return useOriginBack(opener?.section, fallback, undefined, undefined, options?.listOnly);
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
