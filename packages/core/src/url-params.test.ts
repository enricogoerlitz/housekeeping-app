import { describe, expect, it } from 'vitest';

import { EMPTY_RECIPE_LIST_FILTER } from './recipe-list';
import { EMPTY_RESTAURANT_LIST_FILTER } from './restaurant-list';
import {
  activityListFromParams,
  activityListToParams,
  calendarFromParams,
  cookingStepFromParam,
  PAGE_PARAMS,
  pageQuery,
  pageParamsBefore,
  readPageParams,
  recipeListFromParams,
  recipeListToParams,
  resolveAddressedId,
  restaurantListFromParams,
  restaurantListToParams,
  safeReturnPath,
  ORIGINS,
  SECTION_START,
  sectionOfOrigin,
  sectionOfPath,
  sectionOfStartPath,
  startPageHref,
  type PageKey,
  type PageParams,
} from './url-params';

const LASAGNE = '0b4a3c52-8e5f-4d1a-9b7e-2f6d8c9a1e01';
const TEST_HOUSEHOLD = '7d1e2f30-4a5b-4c6d-8e9f-a0b1c2d3e4f5';
const OWN_HOUSEHOLD = '1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d';

/** The address the router writes for a page's values: encoded, route ids belong in `path`. */
function pageHref<K extends PageKey>(path: string, page: K, values: PageParams<K>): string {
  const pairs: string[] = [];
  for (const [name, value] of Object.entries(pageQuery(page, values))) {
    if (name === 'id' || value === undefined) continue;
    for (const entry of Array.isArray(value) ? value : [value]) {
      pairs.push(`${encodeURIComponent(name)}=${encodeURIComponent(entry)}`);
    }
  }
  return pairs.length > 0 ? `${path}?${pairs.join('&')}` : path;
}

/** The query of an address as the router hands it over: decoded, repeated names as lists. */
function rawOf(href: string): Record<string, string[]> {
  const raw: Record<string, string[]> = {};
  for (const pair of (href.split('?')[1] ?? '').split('&')) {
    const [key = '', value = ''] = pair.split('=');
    (raw[decodeURIComponent(key)] ??= []).push(decodeURIComponent(value));
  }
  return raw;
}

describe('readPageParams', () => {
  it('AC-034: an unknown sort and an unknown diet are ignored and reported for cleaning', () => {
    const read = readPageParams('rezepte', { sortierung: 'quatsch', ernaehrung: 'fleisch' });
    expect(read.values).toEqual({});
    expect(read.invalid.sort()).toEqual(['ernaehrung', 'sortierung']);
    expect(recipeListFromParams(read.values)).toEqual({
      query: '',
      filter: EMPTY_RECIPE_LIST_FILTER,
      sort: 'recent',
    });
  });

  it('AC-039: a day that does not exist and a view the calendar does not have give the week of today', () => {
    const read = readPageParams('kalender', { tag: '2026-13-40', ansicht: 'tag' });
    expect(read.values).toEqual({});
    expect(read.invalid.sort()).toEqual(['ansicht', 'tag']);
    expect(calendarFromParams(read.values, '2026-11-22')).toEqual({
      view: 'week',
      day: '2026-11-22',
    });
  });

  it('AC-052: an id that is not a uuid is invalid', () => {
    const read = readPageParams('haushalt', { aufgabe: 'abc' });
    expect(read.values).toEqual({});
    expect(read.invalid).toEqual(['aufgabe']);
  });

  it('spec 0021, AC-043: the chore window opened from the calendar stands in its address', () => {
    const chore = '6f1c2b0e-8a4d-4f7e-9b3a-2d5c6e7f8a90';
    expect(readPageParams('kalender', { aufgabe: chore }).values).toEqual({ aufgabe: chore });
    expect(readPageParams('kalender', { aufgabe: 'abc' }).invalid).toEqual(['aufgabe']);
  });

  it('of a repeated single parameter the first counts; a repeated list parameter keeps all', () => {
    const read = readPageParams('rezepte', {
      suche: ['curry', 'reis'],
      gang: ['hauptgericht', 'quatsch', 'dessert'],
    });
    expect(read.values).toEqual({ suche: 'curry', gang: ['hauptgericht', 'dessert'] });
    expect(read.invalid).toEqual(['gang']);
  });

  it('parameters of another page are not read and not reported', () => {
    const read = readPageParams('liste', { ansicht: 'monat', id: LASAGNE });
    expect(read.values).toEqual({});
    expect(read.invalid).toEqual([]);
  });

  it('a value equal to the default is valid but counts as cleanable', () => {
    const read = readPageParams('kalender', { ansicht: 'woche' });
    expect(read.values).toEqual({ ansicht: 'woche' });
    expect(read.invalid).toEqual(['ansicht']);
  });

  it('every page knows the route id only where the route has one', () => {
    expect(Object.keys(PAGE_PARAMS.rezept)).toContain('id');
    expect(Object.keys(PAGE_PARAMS.rezepte)).not.toContain('id');
  });
});

