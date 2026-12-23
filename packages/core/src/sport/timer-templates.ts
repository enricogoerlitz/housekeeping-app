import { z } from 'zod';

import type { Id } from '../types';
import { CIRCUIT_NAME_MAX, CircuitConfigSchema, type CircuitConfig } from './interval-timer';

// Templates of the Zirkel-Timer (spec 0131, REQ-005; spec 0234, REQ-004, REQ-005): the named ones
// belong to the household and are on every device; this device keeps, beside its settings, the
// examples, circuits started without a name and what did not reach the household yet. Stored values
// are untrusted and checked one by one (AC-008).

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

// --- The household's templates (spec 0234) -------------------------------------------------------

/** A Timer-Vorlage of the household. */
export interface CircuitTemplate {
  id: Id;
  name: string;
  config: CircuitConfig;
  /** null once the person left the household. */
  createdBy: Id | null;
}

/** As the database takes it: no control characters, no blanks around it. */
export const circuitTemplateName = (name: string) => name.replace(/\p{Cc}/gu, '').trim();

/** AC-017: a name exists once per household, without regard to case and blanks around it. */
export function circuitTemplateNamed(
  templates: readonly CircuitTemplate[],
  name: string,
): CircuitTemplate | undefined {
  const key = nameKey(circuitTemplateName(name));
  return key === '' ? undefined : templates.find((template) => nameKey(template.name) === key);
}

export const sameCircuit = sameConfig;

const isExample = (template: TimerTemplate) =>
  STARTER_TEMPLATES.some(
    (example) =>
      example.id === template.id &&
      nameKey(example.name) === nameKey(template.name) &&
      sameConfig(example.config, template.config),
  );

export interface TakeoverPlan {
  create: { deviceId: string; name: string; config: CircuitConfig }[];
  /** On the device, but the household has them already; `id` is the household's. */
  known: { deviceId: string; id?: Id }[];
}

/**
 * REQ-005: what of this device's templates the household does not have yet. The same name with
 * other settings keeps both („Rücken 2“); trying again finds what arrived meanwhile.
 */
export function templatesToTake(
  device: readonly TimerTemplate[],
  household: readonly CircuitTemplate[],
): TakeoverPlan {
  const plan: TakeoverPlan = { create: [], known: [] };
  const taken: { id?: Id; name: string; config: CircuitConfig }[] = [...household];
  for (const template of device) {
    if (isExample(template)) continue;
    const base = circuitTemplateName(template.name) || templateSummary(template.config);
    for (let count = 1; ; count += 1) {
      const suffix = count === 1 ? '' : ` ${count}`;
      const name = `${base.slice(0, CIRCUIT_NAME_MAX - suffix.length)}${suffix}`;
      const other = taken.find((candidate) => nameKey(candidate.name) === nameKey(name));
      if (other && !sameConfig(other.config, template.config)) continue;
      if (other) plan.known.push({ deviceId: template.id, ...(other.id ? { id: other.id } : {}) });
      else {
        plan.create.push({ deviceId: template.id, name, config: template.config });
        taken.push({ name, config: template.config });
      }
      break;
    }
  }
  return plan;
}

export interface CircuitChoice {
  id: string;
  name: string;
  config: CircuitConfig;
  source: 'household' | 'device' | 'example';
}

/** REQ-004: every template to choose from, the one started last here first, then the household's. */
export function circuitChoices(
  household: readonly CircuitTemplate[],
  device: readonly TimerTemplate[],
  /** When this device started a template of the household, by its id. */
  uses: Readonly<Record<string, number>>,
): CircuitChoice[] {
  // The examples carry 1 and 2: one of the household nobody started here stands before them.
  const unused = STARTER_TEMPLATES.length + 1;
  return [
    ...household.map(({ id, name, config }) => ({
      id,
      name,
      config,
      source: 'household' as const,
      usedAt: uses[id] ?? unused,
    })),
    ...device
      .filter((template) => !circuitTemplateNamed(household, template.name))
      .map(({ id, name, config, usedAt }) => ({
        id,
        name,
        config,
        source: isExample({ id, name, config, usedAt })
          ? ('example' as const)
          : ('device' as const),
        usedAt,
      })),
  ]
    .sort((a, b) => b.usedAt - a.usedAt)
    .map(({ usedAt: _usedAt, ...choice }) => choice);
}

const CIRCUIT_USES_MAX = 100;

/** The stored last starts, untrusted; the newest are kept. */
export function parseCircuitUses(raw: unknown): Record<string, number> {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return {};
  return Object.fromEntries(
    Object.entries(raw)
      .filter((entry): entry is [string, number] => Number.isFinite(entry[1]))
      .sort((a, b) => b[1] - a[1])
      .slice(0, CIRCUIT_USES_MAX),
  );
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
  return `${both ? `${config.rounds} Runden · ` : ''}${count} × ${intervalTimes(config)}`;
}

/** „45/15“, „45“ without a rest. */
export function intervalTimes(config: CircuitConfig): string {
  return config.restS > 0 ? `${short(config.workS)}/${short(config.restS)}` : short(config.workS);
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
