import { describe, expect, it } from 'vitest';

import {
  CLOSING_LOCK_MAX_MS,
  closingPatch,
  EMPTY_PLACE,
  forgetPlace,
  isOwnWindowOnTop,
  openedFromTab,
  keptOpener,
  openerOf,
  originBackPlan,
  backLeadsToHub,
  originFor,
  pageTransition,
  paramsWhileClosing,
  placeAfter,
  placeQuery,
  quickViewOrigin,
  replacingPlace,
  sectionHref,
  manageEntryHref,
  tabPressAction,
  windowClosedByBack,
  type WindowEntry,
} from './place';

const LASAGNE = '6f1d2c3b-4a5e-4f60-8a7b-9c0d1e2f3a4b';
const CURRY = '7a2e3d4c-5b6f-4a71-9b8c-0d1e2f3a4b5c';

describe('placeQuery', () => {
  it('writes every parameter but the route id, repeated ones as often as given', () => {
    expect(
      placeQuery({ id: LASAGNE, suche: 'curry & reis', ernaehrung: ['vegan', 'vegetarisch'] }),
    ).toBe('?suche=curry%20%26%20reis&ernaehrung=vegan&ernaehrung=vegetarisch');
  });

  it('is empty without parameters', () => {
    expect(placeQuery({ id: LASAGNE, suche: undefined })).toBe('');
  });
});

describe('placeAfter', () => {
  it('remembers the address and its section, and the start page as last left (REQ-005)', () => {
    const place = placeAfter(EMPTY_PLACE, '/erleben', { suche: 'curry', fenster: 'neu' });
    expect(place.current).toEqual({ href: '/erleben?suche=curry&fenster=neu', section: 'essen' });
    expect(place.startPages).toEqual({ essen: '/erleben?suche=curry' });
  });

  it('spec 0057 AC-014: keeps the start pages; a recipe opened from the overview highlights "Übersicht"', () => {
    const list = placeAfter(EMPTY_PLACE, '/erleben', { suche: 'curry' });
    const detail = placeAfter(list, `/rezept/${LASAGNE}`, { id: LASAGNE, von: 'uebersicht' });
    expect(detail.current).toEqual({
      href: `/rezept/${LASAGNE}?von=uebersicht`,
      section: 'uebersicht',
    });
    expect(detail.startPages).toEqual({ essen: '/erleben?suche=curry' });
  });

  it('spec 0057 AC-017: an activity opened from the calendar highlights "Kalender"', () => {
    const calendar = placeAfter(EMPTY_PLACE, '/kalender', { ansicht: 'woche' });
    const activity = placeAfter(calendar, `/aktivitaet/${LASAGNE}`, {
      id: LASAGNE,
      von: 'kalender',
    });
    expect(activity.current?.section).toBe('kalender');
    // "Zurück" still names the calendar and goes back to it (spec 0019, AC-016).
    const opener = openerOf(activity, `/aktivitaet/${LASAGNE}`);
    expect(
      originBackPlan({ von: 'kalender', own: 'verwalten', opener, place: activity }),
    ).toMatchObject({ section: 'kalender', label: 'Kalender', historyBack: true });
  });

  it('spec 0057 AC-015: cooking opened from a recipe of the overview keeps "Übersicht"', () => {
    const cooking = placeAfter(EMPTY_PLACE, `/rezept/${LASAGNE}/kochen`, {
      id: LASAGNE,
      von: 'uebersicht',
    });
    expect(cooking.current?.section).toBe('uebersicht');
  });

  it('spec 0057 AC-018, AC-019: without `von`, or with an unknown one, the page highlights its own section', () => {
    expect(
      placeAfter(EMPTY_PLACE, `/aktivitaet/${LASAGNE}`, { id: LASAGNE }).current?.section, // Spec 0070: activities live in "Erleben".
    ).toBe('essen');
    expect(placeAfter(EMPTY_PLACE, `/rezept/${LASAGNE}`, { id: LASAGNE }).current?.section).toBe(
      'essen',
    );
    expect(
      placeAfter(EMPTY_PLACE, `/rezept/${LASAGNE}`, { id: LASAGNE, von: 'quatsch' }).current
        ?.section,
    ).toBe('essen');
  });

  it('spec 0057 REQ-003: a tab start page always highlights itself, also with `von`', () => {
    expect(placeAfter(EMPTY_PLACE, '/erleben', { von: 'kalender' }).current?.section).toBe('essen');
    // "Reisen" is no tab: opened from the calendar it keeps "Kalender".
    expect(placeAfter(EMPTY_PLACE, '/reisen', { von: 'kalender' }).current?.section).toBe(
      'kalender',
    );
  });

  it('spec 0057 AC-017: an activity or restaurant beside the list, opened from the calendar, highlights "Kalender"', () => {
    const calendar = placeAfter(EMPTY_PLACE, '/kalender', {});
    for (const name of ['aktivitaet', 'restaurant']) {
      const beside = placeAfter(calendar, '/erleben', { [name]: LASAGNE, von: 'kalender' });
      expect(beside.current?.section).toBe('kalender');
      // "Erleben" then opens the list as its own, without the origin.
      expect(tabPressAction(beside, 'essen')).toEqual({ kind: 'open', href: '/erleben' });
    }
    // AC-018: without `von` its own section.
    expect(placeAfter(calendar, '/erleben', { aktivitaet: LASAGNE }).current?.section).toBe(
      'essen',
    );
  });

  it('spec 0057 AC-016: a page opened from a page with `von` inherits its section', () => {
    const overview = placeAfter(EMPTY_PLACE, '/', {});
    const first = placeAfter(overview, `/rezept/${LASAGNE}`, { id: LASAGNE, von: 'uebersicht' });
    const von = originFor(first, 'essen');
    expect(von).toBe('uebersicht');
    const second = placeAfter(first, `/rezept/${CURRY}`, { id: CURRY, von });
    expect(second.current?.section).toBe('uebersicht');
    // "Zurück" goes one step, to the first recipe.
    const opener = openerOf(second, `/rezept/${CURRY}`);
    expect(originBackPlan({ von, own: 'essen', opener, place: second })).toMatchObject({
      label: 'Übersicht',
      historyBack: true,
    });
  });

  it('does not change the state it was given', () => {
    placeAfter(EMPTY_PLACE, '/erleben', {});
    expect(EMPTY_PLACE).toEqual({ startPages: {} });
  });
});