describe('pageParamsBefore', () => {
  it('AC-013 (0019): going back to the page restores every parameter, also one set inside the window', () => {
    // "+ Neu" opened a window over the filtered list; inside it "Drachenfrucht" was shown.
    const before = { filter: 'vorrat' } as const;
    expect(pageQuery('artikel', pageParamsBefore('artikel', before))).toEqual({
      filter: 'vorrat',
      bereich: undefined,
      sortierung: undefined,
      suche: undefined,
      artikel: undefined,
      fenster: undefined,
      von: undefined,
    });
  });
});

describe('pageHref', () => {
  it('AC-032: search, diet and sort of "Essen" in the address', () => {
    const values = recipeListToParams({
      query: 'curry',
      filter: { ...EMPTY_RECIPE_LIST_FILTER, diet: 'vegetarian' },
      sort: 'count',
    });
    expect(pageHref('/rezepte', 'rezepte', values)).toBe(
      '/rezepte?suche=curry&ernaehrung=vegetarisch&sortierung=haeufig',
    );
    const read = readPageParams('rezepte', {
      suche: 'curry',
      ernaehrung: 'vegetarisch',
      sortierung: 'haeufig',
    });
    expect(recipeListFromParams(read.values)).toEqual({
      query: 'curry',
      filter: { ...EMPTY_RECIPE_LIST_FILTER, diet: 'vegetarian' },
      sort: 'count',
    });
  });

  it('AC-035: "Zufall" stays in the address', () => {
    const values = recipeListToParams({
      query: '',
      filter: EMPTY_RECIPE_LIST_FILTER,
      sort: 'random',
    });
    expect(pageHref('/rezepte', 'rezepte', values)).toBe('/rezepte?sortierung=zufall');
    expect(
      recipeListFromParams(readPageParams('rezepte', { sortierung: 'zufall' }).values).sort,
    ).toBe('random');
  });

  it('AC-055: spaces and umlauts are encoded when written and unchanged when read', () => {
    const href = pageHref('/rezepte', 'rezepte', { suche: 'müsli bowl' });
    expect(href).toBe('/rezepte?suche=m%C3%BCsli%20bowl');
    expect(readPageParams('rezepte', rawOf(href)).values).toEqual({
      suche: 'müsli bowl',
    });
  });

  it('defaults, empty values and empty lists are left out', () => {
    expect(
      pageHref('/kalender', 'kalender', { ansicht: 'woche', tag: undefined, fenster: undefined }),
    ).toBe('/kalender');
    expect(pageHref('/rezepte', 'rezepte', { suche: '  ', gang: [] })).toBe('/rezepte');
  });

  it('AC-036: month, day and the day window', () => {
    expect(
      pageHref('/kalender', 'kalender', { ansicht: 'monat', tag: '2026-12-09', fenster: 'tag' }),
    ).toBe('/kalender?ansicht=monat&tag=2026-12-09&fenster=tag');
  });

  it('list parameters repeat', () => {
    expect(pageHref('/rezepte', 'rezepte', { gang: ['hauptgericht', 'dessert'] })).toBe(
      '/rezepte?gang=hauptgericht&gang=dessert',
    );
  });
});

