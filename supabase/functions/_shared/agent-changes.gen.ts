// Generated from packages/core/src/agent-changes.ts by `pnpm gen:edge` — do not edit.
import { z } from 'zod';

import { parseRhythm, RHYTHM_HINT } from './agent-rhythm.gen.ts';

// Spec 0069, REQ-006: every field a person can change by hand can be a proposal. `propose_changes`
// names one kind of entry and per entry the fields with their new value as text; which fields there
// are and what they take stands in one table here, for the tool's description, the check of the
// model's values and the app (agent-change-apply.ts). The fields are called as in the list tools, so
// the agent writes back what it read. Nothing is written: each entry is a line of the collect card.
// Copied into the edge functions by `pnpm gen:edge`.

export const CHANGE_ENTITIES = [
  'recipe',
  'restaurant',
  'activity',
  'calendar',
  'article',
  'recurring',
  'chore',
  'trip',
  // Spec 0165: a recipe of the kind "collection" and the recipes it contains.
  'collection',
] as const;
export type ChangeEntity = (typeof CHANGE_ENTITIES)[number];

/** A recipe is drafted (`draft_recipe`), a Termin planned (`plan`): both have their own tool. */
export const CREATE_ENTITIES = [
  'restaurant',
  'activity',
  'article',
  'recurring',
  'chore',
  'trip',
] as const satisfies readonly ChangeEntity[];

/**
 * Spec 0165, decision 2: a collection has no window a draft could open, so a live call creates it
 * here; every other new entry is a draft of `propose_drafts` (spec 0127).
 */
export const LIVE_CREATE_ENTITIES = ['collection'] as const satisfies readonly ChangeEntity[];

export const CHANGE_LIMITS = {
  /** Entries of one card ("Spinat überall in Gramm": 60 recipes). */
  entries: 100,
  fields: 12,
  /** Spec 0165, decision 8: one field per recipe, so 50 recipes fit one line. */
  collectionFields: 60,
  value: 4000,
} as const;

/** The fields one entry of a kind may have. */
export const changeFieldLimit = (entity: ChangeEntity): number =>
  entity === 'collection' ? CHANGE_LIMITS.collectionFields : CHANGE_LIMITS.fields;

/** Spec 0165: a recipe of a collection by title or id; what may follow „=“. */
type RecipeThen = 'none' | 'place' | 'optionalPlace' | 'servings' | 'variant';

type Check =
  | { type: 'text'; max: number }
  | { type: 'number'; min: number; max: number }
  | { type: 'yesNo' }
  | { type: 'date' }
  | { type: 'time' }
  | { type: 'link' }
  | { type: 'stars' }
  | { type: 'rhythm' }
  | { type: 'list'; max: number }
  | { type: 'one'; values: readonly string[] }
  /** "Spinat = 450 g". */
  | { type: 'pair'; max: number }
  | { type: 'lead' }
  | { type: 'recipe'; then: RecipeThen };

interface Field {
  label: string;
  check: Check;
  /** What the model needs to know beyond the name. */
  hint?: string;
  /** Cannot be emptied. */
  required?: true;
}

const text = (label: string, max = 200, hint?: string): Field => ({
  label,
  check: { type: 'text', max },
  ...(hint ? { hint } : {}),
});
const need = (field: Field): Field => ({ ...field, required: true });
const yesNo = (label: string, hint?: string): Field =>
  need({ label, check: { type: 'yesNo' }, hint: hint ?? 'ja/nein' });
const number = (label: string, min: number, max: number): Field => ({
  label,
  check: { type: 'number', min, max },
});
const link = (label: string): Field => ({ label, check: { type: 'link' } });
const date = (label: string): Field => ({ label, check: { type: 'date' } });
const list = (label: string, hint?: string): Field => ({
  label,
  check: { type: 'list', max: 30 },
  ...(hint ? { hint } : {}),
});
const one = (label: string, values: readonly string[]): Field => ({
  label,
  check: { type: 'one', values },
  hint: values.join('/'),
});
const pair = (label: string, hint: string, max: number): Field => ({
  label,
  check: { type: 'pair', max },
  hint,
});
const OWN_STARS: Field = {
  label: 'eigene Sterne',
  check: { type: 'stars' },
  hint: '0,5–5, nur die der Person',
  required: true,
};
const FAVORITE = yesNo('Favorit', 'ja/nein, Herz der Person');
const MEMBERS = 'Namen genau wie household_values members, mit Komma';
const RHYTHM: Field = { label: 'Rhythmus', check: { type: 'rhythm' }, required: true };
const inCollection = (label: string, then: RecipeThen, hint: string): Field =>
  need({ label, check: { type: 'recipe', then }, hint });

