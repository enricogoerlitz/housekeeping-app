const DAY = 86_400_000;

const toUTC = (date: string) => Date.parse(`${date}T00:00:00Z`);
const toISO = (time: number) => new Date(time).toISOString().slice(0, 10);

/**
 * The day a key moves the focus to in the year's grid (Spec 0194, REQ-005, Y11-13): left and right
 * one day, up and down one week, Home and End the year's first and last day. Never out of the
 * year; `undefined` for other keys and at the edge.
 */
export function yearGridTarget(key: string, date: string, year: number): string | undefined {
  const first = `${String(year).padStart(4, '0')}-01-01`;
  const last = `${String(year).padStart(4, '0')}-12-31`;
  let target: string;
  if (key === 'Home') target = first;
  else if (key === 'End') target = last;
  else {
    const step =
      key === 'ArrowLeft'
        ? -1
        : key === 'ArrowRight'
          ? 1
          : key === 'ArrowUp'
            ? -7
            : key === 'ArrowDown'
              ? 7
              : 0;
    if (step === 0) return undefined;
    target = toISO(toUTC(date) + step * DAY);
  }
  if (target < first || target > last || target === date) return undefined;
  return target;
}