describe('recipe list in the address', () => {
  it('every filter survives the round trip', () => {
    const state = {
      query: 'pasta',
      filter: {
        kind: 'collection' as const,
        favorites: true,
        diet: 'vegan' as const,
        maxMinutes: 30 as const,
        fitsAll: true,
        rare: true,
        unfinished: true,
        selection: true,
        courses: ['main' as const, 'side' as const],
        cuisines: ['italienisch'],
        tags: ['ofen'],
        minRating: 4.5 as const,
      },
      sort: 'title' as const,
    };
    const href = pageHref('/rezepte', 'rezepte', recipeListToParams(state));
    expect(recipeListFromParams(readPageParams('rezepte', rawOf(href)).values)).toEqual(state);
  });
});

describe('restaurant list in the address', () => {
  it('AC-043: the restaurant view with its filter survives the round trip', () => {
    const state = {
      query: 'pizza',
      filter: {
        favorites: true,
        cuisines: ['italienisch'],
        priceLevels: [1, 2] as (1 | 2)[],
        tags: [],
        minRating: 4 as const,
        selection: false,
      },
      sort: 'rating' as const,
    };
    const href = pageHref('/rezepte', 'rezepte', {
      ansicht: 'restaurants',
      ...restaurantListToParams(state),
    });
    expect(href).toBe(
      '/rezepte?ansicht=restaurants&suche=pizza&favoriten=1&kueche=italienisch&bewertung=4&preis=1&preis=2&sortierung=bewertung',
    );
    expect(restaurantListFromParams(readPageParams('rezepte', rawOf(href)).values)).toEqual(state);
  });
  it('"A–Z" is the default and stays out; an unknown sort gives it', () => {
    expect(
      restaurantListToParams({ query: '', filter: EMPTY_RESTAURANT_LIST_FILTER, sort: 'title' })
        .sortierung,
    ).toBeUndefined();
    expect(restaurantListFromParams({ sortierung: 'haeufig' }).sort).toBe('title');
  });
});

describe('"Auswahl" and "Neu" in the address (spec 0070, AC-032, AC-033)', () => {
  it('AC-033: "auswahl=1" is the filter "Auswahl" of recipes and restaurants', () => {
    const values = readPageParams('rezepte', { auswahl: '1' }).values;
    expect(recipeListFromParams(values).filter.selection).toBe(true);
    expect(restaurantListFromParams(values).filter.selection).toBe(true);
    expect(
      restaurantListToParams({
        query: '',
        filter: { ...EMPTY_RESTAURANT_LIST_FILTER, selection: true },
        sort: 'title',
      }).auswahl,
    ).toBe('1');
  });

  it('AC-032: "sortierung=neu" is "Neu" for restaurants', () => {
    expect(restaurantListFromParams({ sortierung: 'neu' }).sort).toBe('new');
    expect(
      restaurantListToParams({ query: '', filter: EMPTY_RESTAURANT_LIST_FILTER, sort: 'new' })
        .sortierung,
    ).toBe('neu');
  });

  it('AC-034: the activity list survives the round trip, the kind as an id or "ohne"', () => {
    const id = '0b1c2d3e-4f50-4a6b-8c7d-9e0f1a2b3c4d';
    for (const kind of [id, 'none'] as const) {
      const state = {
        query: 'kletter',
        filter: { favorites: true, selection: true, kind, minRating: 4 as const },
        sort: 'random' as const,
      };
      const href = pageHref('/erleben', 'rezepte', {
        ansicht: 'aktivitaeten',
        ...activityListToParams(state),
      });
      expect(activityListFromParams(readPageParams('rezepte', rawOf(href)).values)).toEqual(state);
    }
    expect(activityListFromParams({}).sort).toBe('name');
    expect(activityListFromParams({}, 'new').sort).toBe('new');
    expect(readPageParams('rezepte', { aktivitaetsart: 'kultur' }).values.aktivitaetsart).toBe(
      undefined,
    );
  });
});