export const CHANGE_FIELDS: Record<ChangeEntity, Record<string, Field>> = {
  recipe: {
    title: need(text('Titel')),
    description: text('Beschreibung', 4000),
    servings: need(number('Portionen', 1, 100)),
    total_minutes: number('Zeit in Minuten', 1, 10_000),
    course: need(one('Gang', ['breakfast', 'main', 'side', 'dessert', 'snack', 'drink'])),
    cuisine: text('Küche', 80),
    tags: list('Schlagworte', 'alle, mit Komma'),
    add_tags: need(list('Schlagworte dazu', 'nur die neuen')),
    notes: text('Notizen', 4000),
    lead_time: {
      label: 'Vorlauf',
      check: { type: 'lead' },
      hint: 'z. B. „8 Std. vorher: Linsen einweichen“',
    },
    add_link: need(link('Link dazu')),
    ingredient_amount: need(
      pair(
        'Menge',
        '„Spinat = 450 g“, je Zutat ein Feld; links nur der Artikelname, ohne Menge und ohne Zusatz in Klammern; Zutat dazu oder weg: change_recipe',
        60,
      ),
    ),
    ingredient_group: need(
      pair('Gruppe', '„Kartoffeln = Beilage/Kartoffelsalat“, leer nach = heißt ohne Gruppe', 60),
    ),
    favorite: FAVORITE,
    my_stars: OWN_STARS,
  },
  restaurant: {
    name: need(text('Name')),
    cuisine: text('Küche', 80),
    address: text('Adresse', 300),
    price_level: number('Preisniveau', 1, 4),
    tags: list('Schlagworte', 'alle, mit Komma'),
    website: link('Webseite'),
    maps_url: link('Karten-Link'),
    notes: text('Notiz', 2000),
    favorite: FAVORITE,
    my_stars: OWN_STARS,
  },
  activity: {
    name: need(text('Name')),
    kind: text('Art', 60, 'eine vorhandene (household_values activity_kinds)'),
    place_name: text('Ort', 200, 'Name des Orts'),
    address: text('Adresse', 300),
    description: text('Beschreibung', 2000),
    website: link('Webseite'),
    maps_url: link('Karten-Link'),
    icon: text('Symbol', 40, 'z. B. Museum, Berg, Kino; leer = das der Art'),
    remembered: yesNo('Merken'),
    favorite: FAVORITE,
    my_stars: OWN_STARS,
  },
  calendar: {
    date: date('Tag'),
    slot: need(text('Tageszeit', 60)),
    starts_at: { label: 'Uhrzeit', check: { type: 'time' }, hint: 'nur Restaurant/Aktivität' },
    title: need(text('Text', 120, 'nur Freitext')),
    note: text('Zusatz', 120),
    notes: text('Notiz', 2000),
    guests: need(number('Gäste', 0, 50)),
    people: need(list('wer', MEMBERS)),
    cook: text('wer kocht', 60, 'ein Name aus household_values members'),
    portions: need(number('Portionen', 1, 100)),
    not_done: yesNo('nicht gemacht'),
    my_stars: { ...OWN_STARS, hint: '0,5–5 für diesen Besuch' },
  },
  article: {
    name: need(text('Name', 80)),
    area: text('Bereich', 80, 'ein vorhandener'),
    diet: need(one('Ernährung', ['vegan', 'vegetarian', 'fish', 'meat', 'unknown', 'non_food'])),
    synonyms: list('andere Namen', 'alle, mit Komma'),
    is_pantry: yesNo('Vorrat'),
    shopping_rule: {
      ...one('Einkaufsregel', ['count', 'recipeAmount', 'skip']),
      hint: 'count Anzahl, recipeAmount Menge des Rezepts, skip nie auf die Liste',
    },
  },
  recurring: {
    amount: text('Menge', 60, 'z. B. „2“ oder „500 g“'),
    rule: { ...RHYTHM, hint: 'nur wöchentlich, monatlich oder alle n Wochen' },
    note: text('Zusatz', 200),
    paused: yesNo('pausiert'),
  },
  chore: {
    title: need(text('Titel', 120)),
    room: text('Raum', 60),
    recurrence: RHYTHM,
    assignment: need(
      text(
        'wer es macht',
        200,
        'ein Name aus household_values members, „abwechselnd <Namen>“, „zusammen“ oder „egal wer“',
      ),
    ),
    effort: need(number('Aufwand', 1, 3)),
    next_due_on: need(date('fällig am')),
    due_time: { label: 'Uhrzeit', check: { type: 'time' } },
    remind: yesNo('Erinnern'),
    notice_days: number('Vorwarnung in Tagen', 1, 60),
    active_months: list('Saison', 'Monate 1–12, leer = ganzjährig'),
  },
  trip: {
    kind: need({
      ...one('Art', ['Reise', 'Urlaub']),
      hint: 'Reise (weg) oder Urlaub (frei zu Hause)',
    }),
    from_on: need({ ...date('von'), hint: 'JJJJ-MM-TT, Tag der Hinfahrt' }),
    to_on: need({
      ...date('bis'),
      hint: 'JJJJ-MM-TT, Tag der Rückfahrt; Hin und Rück = eine Reise',
    }),
    people: need(list('wer', MEMBERS)),
    note: text('Notiz', 200),
    draft: yesNo('Entwurf'),
  },
  collection: {
    title: need(text('Titel')),
    servings: need(number('Portionen', 1, 100)),
    add_recipe: inCollection(
      'Rezept dazu',
      'optionalPlace',
      '„Titel“ ans Ende oder „Titel = 2“ an Platz 2',
    ),
    remove_recipe: inCollection('Rezept raus', 'none', 'Titel eines enthaltenen Rezepts'),
    move_recipe: inCollection('Platz', 'place', '„Titel = 1“ an Platz 1'),
    recipe_servings: inCollection(
      'Portionen im Rezept',
      'servings',
      '„Titel = 4“, leer nach = heißt wie die Sammlung',
    ),
    recipe_variant: inCollection(
      'Variante',
      'variant',
      '„Titel = Vegetarisch“, leer nach = heißt Standard',
    ),
  },
};

