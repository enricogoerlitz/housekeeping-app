/**
 * "Kacheln" or "Liste" per area, chosen on this device (spec 0038, REQ-001): tiles show big
 * photos and open the entry's own page; the list shows smaller entries, which open beside it in
 * the quick view on wide screens. From a tile's window button the tiles do so too (spec 0076).
 */
export type ListView = 'tiles' | 'list';

/**
 * `agent`: the result cards of its chat (spec 0069, REQ-024); `equipment`: Sport's Geräte-Galerie
 * (spec 0145, REQ-001).
 */
export type ListViewArea = 'recipes' | 'restaurants' | 'activities' | 'agent' | 'equipment';

/** The stored choice per area; an area without one shows its default. */
export type ListViews = Partial<Record<ListViewArea, ListView>>;

/** As before the choice existed: recipes as tiles, restaurants and activities as a list. */
const DEFAULT_LIST_VIEWS: Record<ListViewArea, ListView> = {
  recipes: 'tiles',
  restaurants: 'list',
  activities: 'list',
  agent: 'tiles',
  // Spec 0152, REQ-008 (S-15): tiles without photos carry nothing; the list is the default.
  equipment: 'list',
};

const AREAS = Object.keys(DEFAULT_LIST_VIEWS) as ListViewArea[];

const isListView = (value: unknown): value is ListView => value === 'tiles' || value === 'list';

/** The stored views; anything that is not a view is dropped. */
export function parseListViews(value: unknown): ListViews {
  if (typeof value !== 'object' || value === null) return {};
  const record = value as Record<string, unknown>;
  const views: ListViews = {};
  for (const area of AREAS) {
    const view = record[area];
    if (isListView(view)) views[area] = view;
  }
  return views;
}

export function listViewOf(views: ListViews, area: ListViewArea): ListView {
  return views[area] ?? DEFAULT_LIST_VIEWS[area];
}

/**
 * Spec 0152, AC-022: Sport's Geräte as a list until a device has a photo; only then the stored
 * choice (and with it the switch) counts.
 */
export function equipmentListView(views: ListViews, anyPhoto: boolean): ListView {
  return anyPhoto ? listViewOf(views, 'equipment') : 'list';
}

/**
 * The list opens beside itself, the tiles only while something is open there (spec 0076, REQ-005),
 * and both only where there is room; phones open the page.
 */
export function opensQuickView(view: ListView, isWide: boolean, openBeside: boolean): boolean {
  return isWide && (view === 'list' || openBeside);
}
