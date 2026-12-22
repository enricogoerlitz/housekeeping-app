import { browseNeighbour, browsePosition, type Id } from '@housekeeping/core';
import type { TabSwipe } from '@housekeeping/ui';
import { createContext, useContext, type ReactNode } from 'react';

import { skipStackTransition } from '@/features/shell/stack-transition';
import { replaceCurrentPage } from '@/lib/url-state';

// Spec 0034, REQ-008: the order of the list a recipe, collection, restaurant or activity (spec 0070)
// was opened from,
// only in memory while the app runs. Opening from anywhere else (calendar, overview, AI search)
// forgets it, so there is nothing to swipe to (AC-019).

type BrowseList = 'recipes' | 'restaurants' | 'activities';

let remembered: { list: BrowseList; ids: readonly Id[] } | undefined;

/** The list opens one of its entries in this order; undefined forgets the last one. */
export function rememberBrowseOrder(list: BrowseList, ids: readonly Id[] | undefined): void {
  remembered = ids ? { list, ids: [...ids] } : undefined;
}

/** The remembered order of `list`, e.g. for "Weiter zum nächsten" (spec 0061, REQ-005). */
export function browseOrder(list: BrowseList): readonly Id[] | undefined {
  return remembered?.list === list ? remembered.ids : undefined;
}

/**
 * The swipe of an entry's page through the remembered list: a step opens the neighbour, past
 * the ends it springs back (AC-018); undefined when the entry came from no list. `preview` draws
 * the neighbour's page beside it while the finger moves (spec 0070, AC-040).
 */
export function browseSwipe(
  list: BrowseList,
  id: Id,
  open: (next: Id) => void,
  preview?: (next: Id) => ReactNode,
): TabSwipe | undefined {
  const order = remembered?.list === list ? remembered.ids : undefined;
  const position = browsePosition(order, id);
  if (!position) return undefined;
  return {
    ...position,
    key: id,
    replaces: true,
    preview: preview
      ? (step) => {
          const next = browseNeighbour(order, id, step);
          return next === undefined ? undefined : preview(next);
        }
      : undefined,
    onStep: (step) => {
      const next = browseNeighbour(order, id, step);
      if (!next) return;
      // The swipe moves the content itself; the stack does not slide the new page in as well.
      skipStackTransition();
      // The neighbour takes this page's place: its "Zurück" names this page's opener.
      replaceCurrentPage();
      open(next);
    },
  };
}

const BrowseSwipeContext = createContext<TabSwipe | undefined>(undefined);

/** Set by the page of an entry around its detail; its Screen takes it as `tabSwipe`. */
export const BrowseSwipeProvider = BrowseSwipeContext.Provider;

export function useBrowseSwipe(): TabSwipe | undefined {
  return useContext(BrowseSwipeContext);
}