const isDay = (value: string) =>
  /^\d{4}-\d{2}-\d{2}$/.test(value) &&
  !Number.isNaN(Date.parse(`${value}T12:00:00Z`)) &&
  new Date(`${value}T12:00:00Z`).toISOString().slice(0, 10) === value;

/** Line breaks stay in long texts; other control characters never reach a row. */
const CONTROLS = /[\u0000-\u0009\u000b-\u001f\u007f-\u009f]+/g;

/** Why a field does not take a value, in the words of the card (spec 0103, REQ-001). */
function problemOf(field: Field, value: string): string {
  if (value === '') return 'Darf nicht leer sein';
  const { check } = field;
  switch (check.type) {
    case 'text':
      return `Höchstens ${check.max} Zeichen`;
    case 'number':
      return `Eine Zahl von ${check.min} bis ${check.max}`;
    case 'yesNo':
      return 'ja oder nein';
    case 'date':
      return 'Ein Tag wie 24.12.2026';
    case 'time':
      return 'Eine Uhrzeit wie 18:30';
    case 'link':
      return 'Ein Link mit https://';
    case 'stars':
      return '0,5 bis 5 Sterne in halben Schritten';
    case 'rhythm':
      return 'Diesen Rhythmus verstehe ich nicht';
    case 'list':
      return `Höchstens ${check.max} Einträge mit je 80 Zeichen`;
    case 'one':
      return `Eins von: ${check.values.join(', ')}`;
    case 'pair':
      return 'Zutat und Wert: „Spinat = 450 g“';
    case 'lead':
      return 'Wie „8 Std. vorher: Linsen einweichen“';
    case 'recipe':
      return RECIPE_PROBLEM[check.then];
  }
}

