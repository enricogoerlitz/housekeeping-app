import {
  dayMonthLabel,
  parseISODate,
  planEntryTitle,
  weekdayShort,
  type Id,
  type ISODate,
  type MealPlanEntry,
  type Member,
  type Recipe,
  type TimeOfDay,
} from '@housekeeping/core';

/** "Mo 17". */
export function dayLabel(date: ISODate): string {
  return `${weekdayShort(date)} ${parseISODate(date).getDate()}`;
}

/** Title of the add window: "Sa 2. Jan · Abend", "Fr 1. Jan" (no Tageszeit chosen), "Vormerken". */
export function addSheetTitle(
  date: ISODate | null,
  slotName: string | undefined,
  slotChosen: boolean,
): string {
  if (date === null) return 'Vormerken';
  const day = dayMonthLabel(date);
  return slotChosen && slotName ? `${day} · ${slotName}` : day;
}

/**
 * Title of an agent's draft in the add window (spec 0193, REQ-009): the day it lands on, "Vorschlag
 * prüfen · Do 24. Dez", "· ohne Tag" when it is parked.
 */
export function draftSheetTitle(date: ISODate | null): string {
  return `Vorschlag prüfen · ${date === null ? 'ohne Tag' : dayMonthLabel(date)}`;
}

/**
 * The examples in "Zusatz" (in brackets behind the name) and "Notiz" (beside it), fitting the kind
 * of entry (review 0003; review 03.12., finding 15).
 */
export const ENTRY_EXAMPLES: Record<MealPlanEntry['kind'], { zusatz: string; notiz: string }> = {
  recipe: { zusatz: 'z. B. mit Salat', notiz: 'z. B. doppelte Menge' },
  leftovers: { zusatz: 'z. B. mit Salat', notiz: 'z. B. vorher auftauen' },
  text: { zusatz: 'z. B. mit Salat', notiz: 'z. B. Brot mitbringen' },
  restaurant: { zusatz: 'z. B. Tisch draußen', notiz: 'z. B. Tisch reserviert' },
  activity: { zusatz: 'z. B. Hohenschönhausen', notiz: 'z. B. Schuhe leihen' },
};

/**
 * What the plan shows as the entry's name, with its Zusatz wherever the name stands (spec 0021,
 * REQ-008): "Lasagne (doppelte Menge)", "Eislaufen (Hohenschönhausen)", "Reste von Donnerstag".
 * The rule lives in core (`planEntryTitle`), which the scheduler mirrors in SQL.
 */
export function entryTitle(
  entry: MealPlanEntry,
  recipesById: Record<Id, Recipe>,
  entries: MealPlanEntry[],
  restaurantsById: Record<Id, { name: string }> = {},
  activitiesById: Record<Id, { name: string }> = {},
): string {
  return planEntryTitle(entry, recipesById, entries, restaurantsById, activitiesById);
}

/** "Passt nicht für Nadja", "Passt nicht für Enrico und Nadja". */
export function misfitText(members: Member[]): string {
  return `Passt nicht für ${members.map((member) => member.name).join(' und ')}`;
}

/** "Uhrzeit" of a restaurant or activity entry (spec 0021, REQ-013); other kinds never have one. */
export function entryTime(entry: MealPlanEntry): TimeOfDay | undefined {
  return entry.kind === 'restaurant' || entry.kind === 'activity' ? entry.startsAt : undefined;
}

/** "bis" of a restaurant or activity entry (spec 0096, REQ-001), only to be shown. */
export function entryEndTime(entry: MealPlanEntry): TimeOfDay | undefined {
  return entry.kind === 'restaurant' || entry.kind === 'activity' ? entry.endsAt : undefined;
}
