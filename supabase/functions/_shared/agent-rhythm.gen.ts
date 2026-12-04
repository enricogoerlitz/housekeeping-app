// Generated from packages/core/src/agent-rhythm.ts by `pnpm gen:edge` — do not edit.
// Spec 0069, REQ-006/REQ-021: the rhythm of a Dauerposten or a chore in words the agent reads and
// writes back unchanged ("alle 2 Wochen Sa"), instead of our JSON. Copied into the edge functions by
// `pnpm gen:edge`, so it imports nothing.

const DAYS = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'];

/** What the model reads about the notation; the field's description in the tool. */
export const RHYTHM_HINT =
  '„wöchentlich Mo, Do“, „alle 2 Wochen Sa“, „monatlich am 15.“, „alle 3 Monate“, „alle 10 Tage“, „einmalig am JJJJ-MM-TT“ oder „bei Bedarf“';

/** The stored rule (Recurrence or RecurringRule of core types.ts). */
export type Rhythm =
  | { type: 'once'; date?: string }
  | { type: 'weekly'; every: number; weekdays: number[] }
  | { type: 'monthly'; day: number }
  | { type: 'everyMonths'; every: number }
  | { type: 'flexible'; everyDays: number }
  | { type: 'asNeeded' };

const whole = (value: unknown, fallback: number) =>
  typeof value === 'number' && Number.isInteger(value) ? value : fallback;

export function rhythmText(value: unknown): string | null {
  const rule = (typeof value === 'object' && value !== null ? value : {}) as Record<
    string,
    unknown
  >;
  switch (rule.type) {
    case 'weekly': {
      const days = (Array.isArray(rule.weekdays) ? rule.weekdays : [])
        .flatMap((day) => DAYS[Number(day) - 1] ?? [])
        .join(', ');
      const every = whole(rule.every, 1);
      return `${every === 1 ? 'wöchentlich' : `alle ${every} Wochen`} ${days}`.trim();
    }
    case 'monthly':
      return `monatlich am ${whole(rule.day, 1)}.`;
    case 'everyMonths':
      return `alle ${whole(rule.every, 1)} Monate`;
    case 'flexible':
      return `alle ${whole(rule.everyDays, 1)} Tage`;
    case 'once':
      return typeof rule.date === 'string' ? `einmalig am ${rule.date}` : 'einmalig';
    case 'asNeeded':
      return 'bei Bedarf';
    default:
      return null;
  }
}

const within = (text: string | undefined, max: number): number | undefined => {
  const value = Number(text);
  return Number.isInteger(value) && value >= 1 && value <= max ? value : undefined;
};

/** The rule of a rhythm in words; undefined when it is none of them. */
export function parseRhythm(text: string): Rhythm | undefined {
  const value = text.trim().replace(/\s+/g, ' ');
  if (/^bei bedarf$/i.test(value)) return { type: 'asNeeded' };
  const once = /^einmalig(?: am (\d{4}-\d{2}-\d{2}))?$/i.exec(value);
  if (once) return { type: 'once', ...(once[1] ? { date: once[1] } : {}) };
  const monthly = /^monatlich am (\d{1,2})\.?$/i.exec(value);
  if (monthly) {
    const day = within(monthly[1], 31);
    return day === undefined ? undefined : { type: 'monthly', day };
  }
  const months = /^alle (\d{1,2}) monate$/i.exec(value);
  if (months) {
    const every = within(months[1], 24);
    return every === undefined ? undefined : { type: 'everyMonths', every };
  }
  const days = /^alle (\d{1,3}) tage$/i.exec(value);
  if (days) {
    const everyDays = within(days[1], 365);
    return everyDays === undefined ? undefined : { type: 'flexible', everyDays };
  }
  const weekly = /^(?:wöchentlich|alle (\d{1,2}) wochen) (.+)$/i.exec(value);
  if (!weekly) return undefined;
  const every = weekly[1] === undefined ? 1 : within(weekly[1], 52);
  const weekdays = weekly[2]!
    .split(/,| und /)
    .map((day) => DAYS.findIndex((name) => day.trim().toLowerCase().startsWith(name.toLowerCase())))
    .map((index) => index + 1);
  if (every === undefined || weekdays.includes(0)) return undefined;
  return { type: 'weekly', every, weekdays: [...new Set(weekdays)].sort((a, b) => a - b) };
}