describe('the window "Auswahl" (spec 0070, AC-036)', () => {
  it('AC-036: "fenster=auswahl" opens the selection over every view of "Erleben"', () => {
    expect(readPageParams('rezepte', { fenster: 'auswahl' }).values.fenster).toBe('auswahl');
  });

  it('AC-036: the pages of a recipe, restaurant and activity open it too', () => {
    for (const page of ['rezept', 'restaurant', 'aktivitaet'] as const) {
      expect(readPageParams(page, { fenster: 'auswahl' }).values.fenster).toBe('auswahl');
    }
  });

  it('AC-079 (spec 0075): the chat of the agent opens it too', () => {
    expect(readPageParams('ki-agent', { fenster: 'auswahl' }).values.fenster).toBe('auswahl');
  });
});

describe('stored sort as the fallback (spec 0036, REQ-002)', () => {
  it('AC-003: without "sortierung" the stored sort of the device applies', () => {
    expect(recipeListFromParams({}, 'title').sort).toBe('title');
    expect(restaurantListFromParams({}, 'rating').sort).toBe('rating');
  });

  it('AC-004: a link with "sortierung" wins over the stored sort', () => {
    expect(recipeListFromParams({ sortierung: 'neu' }, 'title').sort).toBe('new');
    expect(restaurantListFromParams({ sortierung: 'zuletzt' }, 'rating').sort).toBe('lastVisit');
  });

  it('pins: without a stored sort the default stays', () => {
    expect(recipeListFromParams({}).sort).toBe('recent');
    expect(restaurantListFromParams({}).sort).toBe('title');
  });
});

describe('cookingStepFromParam', () => {
  it('AC-045: step 3 of a recipe with six steps is index 2', () => {
    expect(cookingStepFromParam(3, 6)).toBe(2);
  });
  it('AC-046: step 99 shows the last step', () => {
    expect(cookingStepFromParam(99, 6)).toBe(5);
  });
  it('no step is the first', () => {
    expect(cookingStepFromParam(undefined, 6)).toBe(0);
    expect(cookingStepFromParam(2, 0)).toBe(0);
  });
});

describe('safeReturnPath', () => {
  it('AC-047: a path of the app with its query is kept', () => {
    expect(safeReturnPath('/kalender?ansicht=monat&tag=2026-12-09')).toBe(
      '/kalender?ansicht=monat&tag=2026-12-09',
    );
  });
  it('0110 AC-033, AC-035: a Sport path is kept, a foreign one under /sport gives nothing', () => {
    expect(safeReturnPath('/sport/einstellungen')).toBe('/sport/einstellungen');
    expect(safeReturnPath('//fremd.example/sport')).toBeUndefined();
    expect(safeReturnPath('https://fremd.example/sport')).toBeUndefined();
  });
  it('AC-048: foreign hosts, protocol-relative and odd paths give nothing', () => {
    for (const bad of [
      'https://boese.example',
      '//boese.example',
      '/\\boese.example',
      '/%2F%2Fboese.example',
      'javascript:alert(1)',
      ' /kalender',
      '/kalender\n',
      '/kalender%0a',
      '/%00',
      '',
      undefined,
      42,
    ]) {
      expect(safeReturnPath(bad)).toBeUndefined();
    }
  });
  it('AC-048: the root and the sign-in page itself give nothing (the app opens the overview)', () => {
    expect(safeReturnPath('/')).toBeUndefined();
  });
});