describe('sectionHref', () => {
  it('opens a section at its start page as last left (REQ-005)', () => {
    const place = placeAfter(EMPTY_PLACE, '/kalender', { ansicht: 'monat' });
    expect(sectionHref(place, 'kalender')).toBe('/kalender?ansicht=monat');
  });

  it('opens a section never visited at its start', () => {
    expect(sectionHref(EMPTY_PLACE, 'haushalt')).toBe('/haushalt');
    expect(sectionHref(EMPTY_PLACE, 'uebersicht')).toBe('/');
  });
});

describe('manageEntryHref (spec 0190, REQ-005, K11-10)', () => {
  const chat = placeAfter(EMPTY_PLACE, '/ki-agent', { chat: 'c1', fenster: 'verlauf' });
  const left = placeAfter(chat, '/liste', {});

  it('AC-014: "KI-Agent" under "Verwalten" opens the chat last left', () => {
    expect(manageEntryHref(left, '/ki-agent')).toBe('/ki-agent?chat=c1');
  });

  it('a section without a page left yet, and every other page, open as named', () => {
    expect(manageEntryHref(EMPTY_PLACE, '/ki-agent')).toBe('/ki-agent');
    expect(manageEntryHref(left, '/maerkte')).toBe('/maerkte');
  });
});

describe('originFor', () => {
  it('names the current section when it is another one (REQ-006)', () => {
    const place = placeAfter(EMPTY_PLACE, '/', {});
    expect(originFor(place, 'essen')).toBe('uebersicht');
  });

  it('names nothing inside the own section or before the first address', () => {
    const place = placeAfter(EMPTY_PLACE, '/erleben', {});
    expect(originFor(place, 'essen')).toBeUndefined();
    expect(originFor(EMPTY_PLACE, 'essen')).toBeUndefined();
  });
});

