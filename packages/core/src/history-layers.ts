import {
  entriesToPass,
  layerLeftByBack,
  withLayerEntry,
  withoutEntriesFrom,
  type LayerEntry,
} from './back-layers';
import {
  CLOSING_LOCK_MAX_MS,
  isOwnWindowOnTop,
  windowClosedByBack,
  type WindowEntry,
} from './place';

// Spec 0190 (A11-01, D11-01) and spec 0203, REQ-004 (C12-02): the browser's Back closes the top
// layer over the page first – a window, menu, question, photo or the edit mode of a page – the way
// Escape does, and asks where something was typed. A layer without an address of its own gets an
// entry, a copy of its page's entry; only the Navigation API's key and index tell the two apart, so
// without it everything stays as before (spec 0190, decision 3). This is the glue between the
// browser's history, the router writing it and the layers; the browser comes in through
// `HistoryPorts`, so the order of events is tested here (`history-layers.test.ts`) and the app only
// wires it (`apps/app/src/lib/url-state.ts`).

/** An entry of the Navigation API (Chromium; Safari since 26.2). */
export interface HistoryEntry {
  key: string;
  index: number;
  url: string | null;
}

/** A layer as `useBackLayer` registers it. */
export interface HistoryLayer {
  id: number;
  back: () => void;
}

/** What the browser gives the glue: the unpatched history and, where there is one, the Navigation API. */
export interface HistoryPorts {
  /** `history.state` now. */
  state(): unknown;
  /** Path, query and hash now. */
  location(): string;
  push(state: unknown, url: string | URL | null | undefined): void;
  replace(state: unknown, url: string | URL | null | undefined): void;
  go(delta: number): void;
  back(): void;
  /** The Navigation API, when the browser has it. */
  navigation?: { currentEntry(): HistoryEntry | undefined; entries(): HistoryEntry[] };
  /** The layers open now, oldest first. */
  openLayers(): readonly HistoryLayer[];
  /** Runs `run` after `ms`; returns a cancel. */
  later(run: () => void, ms: number): () => void;
  /** A Back of the router's own (no window of ours closed). */
  onRouterBack?(): void;
}

/** A popstate as the glue needs it. */
export interface PopEvent {
  stopImmediatePropagation(): void;
}

/** A window's entry, with the browser's key and index of it where the Navigation API has them. */
type OwnWindow = WindowEntry & { at?: { key: string; index: number }; layer?: number };

/** A Back that never arrives (it always does, within a frame) must not hold the history for long. */
export const OWN_BACK_MAX_MS = 1000;
/**
 * Spec 0203, REQ-005 (C12-03): how long a window closing by ✕ may hold the history at most. Longer
 * than OWN_BACK_MAX_MS: a busy phone may take a while, and the Back must still count as the ✕'s.
 */
export const CLOSING_WINDOW_MAX_MS = CLOSING_LOCK_MAX_MS;

interface SettledOptions {
  /** Also waits one task while a layer's entry is shown. */
  afterTick?: boolean;
  /** The Back of a window closing by ✕ itself, which does not wait for that closing. */
  closing?: boolean;
}

export type HistoryLayers = ReturnType<typeof createHistoryLayers>;