const RECIPE_PROBLEM: Record<RecipeThen, string> = {
  none: 'Der Titel eines Rezepts',
  place: 'Rezept und Platz: „Fondue = 1“',
  optionalPlace: 'Rezept und Platz: „Fondue“ oder „Fondue = 2“',
  servings: 'Rezept und Portionen: „Fondue = 4“, leer = wie die Sammlung',
  variant: 'Rezept und Variante: „Fondue = Vegetarisch“, leer = Standard',
};

/** "Fondue = 2" as the app takes it; undefined when it does not fit (spec 0165). */
function recipeValue(then: RecipeThen, value: string): string | undefined {
  const at = then === 'none' ? -1 : value.indexOf('=');
  const name = (at < 0 ? value : value.slice(0, at)).trim();
  const rest = at < 0 ? undefined : value.slice(at + 1).trim();
  if (!name || name.length > 200) return undefined;
  const whole = (min: number, max: number) => {
    const parsed = rest !== undefined && /^\d{1,3}$/.test(rest) ? Number(rest) : Number.NaN;
    return parsed >= min && parsed <= max ? `${name} = ${parsed}` : undefined;
  };
  switch (then) {
    case 'none':
      return name;
    case 'optionalPlace':
      return rest === undefined || rest === '' ? name : whole(1, 50);
    case 'place':
      return whole(1, 50);
    case 'servings':
      if (rest === '') return `${name} =`;
      return whole(1, 100);
    case 'variant':
      if (rest === undefined || rest.length > 60) return undefined;
      return rest === '' ? `${name} =` : `${name} = ${rest}`;
  }
}

/**
 * A day as JJJJ-MM-TT from "2026-12-20", "20.12.2026", "20.12.26" or – with `today` – "20.12.",
 * the next such day (spec 0103, follow-up: the person types German days).
 */
export function dayOfInput(raw: string, today?: string): string | undefined {
  const value = raw.trim();
  if (isDay(value)) return value;
  const match = /^(\d{1,2})\.(\d{1,2})\.(\d{2}|\d{4})?$/.exec(value);
  if (!match) return undefined;
  const pad = (part: string) => part.padStart(2, '0');
  const at = (year: number) => `${year}-${pad(match[2]!)}-${pad(match[1]!)}`;
  if (match[3]) {
    const day = at(Number(match[3].length === 2 ? `20${match[3]}` : match[3]));
    return isDay(day) ? day : undefined;
  }
  if (!today || !isDay(today)) return undefined;
  const year = Number(today.slice(0, 4));
  const day = at(year);
  if (!isDay(day)) return undefined;
  const next = day >= today ? day : at(year + 1);
  return isDay(next) ? next : undefined;
}

/** "20.12.2026" for "2026-12-20"; anything else as it is. */
export const germanDay = (value: string): string =>
  isDay(value) ? `${value.slice(8, 10)}.${value.slice(5, 7)}.${value.slice(0, 4)}` : value;

/** The value as the app takes it; undefined when the field does not take it. "" empties. */
function checkedValue(field: Field, raw: string, today?: string): string | undefined {
  const value = raw.replace(CONTROLS, ' ').trim();
  const { check } = field;
  if (value === '') return field.required ? undefined : '';
  switch (check.type) {
    case 'text':
      return value.length <= check.max ? value : undefined;
    case 'number': {
      const parsed = /^\d{1,5}$/.test(value) ? Number(value) : Number.NaN;
      return parsed >= check.min && parsed <= check.max ? String(parsed) : undefined;
    }
    case 'yesNo':
      if (/^(ja|true)$/i.test(value)) return 'ja';
      return /^(nein|false)$/i.test(value) ? 'nein' : undefined;
    case 'date':
      return dayOfInput(value, today);
    case 'time':
      return /^([01]\d|2[0-3]):[0-5]\d$/.test(value) ? value : undefined;
    case 'link':
      return /^https?:\/\/[^\s/?#@]+\S*$/i.test(value) && value.length <= 2000 ? value : undefined;
    case 'stars': {
      const stars = Number(value.replace(',', '.'));
      return stars >= 0.5 && stars <= 5 && Number.isInteger(stars * 2) ? String(stars) : undefined;
    }
    case 'rhythm':
      return parseRhythm(value) ? value : undefined;
    case 'list': {
      const parts = changeList(value);
      return parts.length <= check.max && parts.every((part) => part.length <= 80)
        ? parts.join(', ')
        : undefined;
    }
    case 'one':
      return check.values.find((option) => option.toLowerCase() === value.toLowerCase());
    case 'pair': {
      const parsed = changePair(value);
      return parsed && parsed.value.length <= check.max && parsed.name.length <= 200
        ? `${parsed.name} = ${parsed.value}`.trim()
        : undefined;
    }
    case 'lead': {
      const parsed = changeLead(value);
      return parsed && parsed.hoursBefore <= 168 && parsed.text.length <= 200 ? value : undefined;
    }
    case 'recipe':
      return recipeValue(check.then, value);
  }
}

/** "schnell, Ofen" as its parts. */
export const changeList = (value: string): string[] =>
  value
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean);