describe('openerOf', () => {
  it('is the address the page was opened from', () => {
    const place = placeAfter(EMPTY_PLACE, '/', {});
    expect(openerOf(place, `/rezept/${LASAGNE}`)).toEqual({ href: '/', section: 'uebersicht' });
  });

  it('is the address before when the page mounts only after the router showed it (a lazy tab)', () => {
    const shopping = placeAfter(EMPTY_PLACE, '/einkaufen', {});
    const stores = placeAfter(shopping, '/maerkte', { von: 'liste' });
    expect(openerOf(stores, '/maerkte')).toEqual({ href: '/einkaufen', section: 'liste' });
  });

  it('review 0031: after the address was replaced (back after sign-in) nothing below is the opener', () => {
    const home = placeAfter(EMPTY_PLACE, '/', {});
    const forgotten = forgetPlace(home);
    expect(openerOf(forgotten, `/rezept/${LASAGNE}`)).toBeUndefined();
    const articles = placeAfter(forgotten, '/artikel', { von: 'uebersicht' });
    expect(openerOf(articles, '/artikel')).toBeUndefined();
    expect(forgotten.startPages).toEqual(home.startPages);
  });

  it('is nothing when the current address is the page itself (deep link mounted again)', () => {
    const place = placeAfter(EMPTY_PLACE, `/rezept/${LASAGNE}`, { id: LASAGNE, schritt: '2' });
    expect(openerOf(place, `/rezept/${LASAGNE}`)).toBeUndefined();
    expect(openerOf(EMPTY_PLACE, `/rezept/${LASAGNE}`)).toBeUndefined();
  });
});

describe('replacingPlace (spec 0169, REQ-005)', () => {
  const list = placeAfter(EMPTY_PLACE, '/erleben', {});
  const lasagne = placeAfter(list, `/rezept/${LASAGNE}`, { id: LASAGNE });

  it('AC-009: a page that replaces the one shown keeps its opener, the list', () => {
    const replacing = replacingPlace(lasagne);
    expect(openerOf(replacing, `/rezept/${CURRY}`)).toEqual({ href: '/erleben', section: 'essen' });
    const curry = placeAfter(replacing, `/rezept/${CURRY}`, { id: CURRY });
    expect(curry.previous).toEqual({ href: '/erleben', section: 'essen' });
    // A second swipe still finds the list.
    expect(openerOf(replacingPlace(curry), `/rezept/${LASAGNE}`)).toEqual({
      href: '/erleben',
      section: 'essen',
    });
  });

  it('AC-010: opened from a collection, the collection stays the opener', () => {
    const collection = placeAfter(list, `/rezept/${CURRY}`, { id: CURRY });
    const first = placeAfter(collection, `/rezept/${LASAGNE}`, { id: LASAGNE });
    const replacing = replacingPlace(first);
    const third = '8b3f4e5d-6c7a-4b82-8c9d-1e2f3a4b5c6d';
    expect(openerOf(replacing, `/rezept/${third}`)?.href).toBe(`/rezept/${CURRY}`);
  });

  it('AC-011: without a replace the page before is the opener', () => {
    expect(openerOf(lasagne, `/rezept/${CURRY}`)?.href).toBe(`/rezept/${LASAGNE}`);
    // The mark is gone after the next address.
    const after = placeAfter(replacingPlace(lasagne), `/rezept/${CURRY}`, { id: CURRY });
    expect(openerOf(after, `/rezept/${LASAGNE}`)?.href).toBe(`/rezept/${CURRY}`);
  });
});

