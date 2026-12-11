import type { Id } from '@housekeeping/core';
import type { Href } from 'expo-router';

import { originFor } from '@/lib/url-state';

/**
 * Spec 0152, REQ-005: an exercise's page, named back to where it was opened from; from the list
 * „Übungen“ itself back to it („‹ Übungen“).
 */
export function exerciseHref(id: Id, fromList = false): Href {
  const von = fromList ? undefined : originFor('katalog');
  return { pathname: '/sport/uebungen/[id]', params: { id, ...(von ? { von } : {}) } } as Href;
}

/**
 * Spec 0152, REQ-003: the page „Übungen“. Phones name where it was opened from (no tab of the bar
 * there); wider screens have it in the sidebar, which then marks „Übungen“ (AC-004).
 */
export function exercisesHref(fromPhone: boolean): Href {
  const von = fromPhone ? originFor('katalog') : undefined;
  return { pathname: '/sport/uebungen', params: von ? { von } : {} } as Href;
}