/** "Spinat = 450 g" as article and value. */
export function changePair(value: string): { name: string; value: string } | undefined {
  const at = value.indexOf('=');
  const name = value.slice(0, Math.max(0, at)).trim();
  return name ? { name, value: value.slice(at + 1).trim() } : undefined;
}

/** "8 Std. vorher: Linsen einweichen". */
export function changeLead(value: string): { text: string; hoursBefore: number } | undefined {
  const match = /^(\d{1,3})\s*Std\.?(?:\s*vorher)?\s*:\s*(\S.*)$/i.exec(value);
  return match ? { hoursBefore: Number(match[1]), text: match[2]! } : undefined;
}

export const AgentFieldChangeSchema = z.strictObject({
  field: z.string().min(1).max(40),
  value: z.string().max(CHANGE_LIMITS.value),
  /**
   * Spec 0103, REQ-001: the model's value the check refused, with why. The card shows it to fix
   * and never writes it; only an app that sends `edits` gets it (ai-agent.ts extraForApp).
   */
  problem: z.string().min(1).max(200).optional(),
});
export type AgentFieldChange = z.infer<typeof AgentFieldChangeSchema>;

/** One value as the field takes it (the card after an edit, spec 0103, AC-004), or why not. */
export function checkChangeValue(
  entity: ChangeEntity,
  field: string,
  raw: string,
  /** For "20.12." without a year. */
  today?: string,
): { value: string } | { problem: string } {
  const own = Object.hasOwn(CHANGE_FIELDS[entity], field)
    ? CHANGE_FIELDS[entity][field]
    : undefined;
  if (!own) return { problem: 'Dieses Feld gibt es nicht' };
  const value = raw.length <= CHANGE_LIMITS.value ? checkedValue(own, raw, today) : undefined;
  return value === undefined
    ? { problem: problemOf(own, raw.replace(CONTROLS, ' ').trim()) }
    : { value };
}

const hints = (fields: Record<string, Field>) =>
  Object.entries(fields)
    .map(([name, field]) => {
      const hint =
        field.hint ??
        (field.check.type === 'date'
          ? 'JJJJ-MM-TT'
          : field.check.type === 'time'
            ? 'HH:MM'
            : field.check.type === 'number'
              ? `${field.check.min}–${field.check.max}`
              : undefined);
      return hint ? `${name} (${hint})` : name;
    })
    .join(', ');