describe('originBackPlan', () => {
  const overview = placeAfter(EMPTY_PLACE, '/', {});

  it('AC-024 (spec 0201): with `listOnly`, from another page of its section it opens the list', () => {
    // „Nächstes Mal planen“ opens the new plan from the training's page.
    const list = placeAfter(EMPTY_PLACE, '/sport/trainings', {});
    const training = placeAfter(list, '/sport/trainings/w1', {});
    const fromTraining = { von: 'trainings', own: 'trainings', opener: training.current } as const;
    expect(originBackPlan({ ...fromTraining, place: training, listOnly: true })).toEqual({
      section: 'trainings',
      label: 'Trainings',
      historyBack: false,
      href: '/sport/trainings',
    });
    expect(originBackPlan({ ...fromTraining, place: training }).historyBack).toBe(true);
    const fromList = originBackPlan({
      von: 'trainings',
      own: 'trainings',
      opener: list.current,
      place: list,
      listOnly: true,
    });
    expect(fromList.historyBack).toBe(true);
  });

  it('AC-018: goes back one entry when that is the origin', () => {
    const plan = originBackPlan({
      von: 'uebersicht',
      own: 'essen',
      opener: overview.current,
      place: overview,
    });
    expect(plan).toEqual({
      section: 'uebersicht',
      label: 'Übersicht',
      historyBack: true,
      href: '/',
    });
  });

  it('AC-018: opens the origin start page after a deep link, never leaves the app', () => {
    const plan = originBackPlan({
      von: 'kalender',
      own: 'essen',
      opener: undefined,
      place: EMPTY_PLACE,
    });
    expect(plan).toEqual({
      section: 'kalender',
      label: 'Kalender',
      historyBack: false,
      href: '/kalender',
    });
  });

  it('uses the page own list without `von`, e.g. "Märkte"', () => {
    const plan = originBackPlan({
      von: undefined,
      own: 'verwalten',
      opener: overview.current,
      place: overview,
      home: { label: 'Märkte', href: '/maerkte' },
    });
    expect(plan).toEqual({
      section: 'verwalten',
      label: 'Märkte',
      historyBack: false,
      href: '/maerkte',
    });
  });

  it('goes back one entry to its own list, whatever section the list itself names', () => {
    // "Märkte" opened from the list (von=liste), then "Rewe Südstadt" from "Märkte".
    const stores = placeAfter(EMPTY_PLACE, '/maerkte', { von: 'liste' });
    const plan = originBackPlan({
      von: undefined,
      own: 'verwalten',
      opener: stores.current,
      place: stores,
      home: { label: 'Märkte', href: '/maerkte' },
    });
    expect(plan).toEqual({
      section: 'verwalten',
      label: 'Märkte',
      historyBack: true,
      href: '/maerkte',
    });
  });

  it('opens the own section start page when the opener is another section and no `von` came', () => {
    const plan = originBackPlan({
      von: undefined,
      own: 'essen',
      opener: overview.current,
      place: overview,
    });
    expect(plan).toEqual({
      section: 'essen',
      label: 'Erleben',
      historyBack: false,
      href: '/erleben',
    });
  });
});

describe('quickViewOrigin', () => {
  it('AC-006: a restaurant opened from the calendar beside the Essen list leads back there', () => {
    expect(quickViewOrigin('kalender', 'essen')).toBe('kalender');
  });

  it('AC-006: without `von` or from its own section ✕ only closes the quick view', () => {
    expect(quickViewOrigin(undefined, 'essen')).toBeUndefined();
    expect(quickViewOrigin('essen', 'essen')).toBeUndefined();
  });
});

describe('windows in the browser history', () => {
  const close = () => undefined;
  const stack: WindowEntry[] = [{ entryId: 7, base: '/kalender?ansicht=monat', close }];

  it('a back to the copy below the window only closes the window', () => {
    expect(windowClosedByBack(stack, 7, '/kalender?ansicht=monat')).toBe(stack[0]);
  });

  it('any other back is the router’s', () => {
    expect(windowClosedByBack(stack, 8, '/kalender?ansicht=monat')).toBeUndefined();
    expect(windowClosedByBack(stack, 7, '/erleben')).toBeUndefined();
    expect(windowClosedByBack([], 7, '/kalender')).toBeUndefined();
  });

  it('AC-042: ✕ goes back only for a window opened in this session', () => {
    expect(isOwnWindowOnTop(stack, 7, '/kalender?ansicht=monat&fenster=tag')).toBe(true);
    expect(isOwnWindowOnTop(stack, 7, '/kalender?ansicht=monat')).toBe(false);
    expect(isOwnWindowOnTop(stack, 9, '/kalender?ansicht=monat&fenster=tag')).toBe(false);
    expect(isOwnWindowOnTop([], 7, '/kalender?fenster=tag')).toBe(false);
  });
});

