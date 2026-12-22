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

/**
 * The title of the browser tab per page: "<Seite> – Housekeeping" (WCAG 2.4.2, Spec 0194,
 * REQ-013, Y11-11). An unknown path is just "Housekeeping".
 */
export function documentTitle(pathname: string, search = ''): string {
  const parts = pathname.split('/').filter(Boolean);
  const first = parts[0] ?? '';
  let page = PAGES[first];
  if (page === undefined) return APP;
  if (first === 'erleben') {
    const view = new URLSearchParams(search).get('ansicht');
    page = (view && ERLEBEN_VIEWS[view]) || page;
  }
  if (first === 'rezept' && parts[2] === 'kochen') page = 'Kochen';
  return `${page} – ${APP}`;
}