/** The parameters of `propose_changes` as foundry/agents/household-agent.yaml carries them. */
export const CHANGE_PARAMETERS = {
  type: 'object',
  additionalProperties: false,
  required: ['title', 'mode', 'entity', 'entries', 'more'],
  properties: {
    title: {
      type: ['string', 'null'],
      description: 'kurzer Titel der Karte, z. B. „Art der Aktivitäten“',
    },
    mode: {
      type: 'string',
      enum: ['change', 'create'],
      description:
        'change: vorhandene ändern (id nötig). create: nur bei entity collection, eine neue Sammlung, name = ihr Titel, id null. Anderes Neues schlägst du mit propose_drafts vor (form trip, chore, recurring, article, activity oder restaurant)',
    },
    entity: {
      type: 'string',
      enum: [...CHANGE_ENTITIES],
      description: `Felder je Art – ${CHANGE_ENTITIES.map(
        (entity) => `${entity}: ${hints(CHANGE_FIELDS[entity])}`,
      ).join(
        ' · ',
      )}. Rhythmus: ${RHYTHM_HINT}. collection: eine Sammlung (list_recipes kind collection, Inhalt in contents); je Rezept ein Feld, das Rezept mit dem Titel genau wie gelesen oder seiner id; das Rezept selbst bleibt; bis zu ${CHANGE_LIMITS.collectionFields} Felder.`,
    },
    entries: {
      type: 'array',
      description: `je Eintrag eine Zeile der Karte, höchstens ${CHANGE_LIMITS.entries}`,
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['id', 'name', 'fields'],
        properties: {
          id: {
            type: ['string', 'null'],
            description: 'change: die id aus dem Werkzeug-Ergebnis; create: null',
          },
          name: {
            type: 'string',
            description: 'Titel oder Name (recurring: der Artikel; trip: wohin)',
          },
          fields: {
            type: 'array',
            description: 'nur was sich ändert',
            items: {
              type: 'object',
              additionalProperties: false,
              required: ['field', 'value'],
              properties: {
                field: { type: 'string', description: 'Feld der Art' },
                value: { type: 'string', description: 'der neue Wert; leer = entfernen' },
              },
            },
          },
        },
      },
    },
    more: {
      type: ['boolean', 'null'],
      description: 'true, wenn noch ungeprüfte Einträge übrig sind',
    },
  },
} as const;

export interface CheckedChange {
  kind: 'change_entry' | 'create_entry';
  entity: ChangeEntity;
  id?: string;
  name: string;
  fields: AgentFieldChange[];
}

/**
 * Spec 0113, REQ-001: what the model hears about a value that does not fit – which field, what
 * is wrong, how it fits. `line` is the entry's place in the model's call (1-based).
 */
export interface AgentProblem {
  line?: number;
  name?: string;
  field: string;
  value?: string;
  problem: string;
  fix: string;
}

/** What the model hears about a value that was left out. */
export interface RefusedChange {
  name: string;
  field?: string;
  reason: 'unknown_field' | 'invalid_value' | 'id_missing' | 'nothing_to_change' | 'too_many';
}

const record = (value: unknown): Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};

/**
 * The checked entries of `propose_changes`: each field on its own, the refused ones with why. A
 * wrong value of a known field stays with its `problem` (spec 0103, REQ-001); `invalid` says why
 * a whole call gives nothing.
 */
export function parseChangeEntries(
  raw: unknown,
  options: { allowCreate?: boolean } = {},
): {
  entries: CheckedChange[];
  refused: RefusedChange[];
  invalid?: 'not_creatable' | 'unknown_entity';
} {
  const args = record(raw);
  const entity = CHANGE_ENTITIES.find((candidate) => candidate === args.entity);
  const create = args.mode === 'create';
  const allowed =
    entity &&
    (create
      ? (LIVE_CREATE_ENTITIES as readonly ChangeEntity[]).includes(entity) ||
        (options.allowCreate !== false &&
          (CREATE_ENTITIES as readonly ChangeEntity[]).includes(entity))
      : args.mode === 'change');
  const entries: CheckedChange[] = [];
  const refused: RefusedChange[] = [];
  if (!entity) return { entries, refused, invalid: 'unknown_entity' };
  if (!allowed)
    return { entries, refused, ...(create ? { invalid: 'not_creatable' as const } : {}) };
  const table = CHANGE_FIELDS[entity];
  for (const rawEntry of Array.isArray(args.entries) ? args.entries : []) {
    const entry = record(rawEntry);
    const name = (typeof entry.name === 'string' ? entry.name : '')
      .replace(/[\u0000-\u001f\u007f-\u009f]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 200);
    if (!name) continue;
    const id = z.uuid().safeParse(entry.id).data;
    // Names repeat in the calendar and between entries: a change needs the id the agent read.
    if (!create && !id) {
      refused.push({ name, reason: 'id_missing' });
      continue;
    }
    if (entries.length >= CHANGE_LIMITS.entries) {
      refused.push({ name, reason: 'too_many' });
      continue;
    }
    const fields: AgentFieldChange[] = [];
    for (const rawField of Array.isArray(entry.fields) ? entry.fields : []) {
      const { field: key, value: given } = record(rawField);
      const field = typeof key === 'string' && Object.hasOwn(table, key) ? table[key] : undefined;
      if (!field || typeof key !== 'string') {
        refused.push({ name, field: String(key).slice(0, 40), reason: 'unknown_field' });
        continue;
      }
      const text = typeof given === 'string' ? given : given == null ? '' : String(given);
      const value = text.length <= CHANGE_LIMITS.value ? checkedValue(field, text) : undefined;
      if (fields.length >= changeFieldLimit(entity)) {
        refused.push({ name, field: key, reason: 'invalid_value' });
        continue;
      }
      if (value === undefined) {
        refused.push({ name, field: key, reason: 'invalid_value' });
        const shown = text.replace(CONTROLS, ' ').trim().slice(0, CHANGE_LIMITS.value);
        fields.push({ field: key, value: shown, problem: problemOf(field, shown) });
      } else if (!create || value !== '') fields.push({ field: key, value });
    }
    if (fields.length === 0 && !create) refused.push({ name, reason: 'nothing_to_change' });
    else
      entries.push({
        kind: create ? 'create_entry' : 'change_entry',
        entity,
        ...(id && !create ? { id } : {}),
        name,
        fields,
      });
  }
  return { entries, refused: refused.slice(0, 20) };
}

