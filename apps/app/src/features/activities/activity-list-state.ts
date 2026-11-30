import {
  activityListFromParams,
  activityListToParams,
  type ActivityListFilter,
  type ActivitySort,
  type Id,
} from '@housekeeping/core';

import { createListSession } from '@/lib/list-session';
import { useSettings } from '@/lib/settings';
import { usePageParams } from '@/lib/url-state';

// Search, filter and sort of "Erleben → Aktivitäten" stand in the address next to
// `ansicht=aktivitaeten`; only the random order is drawn anew per page load. Mirrors
// restaurant-list-state.ts (spec 0070, REQ-009), also the sort kept on the device (spec 0036).

const session = createListSession();

export interface ActivityListState {
  query: string;
  filter: ActivityListFilter;
  sort: ActivitySort;
  /** Counts the changes of filter, sort and order; each change starts the list at the top. */
  round: number;
}

export interface ActivityListActions {
  setQuery: (query: string) => void;
  /** With `query` the search text changes in the same step (a picked filter word, spec 0070). */
  setFilter: (filter: ActivityListFilter, query?: string) => void;
  /** "Zufall" draws a new order over the given ids each time it is chosen. */
  setSort: (sort: ActivitySort, ids: readonly Id[]) => void;
  /** "⟳ Neu mischen". */
  reshuffle: (ids: readonly Id[]) => void;
  /** The random order over the given ids; drawn once after a reload with "Zufall". */
  shuffleFor: (ids: readonly Id[]) => readonly Id[];
}

/** The list state of "Erleben → Aktivitäten" and its changes; each change replaces the address. */
export function useActivityListState(): ActivityListState & ActivityListActions {
  const { params, replace } = usePageParams('rezepte');
  const settings = useSettings();
  const state = activityListFromParams(params, settings.listSorts.activities);
  const current = session.useCurrent();
  const write = (next: Partial<typeof state>) =>
    replace(activityListToParams({ ...state, ...next }));
  return {
    ...state,
    round: current.round,
    setQuery: (query) => write({ query }),
    setFilter: (filter, query) => {
      session.restart();
      write(query === undefined ? { filter } : { filter, query });
    },
    setSort: (sort, ids) => {
      if (sort === 'random') session.reshuffle(ids);
      else session.restart();
      settings.update({ listSorts: { ...settings.listSorts, activities: sort } });
      write({ sort });
    },
    reshuffle: session.reshuffle,
    shuffleFor: (ids) => session.shuffleFor(current, ids),
  };
}
