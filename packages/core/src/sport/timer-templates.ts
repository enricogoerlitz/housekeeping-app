import { z } from 'zod';

import { CIRCUIT_NAME_MAX, CircuitConfigSchema, type CircuitConfig } from './interval-timer';

// Templates of the Zirkel-Timer (spec 0131, REQ-005): kept on this device beside its settings,
// the one started last first. Every start remembers its settings; stored values are untrusted and
// checked one by one (AC-008).

export const TIMER_TEMPLATES_MAX = 12;

export const TimerTemplateSchema = z.object({
  id: z.string().min(1).max(64),
  /** Empty: the template is shown by its summary („8 × 20/10“). */
  name: z.string().max(CIRCUIT_NAME_MAX),
  config: CircuitConfigSchema,
  usedAt: z.number(),
});
export type TimerTemplate = z.infer<typeof TimerTemplateSchema>;

/** The examples of the concept, until the device stores its own list (Entscheidung 4). */
const STARTER_TEMPLATES: TimerTemplate[] = [
  {
    id: 'tabata',
    name: 'Tabata',
    config: {
      rounds: 8,
      stations: 1,
      workS: 20,
      restS: 10,
      roundRestS: 0,
      countdownS: 10,
      stationNames: [],
    },
    usedAt: 2,
  },
  {
    id: 'bauch',
    name: 'Bauch',
    config: {
      rounds: 1,
      stations: 6,
      workS: 45,
      restS: 15,
      roundRestS: 0,
      countdownS: 10,
      stationNames: [],
    },
    usedAt: 1,
  },
];

const byUse = (list: TimerTemplate[]) =>
  [...list].sort((a, b) => b.usedAt - a.usedAt).slice(0, TIMER_TEMPLATES_MAX);

export function parseTimerTemplates(raw: unknown): TimerTemplate[] {
  if (raw === undefined) return STARTER_TEMPLATES;
  if (!Array.isArray(raw)) return [];
  return byUse(
    raw.flatMap((entry: unknown) => {
      const result = TimerTemplateSchema.safeParse(entry);
      return result.success ? [result.data] : [];
    }),
  );
}

const nameKey = (name: string) => name.trim().toLocaleLowerCase('de');

function sameConfig(a: CircuitConfig, b: CircuitConfig): boolean {
  const names = (config: CircuitConfig) =>
    config.stationNames
      .slice(0, config.stations)
      .map((name) => name.trim())
      .join('\n')
      .replace(/\n+$/, '');
  return (
    a.rounds === b.rounds &&
    a.stations === b.stations &&
    a.workS === b.workS &&
    a.restS === b.restS &&
    a.roundRestS === b.roundRestS &&
    a.countdownS === b.countdownS &&
    names(a) === names(b)
  );
}

/** A start: the same name (or, without one, the same settings) is replaced and moves first. */
export function rememberTemplate(
  list: TimerTemplate[],
  started: { name: string; config: CircuitConfig },
  now: number,
  id: string,
): TimerTemplate[] {
  const name = started.name.trim();
  const match = list.find((template) =>
    name
      ? nameKey(template.name) === nameKey(name)
      : template.name === '' && sameConfig(template.config, started.config),
  );
  const entry: TimerTemplate = {
    id: match?.id ?? id,
    name: match?.name ?? name,
    config: started.config,
    usedAt: now,
  };
  return byUse([entry, ...list.filter((template) => template !== match)]);
}

export function removeTemplate(list: TimerTemplate[], id: string): TimerTemplate[] {
  return list.filter((template) => template.id !== id);
}

/** „45“, „1:30“: seconds in a summary. */
function short(secondsValue: number): string {
  if (secondsValue < 60) return String(secondsValue);
  return `${Math.floor(secondsValue / 60)}:${String(secondsValue % 60).padStart(2, '0')}`;
}

/** „8 × 20/10“, „3 Runden · 6 × 45/15“, „3 × 45“ without a rest. */
export function templateSummary(config: CircuitConfig): string {
  const both = config.rounds > 1 && config.stations > 1;
  const count = both ? config.stations : config.rounds * config.stations;
  const times =
    config.restS > 0 ? `${short(config.workS)}/${short(config.restS)}` : short(config.workS);
  return `${both ? `${config.rounds} Runden · ` : ''}${count} × ${times}`;
}

/** „0 s“, „45 s“, „1:15“ (REQ-002). */
export function formatTimerSeconds(secondsValue: number): string {
  return secondsValue < 60 ? `${secondsValue} s` : short(secondsValue);
}

/** The next value of a time field: 5 s steps below a minute, 15 s up to 5 min, 30 s above. */
export function stepSeconds(value: number, direction: 1 | -1, min: number, max: number): number {
  const reference = direction === 1 ? value : value - 1;
  const step = reference < 60 ? 5 : reference < 300 ? 15 : 30;
  return Math.min(max, Math.max(min, value + direction * step));
}
