import type { Id } from '@housekeeping/core';
import { useRouter, type Href } from 'expo-router';

import { useListView } from '@/features/shell/list-view';
import { IS_SPORT } from '@/lib/app-variant';
import { rememberBrowseOrder } from '@/lib/browse-order';
import { originFor } from '@/lib/url-state';

/**
 * Opens an activity the way the width and the chosen view ask for (spec 0024, REQ-008, REQ-009;
 * spec 0038): on phones and with "Kacheln" its own page /aktivitaet/<id>, from 700 px with
 * "Liste" "Aktivitäten" with the activity chosen next to the list;
 * from another section with `von`, so "Zurück" names it and leads there (spec 0019, REQ-006).
 */
export function useOpenActivity(): (activityId: Id) => void {
  const router = useRouter();
  const { quick } = useListView('activities');
  return (activityId: Id) => {
    // Spec 0158, REQ-002: in Sport its own page with „Trainings hier“ (spec 0136, REQ-009).
    if (IS_SPORT) {
      router.push(`/sport/kalender/aktivitaet/${activityId}` as Href);
      return;
    }
    const von = originFor('essen');
    const origin = von ? { von } : {};
    // Not opened from the activity list: its page has nothing to swipe to (spec 0034, AC-019).
    rememberBrowseOrder('activities', undefined);
    if (quick) {
      router.navigate({
        pathname: '/erleben',
        params: { ansicht: 'aktivitaeten', aktivitaet: activityId, ...origin },
      });
      return;
    }
    router.push(
      { pathname: '/aktivitaet/[id]', params: { id: activityId, ...origin } },
      { withAnchor: true },
    );
  };
}