describe('tabPressAction (spec 0057, REQ-002)', () => {
  it('AC-009, AC-010: on the section start page as last left it scrolls to the top', () => {
    const list = placeAfter(EMPTY_PLACE, '/erleben', { suche: 'curry' });
    expect(tabPressAction(list, 'essen')).toEqual({ kind: 'top' });
    expect(tabPressAction(placeAfter(EMPTY_PLACE, '/', {}), 'uebersicht')).toEqual({
      kind: 'top',
    });
  });

  it('AC-011: on a detail page of the section it opens the start page as last left', () => {
    const list = placeAfter(EMPTY_PLACE, '/erleben', { suche: 'curry' });
    const detail = placeAfter(list, `/rezept/${LASAGNE}`, { id: LASAGNE });
    expect(tabPressAction(detail, 'essen')).toEqual({ kind: 'open', href: '/erleben?suche=curry' });
  });

  it('AC-012: a window on the start page closes, the rest of the address stays', () => {
    const list = placeAfter(EMPTY_PLACE, '/liste', { posten: LASAGNE });
    expect(tabPressAction(list, 'liste')).toEqual({ kind: 'open', href: '/liste' });
  });

  it('AC-020: another section opens its start page', () => {
    const overview = placeAfter(EMPTY_PLACE, '/', {});
    const detail = placeAfter(overview, `/rezept/${LASAGNE}`, { id: LASAGNE, von: 'uebersicht' });
    expect(tabPressAction(detail, 'uebersicht')).toEqual({ kind: 'open', href: '/' });
    expect(tabPressAction(detail, 'essen')).toEqual({ kind: 'open', href: '/erleben' });
  });

  it('before the first address it opens the start page', () => {
    expect(tabPressAction(EMPTY_PLACE, 'kalender')).toEqual({ kind: 'open', href: '/kalender' });
  });
});

describe("tabPressAction in Sport's calendar (spec 0136, REQ-004)", () => {
  it("AC-011: „Kalender“ in Sport, away from today, goes to today like Zuhause's", () => {
    const at = placeAfter(EMPTY_PLACE, '/sport/kalender', { tag: '2026-12-24' });
    expect(tabPressAction(at, 'sportkalender', '2026-12-10')).toEqual({ kind: 'today' });
    const now = placeAfter(EMPTY_PLACE, '/sport/kalender', {});
    expect(tabPressAction(now, 'sportkalender', '2026-12-10')).toEqual({ kind: 'top' });
  });
});

describe('keptOpener (spec 0186, REQ-002, N10-02)', () => {
  it('AC-002: a page keeps the opener it was opened from while its address stays', () => {
    const list = placeAfter(EMPTY_PLACE, '/erleben', {});
    const kept = keptOpener(undefined, list, `/rezept/${LASAGNE}`);
    expect(kept.opener).toEqual({ href: '/erleben', section: 'essen' });
    const shown = placeAfter(list, `/rezept/${LASAGNE}`, {});
    expect(keptOpener(kept, shown, `/rezept/${LASAGNE}`)).toBe(kept);
  });

  it('AC-002: the same page shown again for another entry (the stack reused it) takes the opener anew', () => {
    const list = placeAfter(EMPTY_PLACE, '/erleben', {});
    const lasagne = keptOpener(undefined, list, `/rezept/${LASAGNE}`);
    const shown = placeAfter(list, `/rezept/${LASAGNE}`, {});
    const calendar = placeAfter(shown, '/kalender', { eintrag: 'e1' });
    // Before the router's address reached the tracker …
    expect(keptOpener(lasagne, calendar, `/rezept/${CURRY}`).opener).toEqual({
      href: '/kalender?eintrag=e1',
      section: 'kalender',
    });
    // … and after it.
    const curry = placeAfter(calendar, `/rezept/${CURRY}`, { von: 'kalender' });
    expect(keptOpener(lasagne, curry, `/rezept/${CURRY}`).opener).toEqual({
      href: '/kalender?eintrag=e1',
      section: 'kalender',
    });
  });

  it('spec 0187, AC-006: a page under another one keeps its opener; back on it, "‹ Liste" stays', () => {
    // Liste › Verwalten › Märkte: the router's address is that of the page on top, also for
    // "Verwalten" below it, which stays mounted.
    const list = placeAfter(EMPTY_PLACE, '/liste', {});
    const manage = keptOpener(undefined, list, '/verwalten');
    expect(manage.opener).toEqual({ href: '/liste', section: 'liste' });
    const shown = placeAfter(list, '/verwalten', {});
    const stores = placeAfter(shown, '/maerkte', {});
    expect(keptOpener(manage, stores, '/maerkte', false)).toBe(manage);
    const backOnManage = placeAfter(stores, '/verwalten', {});
    expect(keptOpener(manage, backOnManage, '/verwalten')).toBe(manage);
  });
});