/**
 * Spec 0113, REQ-001: each refused value of `propose_changes` as the model hears it – the field,
 * what is wrong (for a long text its length and the limit) and how it fits. Never a bare count.
 */
export function changeProblems(
  entity: ChangeEntity,
  entries: readonly CheckedChange[],
  refused: readonly RefusedChange[],
): AgentProblem[] {
  const table = CHANGE_FIELDS[entity];
  return refused.map(({ name, field: key, reason }): AgentProblem => {
    switch (reason) {
      case 'id_missing':
        return {
          name,
          field: 'id',
          problem: 'fehlt',
          fix: 'die id aus einem Werkzeug-Ergebnis (list_…, calendar); Neues mit propose_drafts',
        };
      case 'nothing_to_change':
        return {
          name,
          field: 'fields',
          problem: 'kein Feld mit neuem Wert',
          fix: `mindestens eins von: ${Object.keys(table).join(', ')}`,
        };
      case 'too_many':
        return {
          name,
          field: 'entries',
          problem: `mehr als ${CHANGE_LIMITS.entries} Einträge in einer Karte`,
          fix: 'Setz more: true; den Rest schlägst du in einer zweiten Karte vor.',
        };
      case 'unknown_field':
        return {
          name,
          field: key ?? 'field',
          problem: `gibt es bei ${entity} nicht`,
          fix: `Felder: ${Object.keys(table).join(', ')}`,
        };
      case 'invalid_value': {
        const field = key !== undefined && Object.hasOwn(table, key) ? table[key] : undefined;
        const shown = entries
          .find((entry) => entry.name === name)
          ?.fields.find((entry) => entry.field === key && entry.problem !== undefined);
        if (!field || !shown)
          return {
            name,
            field: key ?? 'fields',
            problem: `mehr als ${changeFieldLimit(entity)} Felder`,
            fix: 'Rest in einem zweiten Eintrag desselben Namens',
          };
        const { check } = field;
        if (check.type === 'text' && shown.value.length > check.max) {
          const longer = Object.hasOwn(table, `${key}s`) ? table[`${key}s`] : undefined;
          return {
            name,
            field: key!,
            value: `${shown.value.length} Zeichen`,
            problem: `zu lang: ${shown.value.length} Zeichen, höchstens ${check.max}`,
            fix: `kürzer, höchstens ${check.max} Zeichen${
              longer?.check.type === 'text' && longer.check.max > check.max
                ? `; Längeres gehört in ${key}s`
                : ''
            }`,
          };
        }
        return {
          name,
          field: key!,
          value: shown.value.length > 60 ? `${shown.value.length} Zeichen` : shown.value,
          problem: shown.problem ?? 'passt nicht',
          fix: field.hint ?? shown.problem ?? field.label,
        };
      }
    }
  });
}