describe('resolveAddressedId', () => {
  it('AC-050: an id in no own household is not found', () => {
    expect(resolveAddressedId(OWN_HOUSEHOLD, [])).toEqual({ status: 'missing' });
  });
  it('AC-051: an id in another own household switches to it', () => {
    expect(resolveAddressedId(OWN_HOUSEHOLD, [TEST_HOUSEHOLD])).toEqual({
      status: 'switch',
      householdId: TEST_HOUSEHOLD,
    });
  });
  it('an id in the active household is shown', () => {
    expect(resolveAddressedId(OWN_HOUSEHOLD, [TEST_HOUSEHOLD, OWN_HOUSEHOLD])).toEqual({
      status: 'shown',
    });
  });
});

describe('kochen (spec 0057, AC-015)', () => {
  it('carries the origin of the recipe', () => {
    expect(readPageParams('kochen', { id: LASAGNE, von: 'uebersicht' }).values).toEqual({
      id: LASAGNE,
      von: 'uebersicht',
    });
  });
});

describe('uebersicht (spec 0076, REQ-001)', () => {
  it.each([
    'neu',
    'neu-rezept',
    'neu-restaurant',
    'neu-aktivitaet',
    'neu-eintrag',
    'rezeptzutaten',
    'aus-kalender',
    'neu-dauerposten',
    'neu-reise',
    'neu-reisetasche',
    'neu-artikel',
  ])('AC-002: the window "%s" of "Neu" stands in the address', (fenster) => {
    expect(readPageParams('uebersicht', { fenster })).toEqual({ values: { fenster }, invalid: [] });
  });
  it('AC-002: "Listeneintrag" opens the list with the cursor in its field', () => {
    expect(readPageParams('liste', { fenster: 'neu-posten' }).values).toEqual({
      fenster: 'neu-posten',
    });
  });
  it('AC-002: an unknown window is dropped', () => {
    expect(readPageParams('uebersicht', { fenster: 'quatsch' }).invalid).toEqual(['fenster']);
  });
});

describe('kalender (spec 0076, REQ-012)', () => {
  it('AC-018: the window "Auswahl" stands in the address of the calendar', () => {
    expect(readPageParams('kalender', { fenster: 'auswahl' }).values).toEqual({
      fenster: 'auswahl',
    });
  });
});

describe('sectionOfOrigin', () => {
  it('AC-018: an unknown origin gives the own section', () => {
    expect(sectionOfOrigin('quatsch', 'essen')).toBe('essen');
    expect(sectionOfOrigin(undefined, 'essen')).toBe('essen');
    expect(sectionOfOrigin('uebersicht', 'essen')).toBe('uebersicht');
  });
});

