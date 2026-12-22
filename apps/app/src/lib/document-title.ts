import {
  useActivities,
  usePackingBags,
  useRecipes,
  useRestaurants,
  useStores,
} from '@housekeeping/api';
import { usePathname } from 'expo-router';
import { useEffect } from 'react';
import { Platform } from 'react-native';

import { documentTitle, namedPage } from './document-title-path';
import { useShownView } from './url-state';

/**
 * Web: sets the tab's title to the page (WCAG 2.4.2, Spec 0194, REQ-013, Y11-11) whenever the
 * path or the view (`?ansicht=…`) changes; a page of one thing carries its name from the local
 * cache (spec 0205, REQ-012, D12-07).
 */
export function useDocumentTitle(): void {
  const pathname = usePathname();
  const view = useShownView();
  const name = useNamedPageName(pathname);
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof document === 'undefined') return;
    document.title = documentTitle(pathname, view ? `?ansicht=${view}` : '', name);
  }, [pathname, view, name]);
}

function useNamedPageName(pathname: string): string | undefined {
  const recipes = useRecipes();
  const restaurants = useRestaurants();
  const activities = useActivities();
  const stores = useStores();
  const bags = usePackingBags();
  const page = namedPage(pathname);
  if (!page) return undefined;
  if (page.kind === 'recipe') return recipes.find((row) => row.id === page.id)?.title;
  const list =
    page.kind === 'restaurant'
      ? restaurants
      : page.kind === 'activity'
        ? activities
        : page.kind === 'store'
          ? stores
          : bags;
  return list.find((row) => row.id === page.id)?.name;
}
