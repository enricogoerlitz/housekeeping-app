// Generated from packages/core/src/agent-drafts.ts by `pnpm gen:edge` — do not edit.
import { z } from 'zod';

import { matchMember, matchTarget, type TargetMatch, type TargetRow } from './agent-target.gen.ts';
import { matchMealSlot } from './meal-slot-match.gen.ts';
import { normalizeText } from './text.gen.ts';

// Spec 0123 "Kalender-Entwurf" (concept B1–B3): the agent proposes drafts of the app's form
// "Einplanen" instead of card lines of its own. One zod model of the calendar entry with the
// database's limits is the single source of the strict tool parameters (`draftsParameters`), of the
// check (`checkCalendarDraft`, field by field with field, value, problem and fix) and, through
// agent-draft-seed.ts, of the window "Hinzufügen" opened with the draft. `resolveDrafts` finds
// targets, people and Tageszeit with the app's rules (agent-target.ts, meal-slot-match.ts); the edge
// function runs it before the model answers, the app again from its own cache. A new activity or
// restaurant comes as its own draft and is named by `ref`. Nothing here writes. Copied into the edge
// functions by `pnpm gen:edge`, so it imports nothing but zod, agent-target, meal-slot-match and text.

export const DRAFTS_TOOL = 'propose_drafts';
export const DRAFT_FORMS = ['calendar_entry', 'activity', 'restaurant'] as const;
export type DraftForm = (typeof DRAFT_FORMS)[number];
export const DRAFT_TARGET_KINDS = ['recipe', 'restaurant', 'activity', 'text'] as const;
export type DraftTargetKind = (typeof DRAFT_TARGET_KINDS)[number];
export const DRAFT_REPEAT_KINDS = ['weekly', 'monthly', 'yearly'] as const;

/**
 * The limits of the database (constraints in supabase/migrations; foundry/src/draft-limits.test.ts
 * compares them). `note` is the Zusatz, `notes` the Notiz of a plan entry.
 */
export const DRAFT_LIMITS = {
  drafts: 20,
  title: 60,
  /** meal_plan_entries_text_length: free text. Names of recipes are matched, never stored. */
  text: 500,
  note: 120,
  notes: 1000,
  guests: 100,
  people: 20,
  person: 120,
  slot: 60,
  activityName: 120,
  activityAddress: 300,
  activityDescription: 4000,
  restaurantName: 200,
  restaurantAddress: 500,
  cuisine: 80,
  /** activity_series rule: "alle n Wochen". */
  everyWeeks: 52,
} as const;

// ---------- The model ----------

