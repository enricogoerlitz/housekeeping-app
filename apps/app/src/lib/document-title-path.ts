const APP = 'Housekeeping';

const PAGES: Record<string, string> = {
  '': 'Übersicht',
  erleben: 'Rezepte',
  rezepte: 'Rezepte',
  aktivitaeten: 'Aktivitäten',
  rezept: 'Rezept',
  restaurant: 'Restaurant',
  aktivitaet: 'Aktivität',
  kalender: 'Kalender',
  liste: 'Einkaufsliste',
  einkaufen: 'Einkaufen',
  haushalt: 'Haushalt',
  'ki-agent': 'KI-Agent',
  reisetaschen: 'Reisetaschen',
  reisetasche: 'Reisetasche',
  reisen: 'Urlaub & Reisen',
  artikel: 'Artikel',
  maerkte: 'Märkte & Bereiche',
  markt: 'Markt',
  dauerposten: 'Dauerposten',
  mitglieder: 'Haushalt & Mitglieder',
  feedback: 'Feedback',
  einstellungen: 'Einstellungen',
  verwalten: 'Verwalten',
  'aufgabe-verlauf': 'Verlauf',
  teilen: 'Teilen',
};

const ERLEBEN_VIEWS: Record<string, string> = {
  restaurants: 'Restaurants',
  aktivitaeten: 'Aktivitäten',
};

/** The pages of one thing with a name of its own, by the first part of their path. */
const NAMED_PAGES = {
  rezept: 'recipe',
  restaurant: 'restaurant',
  aktivitaet: 'activity',
  markt: 'store',
  reisetasche: 'bag',
} as const;

export type NamedPageKind = (typeof NAMED_PAGES)[keyof typeof NAMED_PAGES];

/** Which named thing a path shows, e.g. `/rezept/abc/kochen` → the recipe abc (spec 0205). */
export function namedPage(pathname: string): { kind: NamedPageKind; id: string } | undefined {
  const [first, id] = pathname.split('/').filter(Boolean);
  const kind = first ? NAMED_PAGES[first as keyof typeof NAMED_PAGES] : undefined;
  return kind && id ? { kind, id } : undefined;
}

/**
 * The title of the browser tab per page: "<Seite> – Housekeeping" (WCAG 2.4.2, Spec 0194,
 * REQ-013, Y11-11); a page of one thing carries its name, "Lasagne – Housekeeping" (spec 0205,
 * REQ-012, D12-07). An unknown path is just "Housekeeping".
 */
export function documentTitle(pathname: string, search = '', name?: string): string {
  const parts = pathname.split('/').filter(Boolean);
  const first = parts[0] ?? '';
  let page = PAGES[first];
  if (page === undefined) return APP;
  const cooking = first === 'rezept' && parts[2] === 'kochen';
  if (name && namedPage(pathname)) return `${cooking ? `${name} kochen` : name} – ${APP}`;
  if (first === 'erleben') {
    const view = new URLSearchParams(search).get('ansicht');
    page = (view && ERLEBEN_VIEWS[view]) || page;
  }
  if (cooking) page = 'Kochen';
  return `${page} – ${APP}`;
}