describe('tabPressAction in the calendar (spec 0114, REQ-015)', () => {
  const TODAY = '2026-12-10';
  const at = (params: Record<string, string>) => placeAfter(EMPTY_PLACE, '/kalender', params);

  it('AC-021: in the calendar, away from the week of today, the tab goes to today', () => {
    expect(tabPressAction(at({ tag: '2026-12-24' }), 'kalender', TODAY)).toEqual({
      kind: 'today',
    });
    expect(tabPressAction(at({ tag: '2026-11-30' }), 'kalender', TODAY)).toEqual({
      kind: 'today',
    });
  });

  it('spec 0186 AC-013 (replaces AC-022 for the week): in the week of today the tab brings today up', () => {
    expect(tabPressAction(at({}), 'kalender', TODAY)).toEqual({ kind: 'today' });
    expect(tabPressAction(at({ tag: '2026-12-07' }), 'kalender', TODAY)).toEqual({ kind: 'today' });
    // Sport keeps its calendar as it is.
    const sport = placeAfter(EMPTY_PLACE, '/sport/kalender', {});
    expect(tabPressAction(sport, 'sportkalender', TODAY)).toEqual({ kind: 'top' });
  });

  it('AC-022: month and year at the period of today scroll to the top as before (R-18)', () => {
    expect(tabPressAction(at({ ansicht: 'monat', tag: '2026-12-01' }), 'kalender', TODAY)).toEqual({
      kind: 'top',
    });
  });

  it('AC-023: month and year away from today go to today as well', () => {
    expect(tabPressAction(at({ ansicht: 'monat', tag: '2027-02-01' }), 'kalender', TODAY)).toEqual({
      kind: 'today',
    });
    expect(tabPressAction(at({ ansicht: 'jahr', tag: '2025-01-01' }), 'kalender', TODAY)).toEqual({
      kind: 'today',
    });
  });

  it('AC-024: from another section it opens the calendar where it was left, not at today', () => {
    const overview = placeAfter(at({ tag: '2026-12-24' }), '/', {});
    expect(tabPressAction(overview, 'kalender', TODAY)).toEqual({
      kind: 'open',
      href: '/kalender?tag=2026-12-24',
    });
  });

  it('AC-024: a window open in the calendar closes first, the period stays', () => {
    const open = at({ tag: '2026-12-24', fenster: 'neu-reise' });
    expect(tabPressAction(open, 'kalender', TODAY)).toEqual({
      kind: 'open',
      href: '/kalender?tag=2026-12-24',
    });
  });

  it('without a day given, the calendar is not asked', () => {
    expect(tabPressAction(at({ tag: '2026-12-24' }), 'kalender')).toEqual({ kind: 'top' });
    expect(tabPressAction(placeAfter(EMPTY_PLACE, '/erleben', {}), 'essen', TODAY)).toEqual({
      kind: 'top',
    });
  });
});

