import { usePlanEntries, useToday } from '@housekeeping/api';
import {
  originLine,
  withOriginDates,
  type Id,
  type ISODate,
  type ShoppingItem,
} from '@housekeeping/core';
import { RowLine } from '@housekeeping/ui';
import { useCallback, useMemo } from 'react';

/**
 * The item with its origins dated where the dish is not this week, "Chili (Di 29.12.)" (spec 0202,
 * REQ-003). The stored label keeps the weekday only.
 */
export function useDatedOrigins(): (item: ShoppingItem) => ShoppingItem {
  const dateOf = usePlanDates();
  const today = useToday();
  return useCallback((item: ShoppingItem) => withOriginDates(item, dateOf, today), [dateOf, today]);
}

/** The date of a plan entry by its id; undefined for one gone (spec 0207, REQ-016). */
export function usePlanDates(): (entryId: Id) => ISODate | null | undefined {
  const entries = usePlanEntries();
  const dates = useMemo(() => new Map(entries.map((entry) => [entry.id, entry.date])), [entries]);
  return useCallback((entryId: Id) => dates.get(entryId), [dates]);
}

/**
 * The muted line under an item that says which dishes it is for, "Lasagne (Mo) · Pancakes (Di)",
 * cut after one line; nothing for an item only "von Hand". One look in "Einkaufen" (spec 0107,
 * REQ-001) and on "Liste" (spec 0147, REQ-001). It never pushes amount and buttons to a second
 * line (spec 0202, REQ-002).
 */
export function OriginLine(props: { item: ShoppingItem; testID: string }) {
  const dated = useDatedOrigins();
  const origins = originLine(dated(props.item));
  if (!origins) return null;
  return <RowLine testID={props.testID}>{origins}</RowLine>;
}
