import { dateRangeLabel, monthName, monthShortName, monthTitle } from './calendar';
import { weekdayShort } from './dates';
import { tripDays } from './packing';
import { splitUpcomingPast, type TripStripe } from './trips';
import type { ISODate } from './types';

// "Reisen" by month (spec 0030, REQ-003, Entscheidung 4): "Kommend" and "Vergangen", in each the
// trips under the month they start in. The filter "Zeitraum" is a choice of years ("2026") and
// months ("2026-12") of the start (spec 0100, REQ-001), in the address as `zeitraum=2025,2026-03`.

const PERIOD = /^\d{4}(-(0[1-9]|1[0-2]))?$/;

const isYear = (period: string) => period.length === 4;

/** Valid, without repeats or months of a chosen year, in a fixed order: one choice, one address. */
function normalized(periods: readonly string[]): string[] {
  const valid = new Set(periods.filter((period) => PERIOD.test(period)));
  return [...valid].filter((period) => isYear(period) || !valid.has(period.slice(0, 4))).sort();
}

/**
 * The choice of `zeitraum` ("2026", "2025,2026-03"); invalid parts are dropped (AC-005), so
 * nothing valid is no filter. The old address with one month stays valid (Entscheidung 3).
 */
export function parseTripPeriods(value: string | undefined): string[] {
  return value === undefined ? [] : normalized(value.split(','));
}

/** The choice as `zeitraum`; nothing chosen leaves it out of the address. */
export function tripPeriodsParam(periods: readonly string[]): string | undefined {
  const list = normalized(periods);
  return list.length > 0 ? list.join(',') : undefined;
}

/** The trip starts in one of the chosen years or months (AC-009: the month of its start counts). */
function inPeriods(stripe: TripStripe, periods: readonly string[]): boolean {
  return periods.length === 0 || periods.some((period) => stripe.from.startsWith(period));
}

export interface TripMonth {
  /** "2026-12". */
  key: string;
  /** "Dezember 2026". */
  title: string;
  stripes: TripStripe[];
}

export interface TripListSection {
  key: 'current' | 'upcoming' | 'past';
  title: 'Aktuell' | 'Kommend' | 'Vergangen';
  months: TripMonth[];
}

/** Consecutive trips of one start month form one group, in the order given. */
function byMonth(stripes: readonly TripStripe[]): TripMonth[] {
  const months: TripMonth[] = [];
  for (const stripe of stripes) {
    const key = stripe.from.slice(0, 7);
    const last = months.at(-1);
    if (last?.key === key) last.stripes.push(stripe);
    else months.push({ key, title: monthTitle(`${key}-01`), stripes: [stripe] });
  }
  return months;
}

/**
 * The sections of "Reisen" (AC-007 to AC-010): "Aktuell" (running today), "Kommend" (future,
 * earliest first) before "Vergangen" (newest first), each by start month; empty sections are left out, so no
 * trip in the period gives no section.
 */
export function tripListSections(
  stripes: readonly TripStripe[],
  today: ISODate,
  periods: readonly string[],
): TripListSection[] {
  const { upcoming, past } = splitUpcomingPast(
    stripes.filter((stripe) => inPeriods(stripe, periods)),
    today,
  );
  // Past trips newest first by their start, so the months run backwards without repeating.
  const pastByStart = [...past].sort(
    (a, b) => b.from.localeCompare(a.from) || b.to.localeCompare(a.to),
  );
  // What runs today, a trip of one day today too, is "Aktuell" (review 03.12., finding 45).
  const running = upcoming.filter((stripe) => stripe.from <= today);
  const sections: TripListSection[] = [
    { key: 'current', title: 'Aktuell', months: byMonth(running) },
    {
      key: 'upcoming',
      title: 'Kommend',
      months: byMonth(upcoming.filter((stripe) => stripe.from > today)),
    },
    { key: 'past', title: 'Vergangen', months: byMonth(pastByStart) },
  ];
  return sections.filter((section) => section.months.length > 0);
}