describe('tabPressAction in the overview (spec 0129, REQ-001, REQ-002)', () => {
  const TODAY = '2026-12-11';
  const at = (params: Record<string, string>) => placeAfter(EMPTY_PLACE, '/', params);

  it('AC-001: on another day than today, the tab goes to today', () => {
    expect(tabPressAction(at({ tag: '2026-12-20' }), 'uebersicht', TODAY)).toEqual({
      kind: 'today',
    });
    expect(tabPressAction(at({ tag: '2026-11-02' }), 'uebersicht', TODAY)).toEqual({
      kind: 'today',
    });
  });

  it("AC-002: within today's seven days, another day still goes to today", () => {
    expect(tabPressAction(at({ tag: '2026-12-12' }), 'uebersicht', TODAY)).toEqual({
      kind: 'today',
    });
  });

  it('AC-003: at today it scrolls to the top as before', () => {
    expect(tabPressAction(at({}), 'uebersicht', TODAY)).toEqual({ kind: 'top' });
    expect(tabPressAction(at({ tag: TODAY }), 'uebersicht', TODAY)).toEqual({ kind: 'top' });
  });

  it('AC-003: an invalid day shows today, so it scrolls to the top', () => {
    expect(tabPressAction(at({ tag: 'gestern' }), 'uebersicht', TODAY)).toEqual({ kind: 'top' });
  });

  it('AC-004: a window open on another day closes first, the day stays', () => {
    expect(tabPressAction(at({ tag: '2026-12-20', fenster: 'neu' }), 'uebersicht', TODAY)).toEqual({
      kind: 'open',
      href: '/?tag=2026-12-20',
    });
  });

  it('AC-006: from another section it opens the overview on the day it was left', () => {
    const calendar = placeAfter(at({ tag: '2026-12-20' }), '/kalender', {});
    expect(tabPressAction(calendar, 'uebersicht', TODAY)).toEqual({
      kind: 'open',
      href: '/?tag=2026-12-20',
    });
    const back = placeAfter(calendar, '/', { tag: '2026-12-20' });
    expect(tabPressAction(back, 'uebersicht', TODAY)).toEqual({ kind: 'today' });
  });
});

describe('originBackPlan from a collection (spec 0088, REQ-008)', () => {
  const collection = placeAfter(EMPTY_PLACE, `/rezept/${LASAGNE}`, { id: LASAGNE });

  it('AC-017: names the collection it goes back to', () => {
    const plan = originBackPlan({
      von: undefined,
      own: 'essen',
      opener: collection.current,
      place: collection,
      openerTitle: 'Grillabend',
    });
    expect(plan).toMatchObject({ label: 'Grillabend', historyBack: true });
  });

  it('AC-018: names the section when the page was not opened from an entry', () => {
    const list = placeAfter(EMPTY_PLACE, '/erleben', {});
    const plan = originBackPlan({
      von: undefined,
      own: 'essen',
      opener: list.current,
      place: list,
    });
    expect(plan.label).toBe('Erleben');
  });

  it('AC-017: keeps the origin name when the way back does not lead to the entry', () => {
    const plan = originBackPlan({
      von: 'uebersicht',
      own: 'essen',
      opener: collection.current,
      place: collection,
      openerTitle: 'Grillabend',
    });
    expect(plan.label).toBe('Übersicht');
  });
});

describe('pageTransition (spec 0088)', () => {
  it('AC-001: a detail page of another section opened from a start page slides in', () => {
    expect(pageTransition({ back: false, from: '/', to: `/rezept/${LASAGNE}` })).toBe('push');
  });

  it('AC-004: a page outside the tab bar slides in, also over another one', () => {
    expect(pageTransition({ back: false, from: '/', to: '/verwalten' })).toBe('push');
    expect(pageTransition({ back: false, from: '/verwalten', to: '/ki-agent' })).toBe('push');
  });

  it('AC-006: back from a detail page of another section to a start page slides out', () => {
    expect(pageTransition({ back: true, from: `/aktivitaet/${CURRY}`, to: '/' })).toBe('pop');
    expect(pageTransition({ back: true, from: '/ki-agent', to: '/verwalten' })).toBe('pop');
  });

  it('AC-010: between two start pages of the tab bar it is a cut, either way', () => {
    expect(pageTransition({ back: false, from: '/', to: '/kalender' })).toBe('cut');
    expect(pageTransition({ back: true, from: '/kalender', to: '/' })).toBe('cut');
  });

  it('AC-010: a start page reached forward from a page above is a cut (the tab bar)', () => {
    expect(pageTransition({ back: false, from: '/verwalten', to: '/liste' })).toBe('cut');
  });

  it('without a page before it is a cut (the first page after loading)', () => {
    expect(pageTransition({ back: false, from: undefined, to: '/verwalten' })).toBe('cut');
  });
});