const CONTROLS = /[\u0000-\u0008\u000b-\u001f\u007f-\u009f]+/g;
const oneLine = (value: string) =>
  value
    .replace(/[\u0000-\u001f\u007f-\u009f]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
/** A Notiz keeps its lines, never controls. */
const lines = (value: string) => value.replace(CONTROLS, ' ').replace(/\r\n?/g, '\n').trim();

const text = (max: number, description: string) =>
  z.string().transform(oneLine).pipe(z.string().min(1).max(max)).describe(description);
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const isIsoDate = (value: string) => {
  if (!ISO_DATE.test(value)) return false;
  const date = new Date(`${value}T12:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
};
const day = (description: string) => z.string().refine(isIsoDate).describe(description);
const time = (description: string) =>
  z
    .string()
    .regex(/^([01]\d|2[0-3]):[0-5]\d$/)
    .describe(description);
const REF = /^[A-Za-z0-9_-]{1,20}$/;
const ref = (description: string) => z.string().regex(REF).describe(description);

export const DraftTargetSchema = z.strictObject({
  kind: z
    .enum(DRAFT_TARGET_KINDS)
    .describe('recipe, restaurant, activity, oder text für einen Freitext-Eintrag'),
  name: text(
    DRAFT_LIMITS.text,
    'Name genau wie in den Daten (die App sucht ihn); bei text der Text des Eintrags; null, wenn ref gesetzt ist',
  ).optional(),
  id: z.uuid().describe('id aus einem Werkzeug-Ergebnis, nur ein Hinweis; sonst null').optional(),
  ref: ref(
    'ref eines activity- oder restaurant-Entwurfs dieses Aufrufs, der neu angelegt wird; sonst null',
  ).optional(),
});

export const DraftRepeatSchema = z.strictObject({
  kind: z.enum(DRAFT_REPEAT_KINDS).describe('weekly, monthly (am Tag von date) oder yearly'),
  every: z
    .int()
    .min(1)
    .max(DRAFT_LIMITS.everyWeeks)
    .describe(`nur weekly: alle n Wochen (1 bis ${DRAFT_LIMITS.everyWeeks}); sonst null`)
    .optional(),
  weekdays: z
    .array(z.int().min(1).max(7))
    .max(7)
    .describe('nur weekly: Wochentage 1 = Mo … 7 = So; leer = der Wochentag von date'),
  until: day('letzter Tag JJJJ-MM-TT; null = ohne Ende').optional(),
});

/** The form "Einplanen" of the calendar (AddEntrySheet) as a draft of the agent. */
export const CalendarEntryDraftSchema = z.strictObject({
  target: DraftTargetSchema.describe('was eingeplant wird'),
  date: day('Tag JJJJ-MM-TT; null = vormerken (ohne Tag)').optional(),
  slot: text(
    DRAFT_LIMITS.slot,
    'Tageszeit genau wie im Kontext unter „Tageszeiten des Haushalts“; null = nach Uhrzeit',
  ).optional(),
  starts_at: time(
    'von, HH:MM in 5-Minuten-Schritten (nur restaurant, activity); eine genaue Zeit wie 7:12 zusätzlich in notes',
  ).optional(),
  ends_at: time('bis, HH:MM in 5-Minuten-Schritten (nur restaurant, activity)').optional(),
  note: text(
    DRAFT_LIMITS.note,
    `Zusatz, steht im Kalender hinter dem Namen, höchstens ${DRAFT_LIMITS.note} Zeichen; Einzelheiten in notes`,
  ).optional(),
  notes: z
    .string()
    .transform(lines)
    .pipe(z.string().min(1).max(DRAFT_LIMITS.notes))
    .describe(
      `Notiz, mehrere Zeilen, höchstens ${DRAFT_LIMITS.notes} Zeichen (Reservierung, Gleis, Wagen, Platz …)`,
    )
    .optional(),
  people: z
    .array(text(DRAFT_LIMITS.person, 'Name eines Mitglieds'))
    .max(DRAFT_LIMITS.people)
    .describe(
      'wer dabei ist bzw. mitisst, Namen wie in household_values (members); leer = alle, die an dem Tag zu Hause sind',
    ),
  guests: z
    .int()
    .min(0)
    .max(DRAFT_LIMITS.guests)
    .describe(`Gäste zusätzlich, 0 bis ${DRAFT_LIMITS.guests}; null = keine`)
    .optional(),
  cook: text(DRAFT_LIMITS.person, 'nur recipe: wer kocht, Name eines Mitglieds').optional(),
  repeat: DraftRepeatSchema.describe('Rhythmus; null = einmalig').optional(),
});
export type CalendarEntryDraft = z.output<typeof CalendarEntryDraftSchema>;

/** "Neu" of an activity, as far as the agent fills it. */
export const ActivityDraftSchema = z.strictObject({
  name: text(DRAFT_LIMITS.activityName, `Name, höchstens ${DRAFT_LIMITS.activityName} Zeichen`),
  address: text(DRAFT_LIMITS.activityAddress, 'Adresse aus einer Quelle; sonst null').optional(),
  description: z
    .string()
    .transform(lines)
    .pipe(z.string().min(1).max(DRAFT_LIMITS.activityDescription))
    .describe('Beschreibung, kurz; sonst null')
    .optional(),
});
export type ActivityDraft = z.output<typeof ActivityDraftSchema>;

/** "Neu" of a restaurant, as far as the agent fills it. */
export const RestaurantDraftSchema = z.strictObject({
  name: text(DRAFT_LIMITS.restaurantName, 'Name des Restaurants'),
  address: text(DRAFT_LIMITS.restaurantAddress, 'Adresse aus einer Quelle; sonst null').optional(),
  cuisine: text(DRAFT_LIMITS.cuisine, 'Küche, z. B. „Italienisch“; sonst null').optional(),
});
export type RestaurantDraft = z.output<typeof RestaurantDraftSchema>;

const DraftArgSchema = z.strictObject({
  ref: ref(
    'kurzer Verweis wie „a1“, nur bei activity und restaurant: darauf zeigt target.ref eines calendar_entry; sonst null',
  ).optional(),
  form: z.enum(DRAFT_FORMS).describe('welches Formular dieser Entwurf füllt'),
  calendar_entry: CalendarEntryDraftSchema.describe(
    'Kalendereintrag (bei form calendar_entry, sonst null)',
  ).optional(),
  activity: ActivityDraftSchema.describe(
    'neue Aktivität (bei form activity, sonst null)',
  ).optional(),
  restaurant: RestaurantDraftSchema.describe(
    'neues Restaurant (bei form restaurant, sonst null)',
  ).optional(),
});

const DraftsArgsSchema = z.strictObject({
  title: text(DRAFT_LIMITS.title, 'kurzer Titel der Karte, z. B. „Bahnfahrten“').optional(),
  drafts: z
    .array(DraftArgSchema)
    .max(DRAFT_LIMITS.drafts)
    .describe(
      `höchstens ${DRAFT_LIMITS.drafts} Entwürfe; neue Aktivitäten und Restaurants zuerst, mit ref`,
    ),
});

// ---------- Strict tool parameters (foundry/agents/household-agent.yaml carries exactly these) ----------

type Json = { [key: string]: unknown };
const KEEP = new Set(['type', 'enum', 'description', 'additionalProperties']);
const isJson = (value: unknown): value is Json =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/**
 * A nullable type as the hand-written tools write it: `type: [t, 'null']`, enums with null; an
 * object as `anyOf` with null, the form strict mode documents for nested objects.
 */
function nullable(node: Json): Json {
  const type = node.type;
  if (type === 'object') return { anyOf: [node, { type: 'null' }] };
  return {
    ...node,
    type: Array.isArray(type) ? [...type, 'null'] : [type, 'null'],
    ...(Array.isArray(node.enum) ? { enum: [...node.enum, null] } : {}),
  };
}

/** Strict mode: every key required, optional ones nullable, no length or range keywords. */
function strictify(node: unknown): Json {
  if (!isJson(node)) return {};
  const out: Json = {};
  for (const [key, value] of Object.entries(node)) if (KEEP.has(key)) out[key] = value;
  if (isJson(node.items)) out.items = strictify(node.items);
  if (isJson(node.properties)) {
    const required = new Set(Array.isArray(node.required) ? node.required : []);
    const properties: Json = {};
    for (const [key, value] of Object.entries(node.properties)) {
      const property = strictify(value);
      properties[key] = required.has(key) ? property : nullable(property);
    }
    out.type = 'object';
    out.additionalProperties = false;
    out.required = Object.keys(properties);
    out.properties = properties;
  }
  return out;
}

/** The parameters of `propose_drafts`, generated from the model (concept B1c). */
export function draftsParameters(): Record<string, unknown> {
  return strictify(z.toJSONSchema(DraftsArgsSchema, { io: 'input', unrepresentable: 'any' }));
}

// ---------- The check (concept B1b) ----------

export interface DraftProblem {
  /** The model's draft (1-based) of a problem of the whole call. */
  draft?: number;
  field: string;
  value?: string;
  problem: string;
  fix: string;
}

const DraftProblemSchema = z.strictObject({
  draft: z.int().min(1).max(100).optional(),
  field: z.string().min(1).max(40),
  value: z.string().max(80).optional(),
  problem: z.string().min(1).max(300),
  fix: z.string().min(1).max(500),
});

/** A value as the model hears it back: long texts only by their length. */
function shownValue(value: unknown): string | undefined {
  if (value === undefined || value === null) return undefined;
  const shown = typeof value === 'string' ? oneLine(value) : JSON.stringify(value);
  return shown.length > 60 ? `${shown.length} Zeichen` : shown;
}

const FIX: Record<string, string> = {
  note: `Kurzes in note, Einzelheiten in notes (höchstens ${DRAFT_LIMITS.notes} Zeichen)`,
  notes: `Kürz die Notiz aufs Wichtigste (höchstens ${DRAFT_LIMITS.notes} Zeichen)`,
  date: 'Tag als JJJJ-MM-TT, null = vormerken',
  starts_at: 'HH:MM oder null',
  ends_at: 'HH:MM oder null',
  guests: 'eine Zahl von 0 bis 100 oder null',
  people: 'Namen wie in household_values (members), höchstens 20',
  slot: 'Tageszeit genau wie im Kontext, oder null',
  cook: 'Name eines Mitglieds oder null',
  repeat: 'kind weekly, monthly oder yearly; weekdays 1–7; until JJJJ-MM-TT oder null',
  target: 'kind recipe, restaurant, activity oder text, dazu name oder ref',
};

const FORMAT: Record<string, string> = {
  date: 'kein Tag wie 2026-12-14',
  starts_at: 'keine Uhrzeit wie 18:30',
  ends_at: 'keine Uhrzeit wie 18:30',
  guests: 'eine Zahl von 0 bis 100',
};

type Issue = { code: string; path: PropertyKey[]; maximum?: unknown };

function fieldProblem(field: string, raw: unknown, issue: Issue | undefined): DraftProblem {
  const max = issue?.code === 'too_big' ? Number(issue.maximum) : undefined;
  const length = typeof raw === 'string' ? oneLine(raw).length : 0;
  const textLike = max !== undefined && typeof raw === 'string';
  const value = textLike ? `${length} Zeichen` : shownValue(raw);
  return {
    field,
    ...(value !== undefined ? { value } : {}),
    problem: textLike
      ? `zu lang: ${typeof raw === 'string' && field === 'notes' ? lines(raw).length : length} Zeichen, höchstens ${max}`
      : issue?.code === 'too_small' && typeof raw === 'string'
        ? 'leer'
        : (FORMAT[field] ?? 'passt nicht'),
    fix: FIX[field] ?? 'siehe Beschreibung',
  };
}

const record = (value: unknown): Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};

/** null and "" are "not set": the model's strict mode sends every key. */
function dropNulls(value: unknown): unknown {
  if (value === null || value === '') return undefined;
  if (Array.isArray(value)) return value.map(dropNulls).filter((item) => item !== undefined);
  if (typeof value === 'object')
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>)
        .map(([key, item]) => [key, dropNulls(item)])
        .filter(([, item]) => item !== undefined),
    );
  return value;
}

const minutes = (value: string) => Number(value.slice(0, 2)) * 60 + Number(value.slice(3, 5));
const clock = (total: number) =>
  `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
/** Decision 2: on the five-minute grid of the database, from down and until up. */
const snap = (value: string, up: boolean) => {
  const total = minutes(value);
  const step = up ? Math.ceil(total / 5) * 5 : Math.floor(total / 5) * 5;
  return clock(Math.min(step, 23 * 60 + 55));
};

const TIMED: readonly DraftTargetKind[] = ['restaurant', 'activity'];
const WITH_PEOPLE: readonly DraftTargetKind[] = ['recipe', 'restaurant', 'activity'];

/** One calendar entry draft field by field: what fits stays, every other field is a problem. */
export function checkCalendarDraft(raw: unknown): {
  entry: Partial<CalendarEntryDraft>;
  problems: DraftProblem[];
  assumed: string[];
} {
  const input = record(dropNulls(record(raw)));
  const shape = CalendarEntryDraftSchema.shape;
  const entry: Record<string, unknown> = {};
  const problems: DraftProblem[] = [];
  const assumed: string[] = [];
  for (const key of Object.keys(shape) as (keyof typeof shape)[]) {
    if (input[key] === undefined) {
      if (key === 'people') entry.people = [];
      continue;
    }
    const parsed = shape[key].safeParse(input[key]);
    if (parsed.success) entry[key] = parsed.data;
    else problems.push(fieldProblem(key, input[key], parsed.error.issues[0] as Issue | undefined));
  }
  const target = entry.target as CalendarEntryDraft['target'] | undefined;
  const kind = target?.kind;
  const drop = (field: keyof CalendarEntryDraft, problem: string, fix: string) => {
    const value = shownValue(entry[field]);
    problems.push({ field, ...(value !== undefined ? { value } : {}), problem, fix });
    delete entry[field];
  };
  for (const field of ['starts_at', 'ends_at'] as const) {
    const value = entry[field] as string | undefined;
    if (value === undefined) continue;
    if (kind && !TIMED.includes(kind)) {
      drop(
        field,
        'nur bei Restaurant und Aktivität',
        'Schreib die Zeit in note oder notes; hier null',
      );
      continue;
    }
    const snapped = snap(value, field === 'ends_at');
    if (snapped !== value) {
      entry[field] = snapped;
      assumed.push(`${field}: ${value} → ${snapped} (die App speichert 5-Minuten-Schritte)`);
    }
  }
  if (entry.cook !== undefined && kind !== 'recipe')
    drop('cook', 'nur bei Rezepten', 'null, außer bei einem Rezept');
  if (kind && !WITH_PEOPLE.includes(kind)) {
    if ((entry.people as string[] | undefined)?.length)
      drop('people', 'nur bei Rezept, Restaurant und Aktivität', 'leer lassen');
    if (entry.guests !== undefined)
      drop('guests', 'nur bei Rezept, Restaurant und Aktivität', 'null');
    entry.people ??= [];
  }
  const repeat = entry.repeat as CalendarEntryDraft['repeat'];
  if (repeat) {
    if (!entry.date) drop('repeat', 'braucht einen Tag', 'date setzen oder repeat null');
    else if (!kind || !WITH_PEOPLE.includes(kind))
      drop('repeat', 'nur bei Rezept, Restaurant und Aktivität', 'null');
    else if (repeat.until && repeat.until < (entry.date as string))
      drop('repeat', 'endet vor dem ersten Tag', 'until nach date oder null');
  }
  return { entry: entry as Partial<CalendarEntryDraft>, problems, assumed };
}

// ---------- One call of propose_drafts ----------

const CheckedCalendarEntrySchema = CalendarEntryDraftSchema.partial().extend({
  people: CalendarEntryDraftSchema.shape.people,
});

const draftBase = {
  /** The model's place of the draft (1-based). */
  line: z.int().min(1).max(100),
  ref: z.string().regex(REF).optional(),
  problems: z.array(DraftProblemSchema).max(30),
  assumed: z.array(z.string().max(300)).max(10),
};

/** A checked draft as the card keeps it (an extra of the answer, spec 0123, REQ-004). */
export const AgentDraftSchema = z.discriminatedUnion('form', [
  z.strictObject({
    form: z.literal('calendar_entry'),
    ...draftBase,
    entry: CheckedCalendarEntrySchema,
  }),
  z.strictObject({ form: z.literal('activity'), ...draftBase, activity: ActivityDraftSchema }),
  z.strictObject({
    form: z.literal('restaurant'),
    ...draftBase,
    restaurant: RestaurantDraftSchema,
  }),
]);
export type AgentDraft = z.output<typeof AgentDraftSchema>;
export type CalendarAgentDraft = Extract<AgentDraft, { form: 'calendar_entry' }>;

function json(raw: string): unknown {
  try {
    return JSON.parse(raw || '{}');
  } catch {
    return undefined;
  }
}

const isCalendar = (draft: AgentDraft): draft is CalendarAgentDraft =>
  draft.form === 'calendar_entry';

/**
 * The arguments of `propose_drafts`, each draft checked on its own. A draft without its form, an
 * activity or restaurant nobody plans and drafts beyond 20 drop out with a problem of the call; a
 * calendar entry stays with the problems of its fields (concept B3: shown all the same).
 */
export function parseDrafts(raw: string): {
  title?: string;
  drafts: AgentDraft[];
  problems: DraftProblem[];
} {
  const args = record(json(raw));
  const entries = Array.isArray(args.drafts) ? args.drafts : [];
  const drafts: AgentDraft[] = [];
  const problems: DraftProblem[] = [];
  const refs = new Set<string>();
  entries.forEach((value, index) => {
    const draft = index + 1;
    const item = record(dropNulls(record(value)));
    if (index >= DRAFT_LIMITS.drafts) {
      if (index === DRAFT_LIMITS.drafts)
        problems.push({
          draft,
          field: 'drafts',
          problem: `mehr als ${DRAFT_LIMITS.drafts} Entwürfe`,
          fix: 'Den Rest schlägst du in einem zweiten Aufruf vor.',
        });
      return;
    }
    const form = DRAFT_FORMS.find((candidate) => candidate === item.form);
    if (!form) {
      problems.push({
        draft,
        field: 'form',
        ...(shownValue(item.form) ? { value: shownValue(item.form) } : {}),
        problem: 'fehlt oder gibt es nicht',
        fix: `eins von: ${DRAFT_FORMS.join(', ')}`,
      });
      return;
    }
    if (item[form] === undefined) {
      problems.push({
        draft,
        field: form,
        problem: 'fehlt',
        fix: `Füll das Objekt ${form} (passend zu form), die anderen null.`,
      });
      return;
    }
    const itemRef = typeof item.ref === 'string' && REF.test(item.ref) ? item.ref : undefined;
    if (form === 'calendar_entry') {
      const checked = checkCalendarDraft(item.calendar_entry);
      if (!checked.entry.target && !checked.problems.some((problem) => problem.field === 'target'))
        checked.problems.unshift({ field: 'target', problem: 'fehlt', fix: FIX.target! });
      drafts.push({
        form,
        line: draft,
        ...(itemRef ? { ref: itemRef } : {}),
        entry: { people: [], ...checked.entry },
        problems: checked.problems,
        assumed: checked.assumed,
      });
      return;
    }
    const schema = form === 'activity' ? ActivityDraftSchema : RestaurantDraftSchema;
    const parsed = schema.safeParse(item[form]);
    const reason = !itemRef
      ? {
          field: 'ref',
          problem: 'fehlt',
          fix: 'Gib dem Entwurf einen ref wie „a1“ und zeig mit target.ref darauf.',
        }
      : refs.has(itemRef)
        ? {
            field: 'ref',
            value: itemRef,
            problem: 'doppelt',
            fix: 'Jeder Entwurf hat seinen eigenen ref.',
          }
        : undefined;
    if (reason) {
      problems.push({ draft, ...reason });
      return;
    }
    if (!parsed.success) {
      const issue = parsed.error.issues[0] as Issue | undefined;
      const key = String(issue?.path[0] ?? 'name');
      const problem = fieldProblem(key, record(item[form])[key], issue);
      problems.push({ draft, ...problem, field: `${form}.${key}` });
      return;
    }
    refs.add(itemRef!);
    drafts.push(
      form === 'activity'
        ? {
            form,
            line: draft,
            ref: itemRef,
            activity: parsed.data as ActivityDraft,
            problems: [],
            assumed: [],
          }
        : {
            form,
            line: draft,
            ref: itemRef,
            restaurant: parsed.data as RestaurantDraft,
            problems: [],
            assumed: [],
          },
    );
  });
  // Refs between drafts: a target points at a new place of the same kind; a place nobody plans goes.
  const byRef = new Map(
    drafts.flatMap((draft) => (draft.ref && !isCalendar(draft) ? [[draft.ref, draft]] : [])),
  );
  const used = new Set<string>();
  for (const draft of drafts.filter(isCalendar)) {
    const target = draft.entry.target;
    if (!target?.ref) continue;
    const place = byRef.get(target.ref);
    const wrong = !place
      ? {
          problem: 'kein Entwurf mit diesem ref',
          fix: 'ref eines activity- oder restaurant-Entwurfs dieses Aufrufs, sonst target.name',
        }
      : place.form !== target.kind
        ? {
            problem: `zeigt auf einen ${place.form}-Entwurf, target.kind ist ${target.kind}`,
            fix: `target.kind ${place.form}`,
          }
        : undefined;
    if (wrong) {
      draft.problems.push({ field: 'target.ref', value: target.ref, ...wrong });
      const { ref: _ref, ...rest } = target;
      draft.entry.target = rest;
      if (!rest.name) draft.entry.target = undefined;
    } else used.add(target.ref);
  }
  const kept = drafts.filter((draft) => {
    if (isCalendar(draft) || used.has(draft.ref ?? '')) return true;
    problems.push({
      draft: draft.line,
      field: 'ref',
      ...(draft.ref ? { value: draft.ref } : {}),
      problem: 'kein Kalender-Entwurf zeigt darauf',
      fix: 'Allein anlegen geht mit propose_changes; zum Einplanen zeigt target.ref eines calendar_entry auf diesen ref.',
    });
    return false;
  });
  // Only the drafts the card shows: a call of nothing but places shows nothing.
  const shown = kept.some(isCalendar) ? kept : [];
  const title =
    typeof args.title === 'string' ? oneLine(args.title).slice(0, DRAFT_LIMITS.title) : '';
  return {
    ...(title && shown.length > 0 ? { title } : {}),
    drafts: shown,
    problems: problems.sort((a, b) => (a.draft ?? 0) - (b.draft ?? 0)),
  };
}

// ---------- Resolving in the household (concept B3) ----------

export type DraftRowKind = Exclude<DraftTargetKind, 'text'>;

export interface DraftHousehold {
  /** ids and names of the household's rows a target can name, read as the person. */
  rows: Record<DraftRowKind, readonly TargetRow[]>;
  members: readonly TargetRow[];
  slots: readonly { id?: string; name: string; sort: number }[];
}

export interface DraftCreate {
  name: string;
  address?: string;
  description?: string;
  cuisine?: string;
}

export type DraftTarget =
  | { status: 'linked'; kind: DraftRowKind; id: string; name: string }
  | {
      status: 'new';
      kind: 'restaurant' | 'activity';
      name: string;
      ref?: string;
      create: DraftCreate;
      similar: string[];
    }
  | { status: 'ambiguous'; kind: DraftRowKind; name: string; candidates: string[] }
  /** `existing`: a row of the household named exactly like the text (AC-025). */
  | { status: 'text'; text: string; existing?: { kind: DraftRowKind; name: string } }
  /** No target, or a recipe that is not there: the person picks it in the window. */
  | { status: 'open'; kind?: DraftRowKind; name?: string };

export interface ResolvedDraft {
  line: number;
  draft: CalendarAgentDraft;
  target: DraftTarget;
  /** The household's Tageszeit; undefined only when it has none. */
  slot?: { id?: string; name: string };
  people: TargetRow[];
  cook?: TargetRow;
  problems: DraftProblem[];
  /** Fields the person fills in the window (`target`). */
  open: string[];
  assumed: string[];
  /** No problem and a target the app can plan: "n übernehmen" may take it (decision 6). */
  ready: boolean;
}

/** Without a Tageszeit the time decides, as agent-apply.ts: before 11, before 17, else the last. */
export function draftSlotForTime<T extends { name: string; sort: number }>(
  slots: readonly T[],
  timeOfDay: string | undefined,
): T | undefined {
  const sorted = [...slots].sort((a, b) => a.sort - b.sort);
  const last = sorted.length - 1;
  const hour = timeOfDay ? Number(timeOfDay.slice(0, 2)) : 24;
  return sorted[hour < 11 ? 0 : hour < 17 ? Math.max(0, last - 1) : last];
}

const ROW_KINDS: readonly DraftRowKind[] = ['recipe', 'restaurant', 'activity'];
const KIND_LABEL: Record<DraftRowKind, string> = {
  recipe: 'Rezept',
  restaurant: 'Restaurant',
  activity: 'Aktivität',
};

/**
 * The kinds of rows the targets of a call need, each once, in their order. A free text needs all:
 * it is checked against every name (AC-025).
 */
export function draftTargetKinds(drafts: readonly AgentDraft[]): DraftRowKind[] {
  const kinds = drafts.flatMap((draft) => {
    if (!isCalendar(draft)) return [draft.form];
    const target = draft.entry.target;
    if (target?.kind === 'text') return target.name ? ROW_KINDS : [];
    return target ? [target.kind] : [];
  });
  return [...new Set(kinds)];
}

const createOf = (draft: AgentDraft): DraftCreate =>
  draft.form === 'activity'
    ? (dropNulls(draft.activity) as DraftCreate)
    : draft.form === 'restaurant'
      ? (dropNulls(draft.restaurant) as DraftCreate)
      : { name: '' };

function resolveTarget(
  draft: CalendarAgentDraft,
  places: ReadonlyMap<string, AgentDraft>,
  household: DraftHousehold,
): { target: DraftTarget; problems: DraftProblem[]; assumed: string[] } {
  const wanted = draft.entry.target;
  if (!wanted) return { target: { status: 'open' }, problems: [], assumed: [] };
  if (wanted.kind === 'text') {
    if (!wanted.name) return { target: { status: 'open' }, problems: [], assumed: [] };
    const text = wanted.name;
    // Spec 0123, AC-025: a text named exactly like a row is most likely that row (the model fell
    // back to text); the hold asks once, sent again it stays text.
    const existing = ROW_KINDS.flatMap((kind) => {
      const match = matchTarget(household.rows[kind], { name: text });
      return match.status === 'linked' ? [{ kind, name: match.name }] : [];
    });
    return {
      target: { status: 'text', text, ...(existing.length === 1 ? { existing: existing[0] } : {}) },
      problems: [],
      assumed: [],
    };
  }
  const kind = wanted.kind;
  const place = wanted.ref ? places.get(wanted.ref) : undefined;
  const create = place ? createOf(place) : undefined;
  const name = create?.name ?? wanted.name ?? '';
  // A hint of an id counts only when the household has it (no other household's id gets through).
  const match: TargetMatch =
    name || wanted.id
      ? matchTarget(household.rows[kind], { name, ...(wanted.id ? { id: wanted.id } : {}) })
      : { status: 'new', similar: [] };
  if (match.status === 'linked')
    return {
      target: { status: 'linked', kind, id: match.id, name: match.name },
      problems: [],
      assumed: place
        ? [`target: „${match.name}“ gibt es schon – verknüpft statt neu angelegt`]
        : [],
    };
  if (!name) return { target: { status: 'open', kind }, problems: [], assumed: [] };
  // A place only near several others (not named exactly like them) is new: the person may create
  // it; the hold of the edge function asks the model once (decision 3).
  const similar = match.status === 'ambiguous' ? match.candidates : match.similar;
  const onlyNear =
    match.status === 'ambiguous' &&
    kind !== 'recipe' &&
    similar.some((candidate) => normalizeText(candidate) !== normalizeText(name));
  if (match.status === 'ambiguous' && !onlyNear)
    return {
      target: { status: 'ambiguous', kind, name, candidates: similar },
      problems: [],
      assumed: [],
    };
  if (kind === 'recipe') {
    if (similar.length > 0)
      return {
        target: { status: 'ambiguous', kind, name, candidates: similar },
        problems: [],
        assumed: [],
      };
    return {
      target: { status: 'open', kind, name },
      problems: [
        {
          field: 'target',
          value: name,
          problem: 'kein Rezept heißt genau so',
          fix: 'Schlag das Rezept zuerst mit draft_recipe vor, oder plane es mit target.kind text.',
        },
      ],
      assumed: [],
    };
  }
  return {
    target: {
      status: 'new',
      kind,
      name,
      ...(wanted.ref && place ? { ref: wanted.ref } : {}),
      create: create ?? { name },
      similar,
    },
    problems: [],
    assumed: [],
  };
}

/**
 * Spec 0123, REQ-003: every calendar entry draft against the household – target, people, cook,
 * Tageszeit – with the app's rules. The edge function runs it with the rows it read as the person,
 * the app with its cache; both give the same answer for the same data.
 */
export function resolveDrafts(
  drafts: readonly AgentDraft[],
  household: DraftHousehold,
): ResolvedDraft[] {
  const places = new Map(
    drafts.flatMap((draft) => (draft.ref && !isCalendar(draft) ? [[draft.ref, draft]] : [])),
  );
  const memberNames = household.members.map((member) => member.name).join(', ');
  return drafts.filter(isCalendar).map((draft) => {
    const {
      target,
      problems: targetProblems,
      assumed: targetAssumed,
    } = resolveTarget(draft, places, household);
    const problems = [...draft.problems, ...targetProblems];
    const member = (name: string, field: 'people' | 'cook') => {
      const match = matchMember(household.members, name);
      if (match.status === 'linked') return { id: match.id, name: match.name };
      problems.push({
        field,
        value: name,
        problem: match.status === 'ambiguous' ? 'nicht eindeutig' : 'kein Mitglied heißt so',
        fix:
          match.status === 'ambiguous'
            ? `einer von: ${match.candidates.join(', ')}`
            : `Namen genau wie in household_values: ${memberNames}`,
      });
      return undefined;
    };
    const people = [
      ...new Map(
        draft.entry.people.flatMap((name) => {
          const found = member(name, 'people');
          return found ? [[found.id, found] as const] : [];
        }),
      ).values(),
    ];
    const cook = draft.entry.cook ? member(draft.entry.cook, 'cook') : undefined;
    const named = draft.entry.slot ? matchMealSlot(household.slots, draft.entry.slot) : undefined;
    if (draft.entry.slot && !named) {
      const names = [...household.slots].sort((a, b) => a.sort - b.sort).map((slot) => slot.name);
      problems.push({
        field: 'slot',
        value: draft.entry.slot,
        problem: 'diese Tageszeit gibt es nicht',
        fix: `eine von: ${names.join(', ')}; oder null (nach Uhrzeit)`,
      });
    }
    const slot = named ?? draftSlotForTime(household.slots, draft.entry.starts_at);
    const open = target.status === 'open' || target.status === 'ambiguous' ? ['target'] : [];
    return {
      line: draft.line,
      draft,
      target,
      ...(slot ? { slot: { ...(slot.id ? { id: slot.id } : {}), name: slot.name } } : {}),
      people,
      ...(cook ? { cook } : {}),
      problems,
      open,
      assumed: [...draft.assumed, ...targetAssumed],
      ready: problems.length === 0 && open.length === 0,
    };
  });
}

const holdKey = (kind: DraftTargetKind, name: string) => `${kind}:${normalizeText(name)}`;

/**
 * Like spec 0113 (decision 3): a target that is not clear yet – several fit, a new name near an
 * existing one, a recipe that is not there – holds the card once; sent again unchanged, it stands.
 * Returns the keys that hold it; none when every one was accepted before.
 */
export function heldDrafts(
  resolved: readonly ResolvedDraft[],
  accepted: ReadonlySet<string>,
): string[] {
  const keys = resolved.flatMap(({ target }) => {
    if (target.status === 'ambiguous') return [holdKey(target.kind, target.name)];
    if (target.status === 'new' && target.similar.length > 0)
      return [holdKey(target.kind, target.name)];
    if (target.status === 'open' && target.kind === 'recipe' && target.name)
      return [holdKey(target.kind, target.name)];
    if (target.status === 'text' && target.existing) return [holdKey('text', target.text)];
    return [];
  });
  const fresh = [...new Set(keys)].filter((key) => !accepted.has(key));
  return fresh;
}

/** What the model hears per draft (concept B3): status, the row, problems, open, assumed. */
export function draftsFeedback(
  drafts: readonly AgentDraft[],
  resolved: readonly ResolvedDraft[],
): Record<string, unknown>[] {
  const byLine = new Map(resolved.map((entry) => [entry.line, entry]));
  return drafts.map((draft) => {
    if (!isCalendar(draft)) {
      const users = resolved.filter((entry) => entry.draft.entry.target?.ref === draft.ref);
      const linked = users.find((entry) => entry.target.status === 'linked');
      const similar = users[0]?.target.status === 'new' ? users[0].target.similar : [];
      return {
        draft: draft.line,
        form: draft.form,
        ref: draft.ref,
        name: createOf(draft).name,
        status: linked ? 'linked' : 'new',
        ...(linked?.target.status === 'linked' ? { id: linked.target.id } : {}),
        ...(similar.length > 0 ? { similar } : {}),
        note: linked
          ? 'gibt es schon, wird nicht neu angelegt'
          : 'wird beim Übernehmen neu angelegt',
      };
    }
    const entry = byLine.get(draft.line)!;
    const { target } = entry;
    return {
      draft: draft.line,
      form: draft.form,
      ...(target.status === 'linked'
        ? { target: target.name, status: 'linked', id: target.id }
        : target.status === 'new'
          ? {
              target: target.name,
              status: 'new',
              ...(target.ref ? { ref: target.ref } : { note: 'wird beim Übernehmen neu angelegt' }),
              ...(target.similar.length > 0 ? { similar: target.similar } : {}),
            }
          : target.status === 'ambiguous'
            ? { target: target.name, status: 'ambiguous', candidates: target.candidates }
            : target.status === 'text'
              ? {
                  target: target.text,
                  status: 'text',
                  ...(target.existing
                    ? {
                        exists: target.existing,
                        note: `gibt es als ${KIND_LABEL[target.existing.kind]}: nimm target.kind ${target.existing.kind}, name „${target.existing.name}“; Freitext nur, wenn sie es so will`,
                      }
                    : {}),
                }
              : { status: 'open' }),
      ...(draft.entry.date ? { date: draft.entry.date } : { date: 'vorgemerkt' }),
      ...(entry.slot ? { slot: entry.slot.name } : {}),
      ...(entry.people.length > 0 ? { people: entry.people.map((member) => member.name) } : {}),
      ...(entry.problems.length > 0 ? { problems: entry.problems } : {}),
      ...(entry.open.length > 0 ? { open: entry.open } : {}),
      ...(entry.assumed.length > 0 ? { assumed: entry.assumed } : {}),
    };
  });
}

/** The ids the check linked, by draft line (from resolveDrafts, or the feedback of a stored call). */
export function linkedIds(resolved: readonly ResolvedDraft[]): Map<number, string> {
  return new Map(
    resolved.flatMap((entry) =>
      entry.target.status === 'linked' ? [[entry.line, entry.target.id] as const] : [],
    ),
  );
}

/** The same from the output the model heard (`draftsFeedback`), for a chat loaded later. */
export function linkedIdsOfFeedback(feedback: unknown): Map<number, string> {
  const entries = Array.isArray(feedback) ? feedback : [];
  return new Map(
    entries.flatMap((value) => {
      const entry = record(value);
      return entry.status === 'linked' &&
        typeof entry.draft === 'number' &&
        typeof entry.id === 'string'
        ? [[entry.draft, entry.id] as const]
        : [];
    }),
  );
}

/**
 * Spec 0123, AC-012: the drafts as the card keeps them. A target's id stays only where the check
 * linked it in the chat's household; the model's own id is a hint and never reaches the app.
 */
export function linkedDrafts(
  drafts: readonly AgentDraft[],
  linked: ReadonlyMap<number, string>,
): AgentDraft[] {
  return drafts.map((draft) => {
    if (!isCalendar(draft) || !draft.entry.target) return draft;
    const { id: _hint, ...target } = draft.entry.target;
    const id = linked.get(draft.line);
    return { ...draft, entry: { ...draft.entry, target: { ...target, ...(id ? { id } : {}) } } };
  });
}

/** Spec 0123, AC-006: a working call, for the model when nothing of its call was usable. */
export const DRAFTS_EXAMPLE = {
  title: 'Bahnfahrten',
  drafts: [
    {
      form: 'activity',
      ref: 'a1',
      calendar_entry: null,
      restaurant: null,
      activity: { name: 'DB Fahrt', address: null, description: null },
    },
    {
      form: 'calendar_entry',
      ref: null,
      activity: null,
      restaurant: null,
      calendar_entry: {
        target: { kind: 'activity', name: null, id: null, ref: 'a1' },
        date: '2026-12-11',
        slot: null,
        starts_at: '07:10',
        ends_at: '11:40',
        note: 'ICE 845',
        notes: 'ab 07:12 Berlin Hbf, Gleis 7',
        people: [],
        guests: null,
        cook: null,
        repeat: null,
      },
    },
  ],
} as const;

/** A plan line of the collect card of an app without `drafts` (agent-proposals AgentAction). */
export interface LegacyPlanAction {
  kind: 'plan';
  target: DraftTargetKind;
  id?: string;
  name: string;
  address?: string;
  date?: string;
  slot?: string;
  time?: string;
  note?: string;
}

/**
 * Spec 0123, REQ-006: the drafts as plan lines for an app from before this spec – target, day,
 * Tageszeit, time and Zusatz; a new place by its name and address, as `plan` created it before.
 */
export function legacyDraftActions(drafts: readonly AgentDraft[]): LegacyPlanAction[] {
  const places = new Map(
    drafts.flatMap((draft) => (draft.ref && !isCalendar(draft) ? [[draft.ref, draft]] : [])),
  );
  return drafts.filter(isCalendar).flatMap(({ entry }) => {
    const target = entry.target;
    if (!target) return [];
    const place = target.ref ? places.get(target.ref) : undefined;
    const create = place ? createOf(place) : undefined;
    const name = (create?.name ?? target.name ?? '').slice(0, 200);
    if (!name) return [];
    const action: LegacyPlanAction = {
      kind: 'plan',
      target: target.kind,
      ...(target.id && !place ? { id: target.id } : {}),
      name,
      ...(create?.address ? { address: create.address.slice(0, 300) } : {}),
      ...(entry.date ? { date: entry.date } : {}),
      ...(entry.slot ? { slot: entry.slot } : {}),
      ...(entry.starts_at ? { time: entry.starts_at } : {}),
      ...(entry.note ? { note: entry.note } : {}),
    };
    return [action];
  });
}