export function createHistoryLayers(ports: HistoryPorts) {
  const navigation = ports.navigation;
  const layersInHistory = navigation !== undefined;
  const windows: OwnWindow[] = [];
  let layerEntries: readonly LayerEntry[] = [];
  const currentEntry = () => navigation?.currentEntry() ?? undefined;
  const entryKey = () => currentEntry()?.key;
  const entryId = () => (ports.state() as { id?: unknown } | null)?.id;
  /** The entry shown, known still when a popstate has already changed it. */
  let shown = currentEntry();
  const remember = () => {
    shown = currentEntry();
  };

  // Between ✕ (history back) and the popstate that restores the page, a change of parameters would
  // be undone by that restore: it waits and applies after it.
  let closingWindow = false;
  let closingLate: (() => void) | undefined;
  const afterClose: (() => void)[] = [];
  // Spec 0209, REQ-007 (C13-01): a window closed by its deadline before the ✕'s Back arrived; that
  // Back, when it comes after all, lands on the page's own entry and only ends it.
  let closedLate: OwnWindow | undefined;

  // The app's own Backs past a closed layer's entry, on their way. Until the browser reports it,
  // every write to the history waits (spec 0190, decision 4): else the next page lands on the entry
  // that Back is about to leave.
  let ownBacks = 0;
  let ownBackTo: { url: string; state: unknown } | undefined;
  let ownBackLate: (() => void) | undefined;
  const heldWrites: (() => void)[] = [];

  // Spec 0075, AC-078: Forward to a closed window's entry changes nothing where the page asks so.
  const closedWindows = new Set<string>();
  let bouncing = false;

  /** A push at `index` dropped every entry from there on: the records of them go too. */
  function forgetEntriesFrom(index: number): void {
    layerEntries = withoutEntriesFrom(layerEntries, index);
    for (let at = windows.length - 1; at >= 0; at -= 1) {
      const place = windows[at]?.at;
      if (place && place.index >= index) windows.splice(at, 1);
    }
  }

  function pushEntry(url: string): void {
    ports.push(ports.state(), url);
    const now = currentEntry();
    if (now) forgetEntriesFrom(now.index);
    remember();
  }

  /** Runs `write` once no Back of the app's own (a layer's, a window's ✕) is on its way. */
  function whenHistorySettled(write: () => void, options: SettledOptions = {}): void {
    if (!layersInHistory) return write();
    if (ownBacks > 0 || (closingWindow && !options.closing)) {
      heldWrites.push(() => whenHistorySettled(write, options));
      return;
    }
    // A window opened by a menu entry: the menu closes in the commit after the tap and leaves its
    // entry first, so the window's entry does not stay above a dead one (spec 0190, AC-004).
    const top = layerEntries[layerEntries.length - 1];
    if (options.afterTick && top?.layer !== undefined && top.key === entryKey()) {
      ports.later(() => whenHistorySettled(write, { closing: options.closing }), 0);
      return;
    }
    write();
  }

  function flushHeldWrites(): void {
    for (const write of heldWrites.splice(0)) write();
  }

  function goBackOwn(steps: number): void {
    ownBacks += 1;
    ownBackTo = { url: ports.location(), state: ports.state() };
    ownBackLate?.();
    ownBackLate = ports.later(settleOwnBack, OWN_BACK_MAX_MS);
    ports.go(-steps);
  }

  function settleOwnBack(): void {
    ownBacks = 0;
    ownBackLate?.();
    ownBackLate = undefined;
    remember();
    // The page's address as it was on the entry left (changed while the layer was open).
    const to = ownBackTo;
    ownBackTo = undefined;
    if (to && (to.url !== ports.location() || entryId() !== (to.state as { id?: unknown })?.id)) {
      ports.replace(to.state, to.url);
      remember();
    }
    flushHeldWrites();
  }

  /** The popstate of the app's own Back past a closed layer. */
  function ownLayerBack(event: PopEvent): boolean {
    if (ownBacks === 0) return false;
    event.stopImmediatePropagation();
    ownBacks -= 1;
    if (ownBacks === 0) settleOwnBack();
    return true;
  }

  /** Puts the entry a Back just left back in place, so the layer keeps it until it has decided. */
  function restoreEntry(fromKey: string | undefined): HistoryEntry | undefined {
    const left = navigation?.entries().find((entry) => entry.key === fromKey)?.url;
    const url = left ? new URL(left) : undefined;
    pushEntry(url ? url.pathname + url.search + url.hash : ports.location());
    return currentEntry();
  }

  /** A Back from a layer's entry: the layer goes Escape's way (spec 0190, REQ-001, REQ-002). */
  function layerBack(event: PopEvent, fromKey: string | undefined): boolean {
    const to = currentEntry();
    if (!layersInHistory || !to) return false;
    const left = layerLeftByBack(layerEntries, fromKey, to.index);
    if (!left) return false;
    event.stopImmediatePropagation();
    layerEntries = layerEntries.slice(0, -1);
    const layer = ports.openLayers().find((one) => one.id === left.layer);
    if (!layer) {
      // Its layer closed while a page stood over it: this Back goes on to the page below.
      ports.go(-1);
      return true;
    }
    const now = restoreEntry(fromKey);
    if (now)
      layerEntries = withLayerEntry(layerEntries, { ...left, key: now.key, index: now.index });
    layer.back();
    return true;
  }

  /** A Back from a window's own entry while its window is a layer: it asks like ✕ (REQ-002). */
  function windowBack(event: PopEvent, top: OwnWindow, fromKey: string | undefined): boolean {
    const layer = ports.openLayers().find((one) => one.id === top.layer);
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

  /**
   * Spec 0203, REQ-005 (C12-05): a Back or Forward onto an entry with the same address as the one
   * left, that no layer or window of this session knows: a copy left by a layer before a reload
   * (or a discarded tab; the router gives the entry shown a new id as it loads). It shows nothing
   * new, so the step goes on.
   */
  function deadCopy(event: PopEvent, from: HistoryEntry | undefined): boolean {
    const to = currentEntry();
    if (!to || !from || from.url === null || to.url !== from.url) return false;
    event.stopImmediatePropagation();
    ports.go(to.index < from.index ? -1 : 1);
    return true;
  }

  function endClosing(): void {
    closingWindow = false;
    closingLate?.();
    closingLate = undefined;
  }

  function onPopState(event: PopEvent): void {
    const from = shown;
    remember();
    if (bouncing) {
      bouncing = false;
      event.stopImmediatePropagation();
      return;
    }
    const key = entryKey();
    if (closedLate && windowClosedByBack([closedLate], entryId(), ports.location())) {
      closedLate = undefined;
      event.stopImmediatePropagation();
      return;
    }
    closedLate = undefined;
    if (key !== undefined && closedWindows.has(key)) {
      event.stopImmediatePropagation();
      bouncing = true;
      ports.go(-1);
      return;
    }
    if (ownLayerBack(event) || layerBack(event, from?.key)) return;
    const top = windowClosedByBack(windows, entryId(), ports.location());
    if (top && !closingWindow && windowBack(event, top, from?.key)) return;
    const wasClosing = closingWindow;
    endClosing();
    if (!top) {
      ports.onRouterBack?.();
      if (!wasClosing && layersInHistory && deadCopy(event, from)) return;
    }
    if (top) {
      windows.pop();
      if (top.key !== undefined) closedWindows.add(top.key);
      event.stopImmediatePropagation();
      top.close();
    }
    afterClose.splice(0).forEach((apply) => apply());
    // Spec 0190: what waited for the window's ✕.
    if (ownBacks === 0) flushHeldWrites();
  }

  /** The Navigation API's `navigate`: Forward into a closed window's entry is cancelled (AC-078). */
  function onNavigate(event: {
    navigationType: string;
    cancelable: boolean;
    destination: { key: string };
    preventDefault(): void;
  }): void {
    if (
      event.navigationType === 'traverse' &&
      event.cancelable &&
      closedWindows.has(event.destination.key)
    )
      event.preventDefault();
  }

  function layerOpened(layer: HistoryLayer): void {
    if (!layersInHistory) return;
    const now = currentEntry();
    const top = windows[windows.length - 1];
    // The window just opened through the address: its entry is the layer's.
    if (top && top.layer === undefined && top.at?.key === now?.key) {
      top.layer = layer.id;
      return;
    }
    whenHistorySettled(() => {
      if (!ports.openLayers().includes(layer)) return;
      pushEntry(ports.location());
      const at = currentEntry();
      if (at)
        layerEntries = withLayerEntry(layerEntries, {
          key: at.key,
          index: at.index,
          layer: layer.id,
        });
    });
  }

  function layerClosed(layer: HistoryLayer): void {
    if (!layersInHistory) return;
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

  /**
   * The browser's Back for the app's own "‹", ✕ and leaving a deleted entry (spec 0190, AC-005):
   * past the entries of the layers and windows over the page (or the window at `above`) in one step.
   */
  function historyBack(above?: number, closing = false): void {
    if (!layersInHistory) {
      ports.back();
      return;
    }
    whenHistorySettled(() => ports.go(-(passOwnEntries(above) + 1)), { closing });
  }

  return {
    layersInHistory,
    layerOpened,
    layerClosed,
    onPopState,
    onNavigate,
    historyBack,
    /** The router's `history.pushState`: waits for the app's own Back (decision 4). */
    pushState(data: unknown, url: string | URL | null | undefined): void {
      whenHistorySettled(() => {
        ports.push(data, url);
        const now = currentEntry();
        if (now) forgetEntriesFrom(now.index);
        remember();
      });
    },
    replaceState(data: unknown, url: string | URL | null | undefined): void {
      whenHistorySettled(() => {
        ports.replace(data, url);
        remember();
      });
    },
    /**
     * The router's `history.go`: its Back leaves its page, past the entries of the layers still
     * over it (a question that ended the shopping and leaves, spec 0190, AC-005).
     */
    go(delta?: number): void {
      whenHistorySettled(() =>
        ports.go(delta && delta < 0 ? delta - passOwnEntries() : (delta ?? 0)),
      );
    },
    /** Runs `apply` once a window closing by ✕ has left the history, or at once when none is. */
    afterWindowClosed(apply: () => void): void {
      if (closingWindow) afterClose.push(apply);
      else apply();
    },
    /**
     * Opens a window's entry, a copy of the page's, then `apply` sets its parameters. Opened from a
     * menu, after the menu's entry has left the history (spec 0190, AC-004). `noForward`: Forward
     * into it after it closed changes nothing (spec 0075, AC-078).
     */
    openWindowEntry(apply: () => void, close: () => void, noForward: boolean): void {
      whenHistorySettled(
        () => {
          const base = ports.location();
          pushEntry(base);
          const at = currentEntry();
          windows.push({
            entryId: entryId(),
            base,
            close,
            key: noForward ? entryKey() : undefined,
            at: at && { key: at.key, index: at.index },
          });
          apply();
        },
        { afterTick: true },
      );
    },
    /** A window of this session stands on top: closing it goes back one entry. */
    ownWindowOnTop(): boolean {
      return isOwnWindowOnTop(windows, entryId(), ports.location());
    },
    /** True between a window's ✕ and the Back that closes it. */
    closingWindow: () => closingWindow,
    /**
     * Closes the window on top by going back past it (and a question still over it, spec 0190,
     * AC-005); `starting` runs once the closing counts.
     */
    closeTopWindow(starting: () => void): void {
      closingWindow = true;
      // Spec 0203, REQ-005 (C12-03): a Back that never arrives must not hold the history for good.
      closingLate?.();
      const closing = windows[windows.length - 1];
      closingLate = ports.later(() => {
        if (!closingWindow) return;
        endClosing();
        // Spec 0209, REQ-007 (C13-01): the window counts as closed, also in the address, so it does
        // not show again once its parameters are no longer covered; a late Back only ends it.
        if (closing && windows[windows.length - 1] === closing) {
          windows.pop();
          if (closing.key !== undefined) closedWindows.add(closing.key);
          closedLate = closing;
          closing.close();
        }
        afterClose.splice(0).forEach((apply) => apply());
        if (ownBacks === 0) flushHeldWrites();
      }, CLOSING_WINDOW_MAX_MS);
      starting();
      historyBack(windows[windows.length - 1]?.at?.index, true);
    },
  };
}