describe('sectionOfPath', () => {
  // Spec 0110, REQ-002: Sport is its own section, never "Verwalten".
  it('0110 AC-005: /sport and every address below it belong to the section "sport"', () => {
    expect(SECTION_START.sport).toBe('/sport');
    expect(sectionOfPath('/sport')).toBe('sport');
    expect(sectionOfPath('/sport/einstellungen')).toBe('sport');
  });
  it('0111 REQ-002: „Trainings“ is a section of its own, so its tab is the highlighted one', () => {
    expect(SECTION_START.trainings).toBe('/sport/trainings');
    expect(sectionOfPath('/sport/trainings')).toBe('trainings');
    expect(sectionOfPath('/sport/trainingsplan')).toBe('sport');
  });
  it('0136 REQ-004: „Kalender“ in Sport is a section of its own, with the activity page in it', () => {
    expect(SECTION_START.sportkalender).toBe('/sport/kalender');
    expect(sectionOfPath('/sport/kalender')).toBe('sportkalender');
    expect(sectionOfPath('/sport/kalender/aktivitaet/x')).toBe('sportkalender');
    expect(sectionOfPath('/kalender')).toBe('kalender');
  });
  it('0136 REQ-004, REQ-005, AC-019: „Nur Sport“ off, the start at a Termin, eintragen', () => {
    expect(readPageParams('kalender', { alle: '1', starten: '1' }).values).toMatchObject({
      alle: '1',
      starten: '1',
    });
    expect(readPageParams('kalender', { alle: 'ja' }).invalid).toEqual(['alle']);
    expect(readPageParams('trainingseinheit', { eintragen: '1' }).values).toMatchObject({
      eintragen: '1',
    });
    expect(readPageParams('sport-aktivitaet', { id: 'abc' }).invalid).toEqual(['id']);
  });
  it('0130 AC-034: „Übungen“ and „Geräte“ are the section "katalog", no tab of the bar', () => {
    expect(SECTION_START.katalog).toBe('/sport/uebungen');
    expect(sectionOfPath('/sport/uebungen')).toBe('katalog');
    expect(sectionOfPath('/sport/geraete')).toBe('katalog');
    expect(sectionOfPath('/sport/uebungenplan')).toBe('sport');
    expect(sectionOfPath('/sport/geraetekammer')).toBe('sport');
  });
  it('0133 AC-019: „Körper“ is the section "koerper", no tab of the bar', () => {
    expect(SECTION_START.koerper).toBe('/sport/koerper');
    expect(sectionOfPath('/sport/koerper')).toBe('koerper');
    expect(sectionOfPath('/sport/koerperbau')).toBe('sport');
  });
  it('0138 AC-034, AC-035: „Ziele“ is the section "ziele", no tab of the bar', () => {
    expect(SECTION_START.ziele).toBe('/sport/ziele');
    expect(sectionOfPath('/sport/ziele')).toBe('ziele');
    expect(sectionOfPath('/sport/zielscheibe')).toBe('sport');
  });
  it('0137 AC-035, AC-036: „Fortschritt“ is the section "fortschritt"', () => {
    expect(SECTION_START.fortschritt).toBe('/sport/fortschritt');
    expect(sectionOfPath('/sport/fortschritt')).toBe('fortschritt');
    expect(sectionOfPath('/sport/fortschrittlich')).toBe('sport');
  });
  it('0110 AC-006: an address that only starts with "sport" is not the section "sport"', () => {
    expect(sectionOfPath('/sportverein')).not.toBe('sport');
    expect(sectionOfPath('/sport-x/einstellungen')).not.toBe('sport');
  });
  it('AC-018: a detail page belongs to its own section without `von`', () => {
    expect(sectionOfPath(`/rezept/${LASAGNE}`)).toBe('essen');
    expect(sectionOfPath(`/restaurant/${LASAGNE}`)).toBe('essen');
    expect(sectionOfPath(`/markt/${LASAGNE}`)).toBe('verwalten');
    expect(sectionOfPath('/einkaufen')).toBe('liste');
    expect(sectionOfPath('/einstellungen')).toBe('verwalten');
  });
  // Spec 0070, REQ-001 (replaces spec 0024, AC-030): the activities live in "Erleben".
  it('0070 REQ-001: "Erleben" is /erleben; an activity belongs to it, the old list addresses too', () => {
    expect(SECTION_START.essen).toBe('/erleben');
    expect(sectionOfPath(`/aktivitaet/${LASAGNE}`)).toBe('essen');
    expect(sectionOfPath('/aktivitaeten')).toBe('essen');
    expect(sectionOfPath('/rezepte')).toBe('essen');
  });
  it('0070 REQ-001: the view "Aktivitäten" and "Auswahl" stand in `ansicht`', () => {
    expect(readPageParams('rezepte', { ansicht: 'aktivitaeten' }).values.ansicht).toBe(
      'aktivitaeten',
    );
    expect(readPageParams('rezepte', { ansicht: 'auswahl' }).values.ansicht).toBe('auswahl');
    expect(
      readPageParams('rezepte', { ansicht: 'aktivitaeten', aktivitaet: LASAGNE }).invalid,
    ).toEqual([]);
  });
  it('a start page is always its own section', () => {
    expect(sectionOfPath('/erleben')).toBe('essen');
  });
});

