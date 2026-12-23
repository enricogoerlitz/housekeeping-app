import { describe, expect, it } from 'vitest';

import { CLOSING_LOCK_MAX_MS } from './place';
import {
  CLOSING_WINDOW_MAX_MS,
  createHistoryLayers,
  OWN_BACK_MAX_MS,
  type HistoryLayer,
  type HistoryLayers,
} from './history-layers';

// Spec 0203, REQ-004/REQ-005 (C12-02, C12-03, C12-05): the history glue of spec 0190 against a
// small browser: entries with the Navigation API's keys, `go` arriving as a later popstate like in
// a real browser, the router's listener after the glue's, and timers by hand.

interface Entry {
  key: string;
  url: string;
  state: unknown;
}

const ORIGIN = 'https://house.test';

function fakeBrowser(
  options: { navigation?: boolean; start?: { entries: Entry[]; index: number } } = {},
) {
  let keys = 100;
  const entries: Entry[] = options.start
    ? options.start.entries.map((entry) => ({ ...entry }))
    : [{ key: `k${keys++}`, url: '/liste', state: { id: 'r1' } }];
  let index = options.start?.index ?? 0;
  const pending: number[] = [];
  const timers: { at: number; run: () => void; done: boolean }[] = [];
  let now = 0;
  const layers: HistoryLayer[] = [];
  /** What reached the router's own popstate listener. */
  const routerSaw: string[] = [];
  const asked: number[] = [];
  let routerBacks = 0;
  const current = () => entries[index] as Entry;
  const nav = (entry: Entry, at: number) => ({
    key: entry.key,
    index: at,
    url: ORIGIN + entry.url,
  });

  const glue: HistoryLayers = createHistoryLayers({
    state: () => current().state,
    location: () => current().url,
    push: (state, url) => {
      entries.splice(index + 1);
      entries.push({ key: `k${keys++}`, url: String(url ?? current().url), state });
      index = entries.length - 1;
    },
    replace: (state, url) => {
      entries[index] = { ...current(), url: String(url ?? current().url), state };
    },
    go: (delta) => pending.push(delta),
    back: () => pending.push(-1),
    navigation:
      options.navigation === false
        ? undefined
        : {
            currentEntry: () => nav(current(), index),
            entries: () => entries.map((entry, at) => nav(entry, at)),
          },
    openLayers: () => layers,
    later: (run, ms) => {
      const timer = { at: now + ms, run, done: false };
      timers.push(timer);
      return () => {
        timer.done = true;
      };
    },
    onRouterBack: () => {
      routerBacks += 1;
    },
  });

  let nextLayer = 1;
  const browser = {
    glue,
    entries,
    routerSaw,
    asked,
    get index() {
      return index;
    },
    get url() {
      return current().url;
    },
    get routerBacks() {
      return routerBacks;
    },
    /** The browser delivers the Backs and Forwards asked for, one popstate each. */
    settle(): void {
      for (let round = 0; round < 20 && pending.length > 0; round += 1) {
        const delta = pending.shift() ?? 0;
        const to = Math.min(entries.length - 1, Math.max(0, index + delta));
        if (to === index) continue;
        index = to;
        let stopped = false;
        glue.onPopState({ stopImmediatePropagation: () => (stopped = true) });
        if (!stopped) routerSaw.push(current().url);
      }
    },
    /** The user's Back (browser button, gesture). */
    back(): void {
      pending.push(-1);
      browser.settle();
    },
    forward(): void {
      pending.push(1);
      browser.settle();
    },
    advance(ms: number): void {
      now += ms;
      for (const timer of timers) {
        if (!timer.done && timer.at <= now) {
          timer.done = true;
          timer.run();
        }
      }
    },
    /** A layer opens (a menu, a question): `useBackLayer` tells the glue. */
    openLayer(onBack?: () => void): HistoryLayer {
      const id = nextLayer++;
      const layer: HistoryLayer = {
        id,
        back: () => {
          asked.push(id);
          onBack?.();
        },
      };
      layers.push(layer);
      glue.layerOpened(layer);
      return layer;
    },
    closeLayer(layer: HistoryLayer): void {
      layers.splice(layers.indexOf(layer), 1);
      glue.layerClosed(layer);
    },
    /** The router opens a page. */
    navigate(url: string, id: string): void {
      glue.pushState({ id }, url);
    },
  };
  return browser;
}