export interface TripPeriodYear {
  /** "2026". */
  value: string;
  label: string;
  /** Only the months with trips, newest first. */
  months: { value: string; label: string }[];
}

/** The years with trips, newest first, each with its months with trips (AC-001). */
export function tripPeriodTree(stripes: readonly TripStripe[]): TripPeriodYear[] {
  const months = [...new Set(stripes.map((stripe) => stripe.from.slice(0, 7)))].sort().reverse();
  const years: TripPeriodYear[] = [];
  for (const month of months) {
    const year = month.slice(0, 4);
    const last = years.at(-1);
    const entry = { value: month, label: monthName(Number(month.slice(5, 7)) - 1) };
    if (last?.value === year) last.months.push(entry);
    else years.push({ value: year, label: year, months: [entry] });
  }
  return years;
}

/** Ticked: chosen itself, or a month of a chosen year (a year includes its months). */
export function tripPeriodChecked(periods: readonly string[], value: string): boolean {
  return periods.includes(value) || (!isYear(value) && periods.includes(value.slice(0, 4)));
}

/**
 * A tap on a year or month. A month of a chosen year becomes the only choice in that year
 * (Entscheidung 2); a chosen year takes in its chosen months.
 */
export function toggleTripPeriod(periods: readonly string[], value: string): string[] {
  if (periods.includes(value)) return normalized(periods.filter((period) => period !== value));
  const year = value.slice(0, 4);
  if (!isYear(value) && periods.includes(year)) {
    return normalized([...periods.filter((period) => period !== year), value]);
  }
  return normalized([...periods, value]);
}

/**
 * How much of a year is chosen (Vorschau-Feedback 07.12.): "all" when the year or every month of it
 * with trips is chosen (filled, ticked), "some" when only some months are (filled, no tick).
 */
export function tripYearState(
  periods: readonly string[],
  year: TripPeriodYear,
): 'all' | 'some' | 'none' {
  if (periods.includes(year.value)) return 'all';
  const chosen = year.months.filter((month) => periods.includes(month.value)).length;
  if (chosen === 0) return 'none';
  return chosen === year.months.length ? 'all' : 'some';
}

/** A tap on a year: "all" chooses none of it, otherwise the whole year (its months fold in). */
export function toggleTripYear(periods: readonly string[], year: TripPeriodYear): string[] {
  const others = periods.filter((period) => period.slice(0, 4) !== year.value);
  return tripYearState(periods, year) === 'all'
    ? normalized(others)
    : normalized([...others, year.value]);
}

const periodLabel = (period: string) => (isYear(period) ? period : monthTitle(`${period}-01`));

/** The button: "Alle Zeiträume", "2026", "März 2026", "2025, 2026", "Dez 2026 · ganz 2027", "3 Zeiträume". */
export function tripPeriodLabel(periods: readonly string[]): string {
  const list = normalized(periods);
  if (list.length === 0) return 'Alle Zeiträume';
  if (list.length > 2) return `${list.length} Zeiträume`;
  // Mixed years and months (V-38): short month + year, whole years as "ganz 2027".
  if (list.some(isYear) && list.some((period) => !isYear(period))) {
    return list
      .map((period) =>
        isYear(period)
          ? `ganz ${period}`
          : `${monthShortName(Number(period.slice(5, 7)) - 1)} ${period.slice(0, 4)}`,
      )
      .join(' · ');
  }
  return list.map(periodLabel).join(', ');
}

/** The date tile of a row: weekday and day of the start ("SA", "12", AC-011). */
export function tripDateTile(from: ISODate): { weekday: string; day: string } {
  return { weekday: weekdayShort(from).toUpperCase(), day: String(Number(from.slice(8, 10))) };
}

/** "12.–19. Dez · 8 Tage · Ganzer Haushalt" (AC-011); `who` as the stripe's people. */
export function tripRowDetail(stripe: Pick<TripStripe, 'from' | 'to'>, who: string): string {
  const days = tripDays(stripe.from, stripe.to);
  return `${dateRangeLabel(stripe.from, stripe.to)} · ${days} ${days === 1 ? 'Tag' : 'Tage'} · ${who}`;
}
