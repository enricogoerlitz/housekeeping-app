import {
  useActivitySeries,
  useActivitySeriesExceptions,
  usePlanEntries,
  useSeriesNotes,
  useToday,
} from '@housekeeping/api';
import {
  historyStart,
  seriesPlanEntries,
  type ISODate,
  type MealPlanEntry,
} from '@housekeeping/core';
import { useMemo } from 'react';

/**
 * The plan with the Termine of every series from…to (spec 0041, REQ-003): for the "Übersicht",
 * which shows the same activities as the calendar; each Termin with its own Notiz (spec 0162).
 */
export function usePlanEntriesWithSeries(from: ISODate, to: ISODate): MealPlanEntry[] {
  const entries = usePlanEntries();
  const series = useActivitySeries();
  const exceptions = useActivitySeriesExceptions();
  const notes = useSeriesNotes();
  return useMemo(() => {
    const termine = seriesPlanEntries(series, exceptions, from, to, notes);
    return termine.length === 0 ? entries : [...entries, ...termine];
  }, [entries, series, exceptions, from, to, notes]);
}

/**
 * The plan with every Termin of a series from its first one until `until` (today): what "Gekocht",
 * "Besuche", "Zuletzt …", the suggestions and "Reste" count. A Termin counts like any entry
 * (spec 0237, REQ-004).
 */
export function usePlanHistory(until?: ISODate): MealPlanEntry[] {
  const today = useToday();
  const series = useActivitySeries();
  const to = until !== undefined && until > today ? until : today;
  const exceptions = useActivitySeriesExceptions();
  const from = historyStart(series, exceptions, today);
  return usePlanEntriesWithSeries(from, to);
}