describe('startPageHref', () => {
  it('AC-012: the start page keeps search and filter but no window and no object', () => {
    expect(startPageHref(`/rezepte?suche=curry&restaurant=${LASAGNE}&fenster=neu`)).toBe(
      '/rezepte?suche=curry',
    );
  });
  it('AC-013: the calendar keeps view and day, the entry window closes', () => {
    expect(
      startPageHref(`/kalender?ansicht=monat&tag=2026-12-09&eintrag=${LASAGNE}&fenster=tag`),
    ).toBe('/kalender?ansicht=monat&tag=2026-12-09');
  });
  it('a query that cannot be decoded gives the bare path', () => {
    expect(startPageHref('/rezepte?suche=%E0%A4%A')).toBe('/rezepte');
  });
});

describe('the recipe quick view on "Essen" (spec 0038)', () => {
  it('AC-001: the recipe beside the list, its portions, variant and windows stand in the address', () => {
    const href = pageHref('/rezepte', 'rezepte', {
      rezept: LASAGNE,
      portionen: 6,
      variante: OWN_HOUSEHOLD,
      fenster: 'vorratscheck',
    });
    const read = readPageParams('rezepte', rawOf(href));
    expect(read.invalid).toEqual([]);
    expect(read.values).toEqual({
      rezept: LASAGNE,
      portionen: 6,
      variante: OWN_HOUSEHOLD,
      fenster: 'vorratscheck',
    });
    expect(readPageParams('rezepte', { fenster: 'sammlung' }).values.fenster).toBe('sammlung');
  });
  it('an id that is no uuid is dropped', () => {
    expect(readPageParams('rezepte', { rezept: 'apfelkuchen' }).invalid).toEqual(['rezept']);
  });
  it('choosing "Essen" again closes the quick view with its portions and variant', () => {
    expect(
      startPageHref(`/rezepte?suche=kuchen&rezept=${LASAGNE}&portionen=6&variante=${LASAGNE}`),
    ).toBe('/rezepte?suche=kuchen');
  });
});

describe('sectionOfStartPath', () => {
  it('names the section of a start page and nothing for other pages', () => {
    expect(sectionOfStartPath('/')).toBe('uebersicht');
    expect(sectionOfStartPath('/erleben')).toBe('essen');
    expect(sectionOfStartPath('/kalender')).toBe('kalender');
    expect(sectionOfStartPath(`/rezept/${LASAGNE}`)).toBeUndefined();
  });
  it('every section has a start path', () => {
    for (const origin of ORIGINS) expect(sectionOfStartPath(SECTION_START[origin])).toBe(origin);
  });
});

describe('pages under "Verwalten" (spec 0031, REQ-036)', () => {
  it.each(['reisen', 'maerkte', 'mitglieder', 'feedback', 'reisetaschen', 'dauerposten'] as const)(
    'AC-081: %s reads its origin from `von`, so "Zurück" names it',
    (page) => {
      expect(readPageParams(page, { von: 'kalender' })).toEqual({
        values: { von: 'kalender' },
        invalid: [],
      });
    },
  );
});

describe('the history of a chore as a page (spec 0114, REQ-007)', () => {
  it('AC-009: reads the chore, an opened entry and its origin', () => {
    expect(
      readPageParams('aufgabe-verlauf', { aufgabe: LASAGNE, verlauf: LASAGNE, von: 'uebersicht' }),
    ).toEqual({ values: { aufgabe: LASAGNE, verlauf: LASAGNE, von: 'uebersicht' }, invalid: [] });
  });

  it('drops an id that is none', () => {
    expect(readPageParams('aufgabe-verlauf', { aufgabe: 'bad' })).toEqual({
      values: {},
      invalid: ['aufgabe'],
    });
  });

  it('belongs to no section of the tab bar', () => {
    expect(sectionOfPath('/aufgabe-verlauf')).toBe('verwalten');
  });
});

