import { pageQuery, type MealPlanEntry, type PageParams } from '@housekeeping/core';
import type { Href } from 'expo-router';

import { WEB_ORIGINS } from '@/lib/app-variant';

// Spec 0136, Entscheidung 3: a jump between Zuhause and Sport goes to the other build's address
// (`openLink`), never to a fixed path in this one, which the build would send to its own start.

function withQuery(path: string, values: PageParams<'kalender'>): string {
  const search = new URLSearchParams();
  for (const [name, value] of Object.entries(pageQuery('kalender', values))) {
    if (typeof value === 'string') search.set(name, value);
  }
  const query = search.toString();
  return query === '' ? path : `${path}?${query}`;
}

/** The calendar address of an entry or Termin: its window, on its day. */
export function entryParams(entry: Pick<MealPlanEntry, 'id' | 'date' | 'series'>) {
  return {
    ...(entry.date ? { tag: entry.date } : {}),
    ...(entry.series
      ? { serie: entry.series.seriesId, termin: entry.series.on }
      : { eintrag: entry.id }),
  } satisfies PageParams<'kalender'>;
}

/** Sport's calendar (REQ-006): `starten` opens „Training starten“ for the entry at once. */
export function sportCalendarUrl(values: PageParams<'kalender'>): string {
  return `${WEB_ORIGINS.sport}${withQuery('/sport/kalender', values)}`;
}

/**
 * Spec 0158, REQ-002: a page only Zuhause has (a recipe, a restaurant, a chore's history), opened
 * from Sport's calendar: the same path and parameters at Zuhause's address.
 */
export function homePageUrl(path: string, params: Record<string, string | undefined> = {}): string {
  const search = new URLSearchParams();
  for (const [name, value] of Object.entries(params)) {
    if (value !== undefined) search.set(name, value);
  }
  const query = search.toString();
  return `${WEB_ORIGINS.home}${path}${query === '' ? '' : `?${query}`}`;
}

/** A page of Sport from Zuhause, e.g. a training. */
export function sportUrl(path: string): string {
  return `${WEB_ORIGINS.sport}${path}`;
}

/** Zuhause's page of an activity (REQ-009). */
export function homeActivityUrl(activityId: string): string {
  return `${WEB_ORIGINS.home}/aktivitaet/${activityId}`;
}

/** The page of one training (spec 0148, REQ-004): today's, planned and past ones alike. */
export function workoutHref(id: string): Href {
  return `/sport/trainings/${id}` as Href;
}

/** Spec 0148, REQ-008: „Im Studio“, the same page dark on the whole screen. */
export function studioHref(id: string): Href {
  return `/sport/studio?id=${id}` as Href;
}