describe('a window closed through the address (spec 0174, REQ-004)', () => {
  it('AC-017: from the tap that closes it, the page reads the window as closed', () => {
    const shown = paramsWhileClosing(
      { ansicht: 'anstehend', fenster: 'neu-aufgabe' },
      {
        fenster: undefined,
      },
    );
    expect(shown.values).toEqual({ ansicht: 'anstehend', fenster: undefined });
    expect(shown.arrived).toBe(false);
  });

  it('AC-019: once the address has it, the address counts again', () => {
    const values: { ansicht: string; fenster?: string } = { ansicht: 'alle' };
    const shown = paramsWhileClosing(values, { fenster: undefined });
    expect(shown).toEqual({ values: { ansicht: 'alle' }, arrived: true });
  });

  it('AC-019: lists compare by their values, not by identity', () => {
    expect(paramsWhileClosing({ tag: ['a', 'b'] }, { tag: ['a', 'b'] }).arrived).toBe(true);
    expect(paramsWhileClosing({ tag: ['a'] }, { tag: ['a', 'b'] }).values).toEqual({
      tag: ['a', 'b'],
    });
  });

  it('without a window closing the address is read as it is', () => {
    const values = { fenster: 'erledigt' };
    expect(paramsWhileClosing(values, undefined)).toEqual({ values, arrived: true });
  });
});

describe('the closing lock (spec 0187, C10-03)', () => {
  const lock = { page: 'kalender', patch: { fenster: undefined }, since: 1_000 };

  it('AC-019: while fresh, it covers the address of its own page only', () => {
    expect(closingPatch(lock, 'kalender', 1_100)).toEqual({ fenster: undefined });
    expect(closingPatch(lock, 'liste', 1_100)).toBeUndefined();
    expect(closingPatch(undefined, 'kalender', 1_100)).toBeUndefined();
  });

  it('AC-019: a lock left behind by a page that unmounted ends, and a later window opens', () => {
    const later = closingPatch(lock, 'kalender', 1_000 + CLOSING_LOCK_MAX_MS);
    expect(later).toBeUndefined();
    expect(paramsWhileClosing({ fenster: 'einplanen' }, later).values).toEqual({
      fenster: 'einplanen',
    });
  });
});

describe('openedFromTab (spec 0187, REQ-005, B10-04)', () => {
  it('AC-006: shown again from a tab, a page that stays mounted counts as opened anew', () => {
    expect(openedFromTab({ href: '/haushalt', section: 'haushalt' })).toBe(true);
    expect(openedFromTab({ href: '/kalender?ansicht=monat', section: 'kalender' })).toBe(true);
  });

  it('AC-006: back from a page under it, or without an opener, it keeps its place', () => {
    expect(openedFromTab({ href: '/artikel', section: 'verwalten' })).toBe(false);
    expect(openedFromTab(undefined)).toBe(false);
  });
});

describe('backLeadsToHub (spec 0197, REQ-006)', () => {
  const at = (href: string) => placeAfter(EMPTY_PLACE, href, {});

  it('AC-011: a page under "Verwalten" opened from the sidebar leads back to the hub', () => {
    const calendar = at('/kalender');
    const articles = placeAfter(calendar, '/artikel', {});
    const opener = openerOf(articles, '/artikel');
    expect(
      backLeadsToHub(originBackPlan({ von: undefined, own: 'verwalten', opener, place: articles })),
    ).toBe(true);
  });

  it('AC-012: back to a section ("‹ Liste") or to the own list ("‹ Märkte") is no hub', () => {
    const list = at('/liste');
    const articles = placeAfter(list, '/artikel', { von: 'liste' });
    const opener = openerOf(articles, '/artikel');
    expect(
      backLeadsToHub(originBackPlan({ von: 'liste', own: 'verwalten', opener, place: articles })),
    ).toBe(false);
    const store = at('/markt/1');
    expect(
      backLeadsToHub(
        originBackPlan({
          von: undefined,
          own: 'verwalten',
          opener: undefined,
          place: store,
          home: { label: 'Märkte', href: '/maerkte' },
        }),
      ),
    ).toBe(false);
  });
});