describe('"Zeitraum" of "Reisen" as a list (spec 0100, REQ-001)', () => {
  it('AC-005: invalid parts of `zeitraum` are dropped, a list without valid parts is removed', () => {
    expect(readPageParams('reisen', { zeitraum: '2026,xyz' })).toEqual({
      values: { zeitraum: '2026' },
      invalid: [],
    });
    expect(readPageParams('reisen', { zeitraum: '2025,2026-03' })).toEqual({
      values: { zeitraum: '2025,2026-03' },
      invalid: [],
    });
    expect(readPageParams('reisen', { zeitraum: 'xyz' })).toEqual({
      values: {},
      invalid: ['zeitraum'],
    });
  });
});

describe('Trainingsmodus and the page of a training (spec 0132, Entscheidung 20)', () => {
  it('REQ-011: „Fertig um 18:52“ opens „Fertig“ with its minutes; wrong values leave', () => {
    expect(readPageParams('training', { id: LASAGNE, fertig: '1', dauer: '52' }).values).toEqual({
      id: LASAGNE,
      fertig: '1',
      dauer: 52,
    });
    expect(readPageParams('training', { fertig: 'ja', dauer: '1441' }).invalid).toEqual([
      'fertig',
      'dauer',
    ]);
    expect(readPageParams('trainingseinheit', { id: 'abc' }).invalid).toEqual(['id']);
  });

  it('REQ-012: the page of a training highlights „Trainings“, the Trainingsmodus „Heute“', () => {
    expect(sectionOfPath(`/sport/trainings/${LASAGNE}`)).toBe('trainings');
    expect(sectionOfPath('/sport/training')).toBe('sport');
  });
});

describe('The page of a Vorlage (spec 0142, Entscheidung 15)', () => {
  it('AC-009: `/sport/trainings/vorlagen/<id>` takes a uuid and highlights „Trainings“', () => {
    expect(readPageParams('trainingsvorlage', { id: LASAGNE }).values).toEqual({ id: LASAGNE });
    expect(readPageParams('trainingsvorlage', { id: 'abc' }).invalid).toEqual(['id']);
    expect(sectionOfPath(`/sport/trainings/vorlagen/${LASAGNE}`)).toBe('trainings');
  });
});

describe('the window of a "Geplant" row over its page (spec 0125, REQ-001)', () => {
  const pages = ['rezept', 'restaurant', 'aktivitaet', 'rezepte'] as const;
  it.each(pages)('AC-001, AC-003: %s holds an entry or a Termin of a series', (page) => {
    expect(readPageParams(page, { eintrag: LASAGNE }).values).toEqual({ eintrag: LASAGNE });
    const termin = readPageParams(page, { serie: LASAGNE, termin: '2026-12-15' });
    expect(termin.values).toEqual({ serie: LASAGNE, termin: '2026-12-15' });
    expect(termin.invalid).toEqual([]);
  });
  it.each(pages)('AC-005: %s ignores and cleans an id that is no uuid', (page) => {
    const read = readPageParams(page, { eintrag: 'quatsch', termin: '15.12.' });
    expect(read.values).toEqual({});
    expect(read.invalid.sort()).toEqual(['eintrag', 'termin']);
  });
  it('Entscheidung 5: a start page forgets the window of a Termin like that of an entry', () => {
    expect(
      startPageHref(
        `/erleben?ansicht=restaurants&restaurant=${LASAGNE}&serie=${LASAGNE}&termin=2026-12-15`,
      ),
    ).toBe('/erleben?ansicht=restaurants');
    expect(startPageHref(`/kalender?tag=2026-12-09&serie=${LASAGNE}&termin=2026-12-15`)).toBe(
      '/kalender?tag=2026-12-09',
    );
  });
});
