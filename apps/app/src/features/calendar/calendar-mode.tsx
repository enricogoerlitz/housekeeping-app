import type { Id, ISODate, MealPlanEntry, Workout } from '@housekeeping/core';
import { createContext, useContext, type ReactNode } from 'react';

/** The entry or Termin in the address. */
export type OpenedEntry = { entryId: Id } | { seriesId: Id; on: ISODate };

/**
 * The calendar in Sport (spec 0136, REQ-004, Entscheidung 1): the same page, reading only. It
 * shows the entries `shows` lets through, marks those with trainings, and leaves out everything
 * of Zuhause: adding, dragging, the household row, trips, shopping, the Wochenkarte, the selection.
 */
export interface SportCalendarMode {
  shows: (entry: MealPlanEntry) => boolean;
  /** The trainings at an entry, for the dumbbell (AC-014). */
  trainingsAt: (entry: MealPlanEntry) => readonly Workout[];
  /** „Nur Sport“ and „Alle · Nur ich“ under the views. */
  controls: ReactNode;
  /** Top right, in place of „Auf die Einkaufsliste“ and Zuhause's avatars. */
  actions: ReactNode;
  /** Sport's own window of an entry or Termin (REQ-005), in place of Zuhause's. */
  entrySheet: (opened: OpenedEntry, onClose: () => void, suspended: boolean) => ReactNode;
}

const CalendarModeContext = createContext<SportCalendarMode | undefined>(undefined);

export const SportCalendarProvider = CalendarModeContext.Provider;

/** The Sport mode, or undefined in Zuhause, where the calendar stays as before (AC-015). */
export function useSportCalendar(): SportCalendarMode | undefined {
  return useContext(CalendarModeContext);
}
