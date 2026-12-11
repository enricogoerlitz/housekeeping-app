// Generated from packages/core/src/agent-form-drafts.ts by `pnpm gen:edge` — do not edit.
import { z } from 'zod';

import { parseRhythm, RHYTHM_HINT } from './agent-rhythm.gen.ts';

// Spec 0127 "Weitere Formulare" (concept B1): the forms "Reise eintragen", "Aufgabe anlegen",
// "Dauerposten anlegen" and "Artikel anlegen" as drafts of the agent, like the calendar entry of
// spec 0123 (agent-drafts.ts). One zod model per form with the database's limits is the single
// source of the strict tool parameters, of the check field by field (field, value, problem, fix)
// and, through agent-form-seed.ts, of the window opened with the draft. Nothing here writes. Copied
// into the edge functions by `pnpm gen:edge`, so it imports nothing but zod and agent-rhythm.

export const FORM_DRAFT_FORMS = ['trip', 'chore', 'recurring', 'article'] as const;
export type FormDraftForm = (typeof FORM_DRAFT_FORMS)[number];

/** The limits of the database (supabase/migrations; foundry/src/draft-limits.test.ts compares). */
export const FORM_LIMITS = {
  /** trips_note_length */
  tripNote: 500,
  people: 20,
  person: 120,
  /** chores_title_valid */
  choreTitle: 200,
  /** chores_room_length */
  room: 80,
  who: 120,
  /** recurring_items_note_length */
  recurringNote: 200,
  amount: 60,
  /** articles_name_valid */
  articleName: 120,
  /** articles_synonyms_size: 30 names, 2000 characters together. */
  synonyms: 30,
  synonym: 60,
  /** areas_name_valid */
  area: 80,
} as const;

export const ARTICLE_DIETS = [
  'vegan',
  'vegetarian',
  'fish',
  'meat',
  'unknown',
  'non_food',
] as const;
export const SHOPPING_RULES = ['count', 'recipeAmount', 'skip'] as const;
const TRIP_KINDS = ['trip', 'holiday'] as const;

// ---------- Field helpers (shared with agent-drafts.ts) ----------

const CONTROLS = /[\u0000-\u001f\u007f-\u009f]+/g;
/** One line, no control characters, no double spaces. */
const oneLine = (value: string): string => value.replace(CONTROLS, ' ').replace(/\s+/g, ' ').trim();