describe('createHistoryLayers (spec 0190, spec 0203 REQ-004)', () => {
  it('AC-008: a layer gets an entry; Back asks the layer and keeps its entry until it decides', () => {
    const browser = fakeBrowser();
    const menu = browser.openLayer();
    expect(browser.entries).toHaveLength(2);
    browser.back();
    expect(browser.asked).toEqual([menu.id]);
    // The entry is in place again, the page did not move, the router heard nothing.
    expect(browser.index).toBe(1);
    expect(browser.routerSaw).toEqual([]);
  });

  it('AC-008: a layer closing by itself goes back past its entry; a page opened meanwhile waits for that Back', () => {
    const browser = fakeBrowser();
    const menu = browser.openLayer();
    browser.closeLayer(menu);
    // The menu's entry "Rezept öffnen" opens a page in the same tap: its push waits.
    browser.navigate('/rezept/1', 'r2');
    expect(browser.entries.map((entry) => entry.url)).toEqual(['/liste', '/liste']);
    browser.settle();
    expect(browser.entries.map((entry) => entry.url)).toEqual(['/liste', '/rezept/1']);
    expect(browser.index).toBe(1);
    expect(browser.routerSaw).toEqual([]);
  });

  it('AC-008: a Back that never arrives holds the history no longer than OWN_BACK_MAX_MS', () => {
    const browser = fakeBrowser();
    const menu = browser.openLayer();
    browser.closeLayer(menu);
    browser.navigate('/rezept/1', 'r2');
    browser.advance(OWN_BACK_MAX_MS);
    expect(browser.url).toBe('/rezept/1');
  });

  it('AC-008: the router leaving a page goes past the layers still over it in one step', () => {
    const browser = fakeBrowser();
    browser.navigate('/rezept/1', 'r2');
    browser.openLayer();
    browser.glue.go(-1);
    browser.settle();
    expect(browser.url).toBe('/liste');
    expect(browser.routerSaw).toEqual(['/liste']);
  });

  it('AC-009: a window asks on Back like ✕; "Verwerfen" closes it with one Back, past the question', () => {
    const browser = fakeBrowser();
    let closed = 0;
    browser.glue.openWindowEntry(
      () => browser.glue.replaceState({ id: 'r1' }, '/liste?posten=1'),
      () => (closed += 1),
      false,
    );
    const sheet = browser.openLayer();
    expect(browser.entries.map((entry) => entry.url)).toEqual(['/liste', '/liste?posten=1']);
    // Back on the window: it asks ("Änderungen verwerfen?") and stays.
    browser.back();
    expect(browser.asked).toEqual([sheet.id]);
    expect(browser.url).toBe('/liste?posten=1');
    const question = browser.openLayer();
    // "Weiter bearbeiten": the question goes, the window stays; Back asks again.
    browser.closeLayer(question);
    browser.settle();
    expect(browser.url).toBe('/liste?posten=1');
    browser.back();
    expect(browser.asked).toEqual([sheet.id, sheet.id]);
    // "Verwerfen" from a second question: ✕ goes back past the question and the window at once.
    browser.openLayer();
    browser.glue.closeTopWindow(() => undefined);
    browser.settle();
    expect(browser.url).toBe('/liste');
    expect(closed).toBe(1);
    expect(browser.routerSaw).toEqual([]);
  });

  it('AC-010 (C12-03): a window closing by ✕ whose Back never arrives holds the history no longer than CLOSING_WINDOW_MAX_MS', () => {
    const browser = fakeBrowser();
    browser.glue.openWindowEntry(
      () => browser.glue.replaceState({ id: 'r1' }, '/liste?posten=1'),
      () => undefined,
      false,
    );
    browser.glue.closeTopWindow(() => undefined);
    expect(browser.glue.closingWindow()).toBe(true);
    // The browser drops that Back (a hidden page); a tap on a link then must not go silent.
    browser.navigate('/rezept/1', 'r2');
    expect(browser.url).toBe('/liste?posten=1');
    let applied = false;
    browser.glue.afterWindowClosed(() => (applied = true));
    browser.advance(CLOSING_WINDOW_MAX_MS - 1);
    expect(browser.url).toBe('/liste?posten=1');
    browser.advance(1);
    expect(browser.glue.closingWindow()).toBe(false);
    expect(applied).toBe(true);
    expect(browser.url).toBe('/rezept/1');
  });

  it('AC-010 (C12-03): the ✕ Back arriving in time ends the closing; the time limit then changes nothing', () => {
    const browser = fakeBrowser();
    let closed = 0;
    browser.glue.openWindowEntry(
      () => browser.glue.replaceState({ id: 'r1' }, '/liste?posten=1'),
      () => (closed += 1),
      false,
    );
    browser.glue.closeTopWindow(() => undefined);
    browser.settle();
    expect(browser.glue.closingWindow()).toBe(false);
    expect(closed).toBe(1);
    browser.advance(CLOSING_WINDOW_MAX_MS);
    expect(browser.url).toBe('/liste');
    expect(closed).toBe(1);
  });

  it("spec 0209 AC-011 (C13-01): a closed window's parameters stay covered as long as its ✕ may hold the history", () => {
    expect(CLOSING_LOCK_MAX_MS).toBeGreaterThanOrEqual(CLOSING_WINDOW_MAX_MS);
  });

  it('spec 0209 AC-011 (C13-01): a ✕ Back arriving after CLOSING_WINDOW_MAX_MS only closes: no second question, no further step', () => {
    const browser = fakeBrowser();
    browser.navigate('/kalender', 'r2');
    let closed = 0;
    browser.glue.openWindowEntry(
      () => browser.glue.replaceState({ id: 'r2' }, '/kalender?eintrag=1'),
      () => {
        closed += 1;
        browser.glue.replaceState({ id: 'r2' }, '/kalender');
      },
      false,
    );
    const sheet = browser.openLayer();
    browser.closeLayer(sheet);
    browser.glue.closeTopWindow(() => undefined);
    browser.advance(CLOSING_WINDOW_MAX_MS);
    // Past the deadline the window is closed, also in the address: the page does not show it again
    // once the parameters are no longer covered.
    expect(closed).toBe(1);
    expect(browser.url).toBe('/kalender');
    // The late Back lands on the page's own entry: nothing more happens.
    browser.settle();
    expect(browser.asked).toEqual([]);
    expect(closed).toBe(1);
    expect(browser.url).toBe('/kalender');
    expect(browser.index).toBe(1);
    expect(browser.routerSaw).toEqual([]);
  });

  it('spec 0209 AC-012 (C13-04, T13-02): cooking with a timer – Back asks, „Weiterkochen“, Back asks again, „Beenden“ shows the recipe, the next Back the page before', () => {
    for (const order of ['leave first', 'question first'] as const) {
      const browser = fakeBrowser();
      browser.navigate('/erleben', 'r2');
      browser.navigate('/rezept/1', 'r3');
      browser.navigate('/kochen/1', 'r4');
      // The timer runs: the cooking mode is a layer (spec 0203, REQ-001).
      const cooking = browser.openLayer();
      browser.back();
      expect(browser.asked).toEqual([cooking.id]);
      // „Weiterkochen“: the question goes, the cooking mode stays.
      browser.closeLayer(browser.openLayer());
      browser.settle();
      expect(browser.url).toBe('/kochen/1');
      browser.back();
      expect(browser.asked).toEqual([cooking.id, cooking.id]);
      // „Beenden“: the router's Back, the question and the cooking mode go in the same tap.
      const question = browser.openLayer();
      if (order === 'leave first') {
        browser.glue.go(-1);
        browser.closeLayer(question);
      } else {
        browser.closeLayer(question);
        browser.glue.go(-1);
      }
      browser.closeLayer(cooking);
      browser.settle();
      browser.advance(OWN_BACK_MAX_MS);
      expect(browser.url).toBe('/rezept/1');
      browser.back();
      expect(browser.url).toBe('/erleben');
    }
  });

  it('AC-011 (C12-05): Back onto a layer entry left over by a reload goes on to the page before', () => {
    const browser = fakeBrowser();
    browser.navigate('/rezept/1', 'r2');
    browser.openLayer();
    // Reloaded with the menu open: a new glue knows no layer; the router renews the shown id.
    const reloaded = fakeBrowserAfterReload(browser);
    reloaded.back();
    expect(reloaded.url).toBe('/liste');
    expect(reloaded.routerSaw).toEqual(['/liste']);
  });

  it("AC-011 (C12-05): Forward onto such a copy goes on too; a Back to another address is the router's", () => {
    const browser = fakeBrowser();
    browser.navigate('/rezept/1', 'r2');
    browser.openLayer();
    const reloaded = fakeBrowserAfterReload(browser);
    reloaded.back();
    expect(reloaded.url).toBe('/liste');
    reloaded.forward();
    expect(reloaded.routerSaw).toEqual(['/liste', '/rezept/1']);
    expect(reloaded.index).toBe(1);
  });

  it('spec 0075, AC-078: Forward into a closed window of the chat changes nothing', () => {
    const browser = fakeBrowser();
    browser.glue.openWindowEntry(
      () => browser.glue.replaceState({ id: 'r1' }, '/liste?verlauf=1'),
      () => undefined,
      true,
    );
    const windowKey = browser.entries[1]?.key ?? '';
    browser.glue.closeTopWindow(() => undefined);
    browser.settle();
    let prevented = false;
    browser.glue.onNavigate({
      navigationType: 'traverse',
      cancelable: true,
      destination: { key: windowKey },
      preventDefault: () => (prevented = true),
    });
    expect(prevented).toBe(true);
    // Where the browser cannot cancel it, the page goes back at once and the router hears nothing.
    browser.forward();
    expect(browser.url).toBe('/liste');
    expect(browser.routerSaw).toEqual([]);
  });

  it('spec 0214 AC-026 (C14-05, spec 0210 AC-012): „Neuer Chat“ out of a chat is an entry of its own; Back shows that chat again', () => {
    const browser = fakeBrowser({
      start: { entries: [{ key: 'k1', url: '/ki-agent?chat=A', state: { id: 'c1' } }], index: 0 },
    });
    let left = 0;
    // agent-screen: `address.open({ chat: undefined })` while a chat is open.
    browser.glue.openWindowEntry(
      () => browser.glue.replaceState({ id: 'c1' }, '/ki-agent'),
      () => (left += 1),
      true,
    );
    expect(browser.entries.map((entry) => entry.url)).toEqual(['/ki-agent?chat=A', '/ki-agent']);
    const freshKey = browser.entries[1]?.key ?? '';
    browser.back();
    expect(browser.url).toBe('/ki-agent?chat=A');
    expect(left).toBe(1);
    // The page restores the chat from the address; the router heard nothing.
    expect(browser.routerSaw).toEqual([]);
    // Forward does not open the new, empty chat again (ki-agent is in NO_FORWARD_INTO_WINDOWS).
    let prevented = false;
    browser.glue.onNavigate({
      navigationType: 'traverse',
      cancelable: true,
      destination: { key: freshKey },
      preventDefault: () => (prevented = true),
    });
    expect(prevented).toBe(true);
  });

  it('AC-011 (C12-05): without the Navigation API everything stays as before (no layer entries)', () => {
    const browser = fakeBrowser({ navigation: false });
    browser.openLayer();
    expect(browser.entries).toHaveLength(1);
    browser.glue.historyBack();
    browser.settle();
    expect(browser.index).toBe(0);
  });
});

/** The same history after a reload: a fresh glue over the entries; the router renews the shown id. */
function fakeBrowserAfterReload(before: ReturnType<typeof fakeBrowser>) {
  const entries = before.entries.map((entry, at) =>
    at === before.index ? { ...entry, state: { id: 'renewed' } } : { ...entry },
  );
  return fakeBrowser({ start: { entries, index: before.index } });
}
