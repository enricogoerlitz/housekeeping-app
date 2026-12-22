// Generated from packages/core/src/list-amount.ts by `pnpm gen:edge` — do not edit.
// The summed amount of a shopping list item (spec 0006; spec 0193, REQ-003): pieces added up
// ("2×"), quantities added per unit ("500 g", kg into g and l into ml, shown as kg and l from 1000
// up), joined with " · ". Copied into the edge functions by `pnpm gen:edge` (the agent reads the
// list the same way), so it imports nothing; the plural of a unit comes from the caller.

/** One contribution's amount. */
export interface ListAmountPart {
  count?: number;
  qty?: number;
  unit?: string;
}

/** "600 ml", "1,5 kg", "3"; the app passes its own with plurals ("2 Dosen"). */
export type FormatAmount = (qty: number, unit?: string) => string;

// Larger unit → the unit quantities are added in.
const BASE_UNITS: Record<string, { unit: string; factor: number }> = {
  kg: { unit: 'g', factor: 1000 },
  l: { unit: 'ml', factor: 1000 },
};
// Base unit → the larger unit it is shown in from 1000 up.
const LARGER_UNITS: Record<string, string> = { g: 'kg', ml: 'l' };

/** German number formatting: 1.5 → "1,5", 600 → "600", 0.333 → "0,33". */
export function listQty(qty: number): string {
  // The epsilon keeps values like 1.005, stored as 1.00499…, from rounding down.
  return String(Math.round((qty + Number.EPSILON) * 100) / 100).replace('.', ',');
}

const plainAmount: FormatAmount = (qty, unit) =>
  unit === undefined || unit === '' ? listQty(qty) : `${listQty(qty)} ${unit}`;

/** "2× · 500 g"; "" when no contribution brings an amount. */
export function listAmount(
  parts: readonly ListAmountPart[],
  format: FormatAmount = plainAmount,
): string {
  let count: number | undefined;
  const qtyByUnit = new Map<string, number>();
  for (const part of parts) {
    if (part.count !== undefined) count = (count ?? 0) + part.count;
    if (part.qty === undefined) continue;
    if (part.unit === undefined || part.unit === '') {
      // A quantity without a unit is a number of pieces.
      count = (count ?? 0) + part.qty;
      continue;
    }
    const base = BASE_UNITS[part.unit] ?? { unit: part.unit, factor: 1 };
    qtyByUnit.set(base.unit, (qtyByUnit.get(base.unit) ?? 0) + part.qty * base.factor);
  }
  const shown = count === undefined ? [] : [`${listQty(count)}×`];
  for (const [unit, qty] of qtyByUnit) {
    const larger = LARGER_UNITS[unit];
    shown.push(
      larger !== undefined && qty >= 1000 ? format(qty / 1000, larger) : format(qty, unit),
    );
  }
  return shown.join(' · ');
}
