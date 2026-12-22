// Units and input of Sport (spec 0132, REQ-005, Entscheidung 14): kg only, a decimal comma or
// point with at most two decimals, time as m:ss or h:mm:ss (a bare number is seconds), whole
// repetitions and metres. Before the Mitschrift recognition comes, so both read the same way.

export const WEIGHT_MAX_KG = 1000;
export const COUNT_MAX = 999;
export const METERS_MAX = 100_000;
export const SET_DURATION_MAX_S = 86_400;

const WEIGHT = /^(\d+)(?:[.,](\d{1,2}))?$/;

/** „77,5“, „77.5“, „ 80 “ → kg; undefined for anything else (AC-021). */
export function parseWeight(text: string): number | undefined {
  const match = WEIGHT.exec(text.trim());
  if (!match) return undefined;
  const value = Number(`${match[1]}.${match[2] ?? '0'}`);
  return value <= WEIGHT_MAX_KG ? value : undefined;
}

/** Why a typed weight is not taken; undefined when it is (or empty). */
export function weightError(text: string): string | undefined {
  const value = text.trim();
  if (value === '' || parseWeight(value) !== undefined) return undefined;
  if (/^\d+[.,]\d{3,}$/.test(value)) return 'Höchstens zwei Nachkommastellen';
  if (/^\d+$/.test(value) || /^\d+[.,]\d+$/.test(value)) return 'Höchstens 1 000 kg';
  return 'Nur Zahlen, z. B. 77,5';
}

/** 77.5 → „77,5“, 80 → „80“ (AC-022); rounded to two places. */
export function formatKg(value: number): string {
  return String(Math.round(value * 100) / 100).replace('.', ',');
}

/** Whole repetitions or attempts, 0 to 999. */
export function parseCount(text: string): number | undefined {
  const value = text.trim();
  if (!/^\d{1,3}$/.test(value)) return undefined;
  return Number(value);
}

/** Whole metres up to 100 000; spaces as thousands separators are fine („2 000“). */
export function parseMeters(text: string): number | undefined {
  const value = text.replace(/[\s ]/g, '');
  if (!/^\d{1,6}$/.test(value)) return undefined;
  const meters = Number(value);
  return meters <= METERS_MAX ? meters : undefined;
}

/** „2 000 m“ with a narrow no-break space between thousands. */
export function formatMeters(meters: number): string {
  return `${String(Math.round(meters)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ')} m`;
}

/**
 * Spec 0170, AC-004 (SP-11): the number pad of a time field has a comma, not a colon, so „1,30“
 * and „1.30“ read as „1:30“; a comma before fewer than two digits („1,5“) stays as it is.
 */
export function clockText(text: string): string {
  const value = text.trim();
  return /^\d+(?:[.,]\d{2}){1,2}$/.test(value) ? value.replace(/[.,]/g, ':') : value;
}

/** „28:30“, „1:28:30“, „45“ (seconds) → seconds, at most 24 h (AC-023). */
export function parseDuration(text: string): number | undefined {
  const value = clockText(text);
  let seconds: number;
  let match: RegExpExecArray | null;
  if ((match = /^(\d+)$/.exec(value))) {
    seconds = Number(match[1]);
  } else if ((match = /^(\d+):([0-5]\d)$/.exec(value))) {
    seconds = Number(match[1]) * 60 + Number(match[2]);
  } else if ((match = /^(\d+):([0-5]\d):([0-5]\d)$/.exec(value))) {
    seconds = Number(match[1]) * 3600 + Number(match[2]) * 60 + Number(match[3]);
  } else {
    return undefined;
  }
  return seconds <= SET_DURATION_MAX_S ? seconds : undefined;
}

/** 45 → „0:45“, 1710 → „28:30“, 5310 → „1:28:30“ (AC-024). */
export function formatDuration(totalSeconds: number): string {
  const total = Math.max(0, Math.round(totalSeconds));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = String(total % 60).padStart(2, '0');
  return hours > 0
    ? `${hours}:${String(minutes).padStart(2, '0')}:${seconds}`
    : `${minutes}:${seconds}`;
}