const draftText = (max: number, description: string) =>
  z.string().transform(oneLine).pipe(z.string().min(1).max(max)).describe(description);

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const isIsoDate = (value: string): boolean => {
  if (!ISO_DATE.test(value)) return false;
  const date = new Date(`${value}T12:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
};
const draftDay = (description: string) => z.string().refine(isIsoDate).describe(description);
const draftTime = (description: string) =>
  z
    .string()
    .regex(/^([01]\d|2[0-3]):[0-5]\d$/)
    .describe(description);

const minutes = (value: string) => Number(value.slice(0, 2)) * 60 + Number(value.slice(3, 5));
const clock = (total: number) =>
  `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
/** On the five-minute grid of the database, down (from) or up (until). */
const snapTime = (value: string, up: boolean): string => {
  const total = minutes(value);
  const step = up ? Math.ceil(total / 5) * 5 : Math.floor(total / 5) * 5;
  return clock(Math.min(step, 23 * 60 + 55));
};

export interface DraftProblem {
  /** The model's draft (1-based) of a problem of the whole call. */
  draft?: number;
  field: string;
  value?: string;
  problem: string;
  fix: string;
}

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

/** A value as the model hears it back: long texts only by their length. */
function shownValue(value: unknown): string | undefined {
  if (value === undefined || value === null) return undefined;
  const shown = typeof value === 'string' ? oneLine(value) : JSON.stringify(value);
  return shown.length > 60 ? `${shown.length} Zeichen` : shown;
}

const record = (value: unknown): Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};

type Issue = { code: string; path: PropertyKey[]; maximum?: unknown };

/** One field that does not fit, with what is wrong and how it fits. */
function fieldProblem(
  field: string,
  raw: unknown,
  issue: Issue | undefined,
  fix: string,
  format?: string,
): DraftProblem {
  const max = issue?.code === 'too_big' ? Number(issue.maximum) : undefined;
  const textLike = max !== undefined && typeof raw === 'string';
  const length = typeof raw === 'string' ? oneLine(raw).length : 0;
  const value = textLike ? `${length} Zeichen` : shownValue(raw);
  return {
    field,
    ...(value !== undefined ? { value } : {}),
    problem: textLike
      ? `zu lang: ${length} Zeichen, höchstens ${max}`
      : max !== undefined && Array.isArray(raw)
        ? `zu viele: ${raw.length}, höchstens ${max}`
        : issue?.code === 'too_small' && typeof raw === 'string'
          ? 'leer'
          : (format ?? 'passt nicht'),
    fix,
  };
}

// ---------- The models ----------

const rhythm = (description: string) =>
  z
    .string()
    .transform(oneLine)
    .refine((value) => parseRhythm(value) !== undefined)
    .describe(description);
const month = z.int().min(1).max(12);

/** "Reise eintragen" (TripSheet). */
export const TripDraftSchema = z.strictObject({
  kind: z
    .enum(TRIP_KINDS)
    .describe('trip: Reise, ihr seid weg · holiday: Urlaub, frei, aber zu Hause'),
  from: draftDay('erster Tag JJJJ-MM-TT (Hinfahrt)'),
  to: draftDay('letzter Tag JJJJ-MM-TT (Rückfahrt); Hin- und Rückfahrt sind eine Reise'),
  people: z
    .array(draftText(FORM_LIMITS.person, 'Name eines Mitglieds'))
    .max(FORM_LIMITS.people)
    .describe(
      'wer weg ist, Namen wie in household_values (members); leer = offen, die Person wählt im Dialog',
    ),
  note: draftText(
    FORM_LIMITS.tripNote,
    `Notiz, steht im Kalender, z. B. das Ziel „Rom“; höchstens ${FORM_LIMITS.tripNote} Zeichen; sonst null`,
  ).optional(),
  planning: z.boolean().describe('true = Entwurf, noch in Planung; sonst null').optional(),
});
export type TripDraftValues = z.output<typeof TripDraftSchema>;

/** "Aufgabe anlegen" (NewChoreSheet). */
export const ChoreDraftSchema = z.strictObject({
  title: draftText(FORM_LIMITS.choreTitle, 'Titel der Aufgabe, z. B. „Fenster putzen“'),
  room: draftText(FORM_LIMITS.room, 'Raum, z. B. „Küche“; sonst null').optional(),
  rhythm: rhythm(
    `Rhythmus: ${RHYTHM_HINT}; „alle n Wochen“ immer mit Wochentag, ohne festen Tag „alle n Tage“; null = wöchentlich, den Tag wählt die Person`,
  ).optional(),
  who: draftText(
    FORM_LIMITS.who,
    'wer es macht: ein Name aus household_values (members), „abwechselnd“ (alle), „zusammen“ oder „egal wer“; null = abwechselnd',
  ).optional(),
  effort: z.int().min(1).max(3).describe('Aufwand 1 bis 3; null = 1').optional(),
  next_due: draftDay('nächstes Mal JJJJ-MM-TT; null = nach dem Rhythmus ab heute').optional(),
  due_time: draftTime('Uhrzeit HH:MM in 5-Minuten-Schritten; sonst null').optional(),
  season: z
    .strictObject({
      from: month.describe('erster Monat 1–12'),
      to: month.describe('letzter Monat 1–12, auch über den Jahreswechsel'),
    })
    .describe('nur zu dieser Zeit im Jahr; null = ganzjährig')
    .optional(),
});
export type ChoreDraftValues = z.output<typeof ChoreDraftSchema>;

/** "Dauerposten anlegen" (RecurringSheet). */
export const RecurringDraftSchema = z.strictObject({
  article: draftText(
    FORM_LIMITS.articleName,
    'Artikel, Name wie in den Daten (die App sucht ihn) oder ein neuer',
  ),
  amount: draftText(FORM_LIMITS.amount, 'Menge wie „2“ oder „500 g“; null = 1').optional(),
  note: draftText(
    FORM_LIMITS.recurringNote,
    'Zusatz wie auf der Liste, z. B. „laktosefrei“; sonst null',
  ).optional(),
  rhythm: rhythm(
    'nur „wöchentlich Sa“, „alle 2 Wochen Mo, Do“ oder „monatlich am 1.“ (immer mit Tag)',
  ),
});
export type RecurringDraftValues = z.output<typeof RecurringDraftSchema>;

/** "Artikel anlegen" (NewArticleSheet, then "Artikel bearbeiten"). */
export const ArticleDraftSchema = z.strictObject({
  name: draftText(FORM_LIMITS.articleName, 'Name des Artikels, z. B. „Tahini“'),
  area: draftText(
    FORM_LIMITS.area,
    'Bereich, Name genau wie in household_values (areas); sonst null',
  ).optional(),
  diet: z
    .enum(ARTICLE_DIETS)
    .describe(
      'vegan, vegetarian, fish, meat, unknown oder non_food (kein Lebensmittel); sonst null',
    )
    .optional(),
  synonyms: z
    .array(draftText(FORM_LIMITS.synonym, 'ein anderer Name'))
    .max(FORM_LIMITS.synonyms)
    .describe(
      `andere Namen, unter denen man ihn sucht, höchstens ${FORM_LIMITS.synonyms}; sonst leer`,
    ),
  pantry: z.boolean().describe('true = Vorrat (hat man meist da); sonst null').optional(),
  shopping_rule: z
    .enum(SHOPPING_RULES)
    .describe(
      'Einkaufsregel: count Anzahl, recipeAmount Menge des Rezepts, skip nie auf die Liste; sonst null',
    )
    .optional(),
});
export type ArticleDraftValues = z.output<typeof ArticleDraftSchema>;

const FORM_DRAFT_SCHEMAS = {
  trip: TripDraftSchema,
  chore: ChoreDraftSchema,
  recurring: RecurringDraftSchema,
  article: ArticleDraftSchema,
} as const;

export interface FormDraftValues {
  trip: Partial<TripDraftValues>;
  chore: Partial<ChoreDraftValues>;
  recurring: Partial<RecurringDraftValues>;
  article: Partial<ArticleDraftValues>;
}

// ---------- The check ----------

const FIX: Record<FormDraftForm, Record<string, string>> = {
  trip: {
    kind: 'trip (Reise) oder holiday (Urlaub)',
    from: 'Tag als JJJJ-MM-TT',
    to: 'Tag als JJJJ-MM-TT',
    people: 'Namen wie in household_values (members), höchstens 20',
    note: `Kürz die Notiz aufs Wichtigste (höchstens ${FORM_LIMITS.tripNote} Zeichen)`,
    planning: 'true oder null',
  },
  chore: {
    title: `kürzer, höchstens ${FORM_LIMITS.choreTitle} Zeichen`,
    room: `kürzer, höchstens ${FORM_LIMITS.room} Zeichen`,
    rhythm: RHYTHM_HINT,
    who: 'ein Name aus household_values (members), „abwechselnd“, „zusammen“ oder „egal wer“',
    effort: '1, 2 oder 3',
    next_due: 'Tag als JJJJ-MM-TT oder null',
    due_time: 'HH:MM oder null',
    season: 'from und to je ein Monat 1–12, oder null',
  },
  recurring: {
    article: `Name des Artikels, höchstens ${FORM_LIMITS.articleName} Zeichen`,
    amount: 'Menge wie „2“ oder „500 g“, oder null',
    note: `kürzer, höchstens ${FORM_LIMITS.recurringNote} Zeichen`,
    rhythm: '„wöchentlich Sa“, „alle 2 Wochen Mo, Do“ oder „monatlich am 1.“',
  },
  article: {
    name: `Name, höchstens ${FORM_LIMITS.articleName} Zeichen`,
    area: 'Bereich genau wie in household_values (areas), oder null',
    diet: ARTICLE_DIETS.join(', '),
    synonyms: `höchstens ${FORM_LIMITS.synonyms} Namen mit je ${FORM_LIMITS.synonym} Zeichen`,
    pantry: 'true, false oder null',
    shopping_rule: SHOPPING_RULES.join(', '),
  },
};

const FORMAT: Record<string, string> = {
  from: 'kein Tag wie 2027-03-03',
  to: 'kein Tag wie 2027-03-07',
  next_due: 'kein Tag wie 2027-03-03',
  due_time: 'keine Uhrzeit wie 18:30',
  rhythm: 'diesen Rhythmus versteht die App nicht',
  kind: 'diese Art gibt es nicht',
  diet: 'diese Ernährung gibt es nicht',
  shopping_rule: 'diese Einkaufsregel gibt es nicht',
};

/** Fields a draft cannot be without (the model hears "fehlt"). */
const REQUIRED: Record<FormDraftForm, readonly string[]> = {
  trip: ['kind', 'from', 'to'],
  chore: ['title'],
  recurring: ['article', 'rhythm'],
  article: ['name'],
};

/** Lists start empty when the model leaves them out. */
const LISTS: Record<FormDraftForm, readonly string[]> = {
  trip: ['people'],
  chore: [],
  recurring: [],
  article: ['synonyms'],
};

/**
 * One draft field by field (spec 0127, REQ-001): what fits stays, every other field is a problem;
 * a draft with problems is still shown (concept B3), the person fixes it in the window.
 */
export function checkFormDraft<F extends FormDraftForm>(
  form: F,
  raw: unknown,
): { values: FormDraftValues[F]; problems: DraftProblem[]; assumed: string[] } {
  const input = record(dropNulls(record(raw)));
  const shape = FORM_DRAFT_SCHEMAS[form].shape as Record<string, z.ZodType>;
  const values: Record<string, unknown> = {};
  const problems: DraftProblem[] = [];
  const assumed: string[] = [];
  for (const [key, schema] of Object.entries(shape)) {
    if (input[key] === undefined) {
      if (LISTS[form].includes(key)) values[key] = [];
      else if (REQUIRED[form].includes(key))
        problems.push({
          field: key,
          problem: 'fehlt',
          fix: FIX[form][key] ?? 'siehe Beschreibung',
        });
      continue;
    }
    const parsed = schema.safeParse(input[key]);
    if (parsed.success) values[key] = parsed.data;
    else {
      if (LISTS[form].includes(key)) values[key] = [];
      problems.push(
        fieldProblem(
          key,
          input[key],
          parsed.error.issues[0] as Issue | undefined,
          FIX[form][key] ?? 'siehe Beschreibung',
          FORMAT[key],
        ),
      );
    }
  }
  const drop = (field: string, problem: string, fix: string) => {
    const value = shownValue(values[field]);
    problems.push({ field, ...(value !== undefined ? { value } : {}), problem, fix });
    delete values[field];
  };
  if (form === 'trip' && typeof values.from === 'string' && typeof values.to === 'string')
    if (values.to < values.from) drop('to', 'liegt vor dem ersten Tag', 'to am oder nach from');
  if (form === 'chore' && typeof values.due_time === 'string') {
    const snapped = snapTime(values.due_time, false);
    if (snapped !== values.due_time) {
      assumed.push(
        `due_time: ${values.due_time} → ${snapped} (die App speichert 5-Minuten-Schritte)`,
      );
      values.due_time = snapped;
    }
  }
  if (form === 'recurring' && typeof values.rhythm === 'string') {
    const rule = parseRhythm(values.rhythm);
    if (rule?.type !== 'weekly' && rule?.type !== 'monthly')
      drop('rhythm', 'nur wöchentlich oder monatlich', FIX.recurring.rhythm!);
  }
  return { values: values as FormDraftValues[F], problems, assumed };
}

/** "Wer macht es" of a chore draft in the form's words; no name = "abwechselnd" (the form's default). */
export type ChoreWho =
  | { type: 'fixed'; name: string }
  | { type: 'rotating' }
  | { type: 'anyone' }
  | { type: 'together' };

export function choreWho(value: string | undefined): ChoreWho {
  const text = value?.trim() ?? '';
  if (!text || /^abwechselnd\b/i.test(text)) return { type: 'rotating' };
  if (/^zusammen$/i.test(text)) return { type: 'together' };
  if (/^(egal wer|egal|jede[rs]?)$/i.test(text)) return { type: 'anyone' };
  return { type: 'fixed', name: text };
}
