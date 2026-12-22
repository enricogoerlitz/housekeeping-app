// Generated from packages/core/src/agent-proposals.ts by `pnpm gen:edge` — do not edit.
import { z } from 'zod';

import {
  AgentFieldChangeSchema,
  type AgentProblem,
  CHANGE_ENTITIES,
  CHANGE_LIMITS,
  CHANGE_PARAMETERS,
  changeProblems,
  parseChangeEntries,
  type RefusedChange,
} from './agent-changes.gen.ts';
import { draftsParameters } from './agent-drafts.gen.ts';
import { parseRhythm } from './agent-rhythm.gen.ts';
import { matchTarget, type TargetMatch, type TargetRow } from './agent-target.gen.ts';
import { matchMealSlot } from './meal-slot-match.gen.ts';
import { normalizeText } from './text.gen.ts';

// Spec 0067 "Housekeeping-Agent", step B (REQ-009 – REQ-012): the tools through which the agent
// proposes instead of writing. `propose_actions` lists changes the app shows as a collect card and
// applies only after the person confirmed, each through the app's own command (agent-apply.ts);
// `draft_recipe` makes a recipe draft through the draft pipeline of ai-recipe-draft; `make_image`
// asks the app for one AI photo and `show_images` shows Google images to pick from. Everything the
// model sends is untrusted: every field is checked on its own, an entry that fails drops out, and a
// delete is only kept when the person's own message asks for it (AC-020). Copied into the edge
// functions by `pnpm gen:edge`, so it imports nothing but zod and other copies (agent-changes.ts,
// agent-drafts.ts, agent-rhythm.ts). Spec 0123: appointments are drafts of `propose_drafts`; a
// `plan` line exists only in chats stored before it and for an app from before it.

export const AGENT_PROPOSAL_TOOLS = [
  'propose_actions',
  'propose_changes',
  'propose_drafts',
  'draft_recipe',
  'make_image',
  'show_images',
  'show_entities',
  'change_recipe',
  'fill_week',
  'look_at_photos',
  'read_page',
] as const;
export type AgentProposalTool = (typeof AGENT_PROPOSAL_TOOLS)[number];

/**
 * What the agent lists with `propose_actions`; every other change is `propose_changes`, an
 * appointment is `propose_drafts` (spec 0123).
 */
const MODEL_ACTION_KINDS = [
  'add_to_list',
  'chore_done',
  'work_out',
  'remove_from_list',
  'remove_plan_entry',
  'delete_recurring',
  'delete_collection',
] as const;

/**
 * All kinds a card may hold. `create_restaurant` to `set_remembered` are from before spec 0069
 * (REQ-006): still in stored chats, and what an older app gets instead (legacyProposal).
 */
export const AGENT_ACTION_KINDS = [
  'add_to_list',
  'chore_done',
  'plan',
  'change_entry',
  'create_entry',
  'create_restaurant',
  'create_activity',
  'set_favorite',
  'set_servings',
  'add_recurring',
  'set_remembered',
  'work_out',
  'remove_from_list',
  'remove_plan_entry',
  'delete_recurring',
  'delete_collection',
] as const;
export type AgentActionKind = (typeof AGENT_ACTION_KINDS)[number];

/** Deletes: never applied with the others, each confirmed on its own (REQ-009, AC-020). */
export const AGENT_DELETE_KINDS = [
  'remove_from_list',
  'remove_plan_entry',
  'delete_recurring',
  'delete_collection',
] as const satisfies readonly AgentActionKind[];

export const AGENT_ACTION_TARGETS = ['recipe', 'restaurant', 'activity', 'text'] as const;
export const AGENT_IMAGE_SUBJECTS = ['recipe', 'restaurant', 'activity', 'draft'] as const;
/** Preview 28.11.: the household's own entries the agent can show as cards. */
export const AGENT_ENTITY_KINDS = ['recipe', 'collection', 'restaurant', 'activity'] as const;
export type AgentEntityKind = (typeof AGENT_ENTITY_KINDS)[number];
/** The lists whose hits `show_entities` can show whole (spec 0069, AC-012). */
export const AGENT_LIST_SOURCES = ['list_recipes', 'list_restaurants', 'list_activities'] as const;
export type AgentListSource = (typeof AGENT_LIST_SOURCES)[number];
export type AgentImageSubject = (typeof AGENT_IMAGE_SUBJECTS)[number];

export const AGENT_PROPOSAL_LIMITS = {
  /** Entries of one `propose_actions` (REQ-013: at most 20 per pass). */
  actions: 20,
  /** Entries of one card: `propose_changes` lists a mass change whole (spec 0069, AC-028). */
  cardActions: CHANGE_LIMITS.entries,
  /** Photos of one message a draft can name (AGENT_LIMITS.attachments). */
  draftPhotos: 10,
  /** Links of one draft, as in "Mit KI ausfüllen". */
  links: 3,
  /** Characters of page text the agent read with its web search and hands to the draft. */
  pageText: 20_000,
  /** Google images of one row. */
  images: 8,
  prompt: 1000,
  query: 200,
  /** Own entries of one card row; it shows the first ones and "Mehr zeigen" (spec 0069, AC-012). */
  entities: 200,
  /** Entries a row may have in an app from before spec 0069, REQ-008. */
  legacyEntities: 12,
  /** Characters of a change wish ("vegetarische Variante"). */
  wish: 300,
  /** Photos the agent may look at in one call (REQ-013: only on request, each costs). */
  photos: 6,
  /**
   * Days of one "Füll die Woche" (REQ-014): one week, like "Was kochen wir?" — the distribution
   * of spec 0063 tries every assignment and grows too slow beyond that.
   */
  weekDays: 7,
} as const;

export const isDeleteKind = (kind: AgentActionKind): boolean =>
  (AGENT_DELETE_KINDS as readonly string[]).includes(kind);

const CONTROLS = /[\u0000-\u001f\u007f-\u009f]+/g;
const oneLine = (value: string) => value.replace(CONTROLS, ' ').replace(/\s+/g, ' ').trim();
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const isIsoDate = (value: string) => {
  if (!ISO_DATE.test(value)) return false;
  const date = new Date(`${value}T12:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
};
const text = (max: number) => z.string().transform(oneLine).pipe(z.string().min(1).max(max));

/** One proposed change as the app keeps and shows it. */
export const AgentActionSchema = z.strictObject({
  kind: z.enum(AGENT_ACTION_KINDS),
  /** What a plan entry or a favourite is about. */
  target: z.enum(AGENT_ACTION_TARGETS).optional(),
  /** The id the agent read, a hint only: the app checks it against its own data. */
  id: z.uuid().optional(),
  /**
   * The thing in words: "2 Milch" for the list, the chore's or recipe's title, a place's name, the
   * text of a plan entry. The app finds the row by it when there is no id.
   */
  name: text(200),
  date: z.string().refine(isIsoDate).optional(),
  /** The household's Tageszeit by name ("Abend"); `matchMealSlot` finds it. */
  slot: text(60).optional(),
  time: z
    .string()
    .regex(/^([01]\d|2[0-3]):[0-5]\d$/)
    .optional(),
  address: text(300).optional(),
  note: text(200).optional(),
  servings: z.int().min(1).max(100).optional(),
  favorite: z.boolean().optional(),
  /** Dauerposten: ISO weekday 1 (Montag) … 7 and every how many weeks. */
  weekday: z.int().min(1).max(7).optional(),
  everyWeeks: z.int().min(1).max(52).optional(),
  /** Spec 0069, REQ-006: `change_entry` and `create_entry` – which kind and which fields. */
  entity: z.enum(CHANGE_ENTITIES).optional(),
  /** Spec 0165, decision 8: a collection takes more fields than the others (changeFieldLimit). */
  fields: z.array(AgentFieldChangeSchema).max(CHANGE_LIMITS.collectionFields).optional(),
});
export type AgentAction = z.infer<typeof AgentActionSchema>;

export const AgentProposalSchema = z.strictObject({
  /** The function call it came from: one card per call. */
  id: z.string().min(1).max(200),
  title: z.string().max(60).optional(),
  actions: z.array(AgentActionSchema).max(AGENT_PROPOSAL_LIMITS.cardActions),
  /** REQ-013, AC-023: more entries are left to check; the card offers "Weitere prüfen". */
  more: z.literal(true).optional(),
});
export type AgentProposal = z.infer<typeof AgentProposalSchema>;

// ---------- Tool parameters (the YAML carries exactly these, foundry/src/run.test.ts) ----------

const nullable = (type: string, description: string, extra: Record<string, unknown> = {}) => ({
  type: [type, 'null'],
  description,
  ...extra,
});

/** Spec 0124, decision 2: what one recipe draft's order may hold. */
export const DRAFT_ORDER_LIMITS = {
  dish: 300,
  components: 8,
  /** The draft has at most 6 variants, the standard among them. */
  variants: 4,
  constraints: 12,
  /** Characters of one constraint or of the content of a component or variant. */
  text: 300,
  name: 60,
  recipes: 5,
} as const;

/** A component or a variant of a recipe draft's order (spec 0124). */
const PART_JSON = {
  type: 'object',
  additionalProperties: false,
  required: ['name', 'content'],
  properties: {
    name: { type: 'string', description: 'kurzer Name, z. B. „Basis“, „Belag“, „Mit Prosciutto“' },
    content: {
      type: 'string',
      description: 'was dazugehört, in den Worten des Chats',
    },
  },
};

const ACTION_JSON = {
  type: 'object',
  additionalProperties: false,
  required: ['kind', 'target', 'id', 'name', 'date'],
  properties: {
    kind: {
      type: 'string',
      enum: [...MODEL_ACTION_KINDS],
      description:
        'add_to_list: auf die Einkaufsliste · chore_done: Aufgabe erledigt · work_out: unfertiges Rezept mit KI ausarbeiten · remove_from_list / remove_plan_entry / delete_recurring: löschen, nur auf ausdrücklichen Wunsch · delete_collection: eine Sammlung löschen (ihre Rezepte bleiben), nur auf ausdrücklichen Wunsch. Termine schlägst du mit propose_drafts vor.',
    },
    target: {
      type: ['string', 'null'],
      enum: [...AGENT_ACTION_TARGETS, null],
      description: 'bei work_out: recipe; bei remove_plan_entry: worum es geht',
    },
    id: nullable('string', 'die id aus einem Werkzeug-Ergebnis, sonst null'),
    name: {
      type: 'string',
      description:
        'Liste: Menge und Artikel wie getippt („2 Milch“, „500 g Möhren“); sonst Titel oder Name genau wie in den Daten',
    },
    date: nullable('string', 'Tag JJJJ-MM-TT des Eintrags (remove_plan_entry), sonst null'),
  },
} as const;

const PARAMETERS: Record<AgentProposalTool, Record<string, unknown>> = {
  propose_actions: {
    type: 'object',
    additionalProperties: false,
    required: ['title', 'actions', 'more'],
    properties: {
      title: nullable('string', 'kurzer Titel der Karte, z. B. „Für heute“'),
      actions: {
        type: 'array',
        description: `höchstens ${AGENT_PROPOSAL_LIMITS.actions} Einträge`,
        items: ACTION_JSON,
      },
      more: nullable(
        'boolean',
        'Massenbearbeitung: true, wenn noch ungeprüfte Einträge übrig sind (die Karte zeigt „Weitere prüfen“)',
      ),
    },
  },
  propose_changes: CHANGE_PARAMETERS,
  propose_drafts: draftsParameters(),
  change_recipe: {
    type: 'object',
    additionalProperties: false,
    required: ['id', 'name', 'wish'],
    properties: {
      id: nullable('string', 'die id des Rezepts aus einem Werkzeug-Ergebnis'),
      name: { type: 'string', description: 'Titel des Rezepts genau wie in den Daten' },
      wish: {
        type: 'string',
        description: 'die Änderung in den Worten der Person, z. B. „vegetarische Variante“',
      },
    },
  },
  fill_week: {
    type: 'object',
    additionalProperties: false,
    required: ['from', 'to', 'slot', 'vegetarian', 'quick_days', 'guest_days', 'skip_days'],
    properties: {
      from: { type: 'string', description: 'erster Tag JJJJ-MM-TT' },
      to: {
        type: 'string',
        description: `letzter Tag JJJJ-MM-TT, höchstens ${AGENT_PROPOSAL_LIMITS.weekDays} Tage`,
      },
      slot: nullable('string', 'Tageszeit genau wie im Kontext; null = die letzte (meist Abend)'),
      vegetarian: nullable('integer', 'mindestens so viele vegetarische Gerichte', {
        minimum: 0,
        maximum: AGENT_PROPOSAL_LIMITS.weekDays,
      }),
      quick_days: {
        type: 'array',
        items: { type: 'string' },
        description: 'Tage mit wenig Zeit (JJJJ-MM-TT)',
      },
      guest_days: {
        type: 'array',
        description: 'Tage mit Gästen',
        items: {
          type: 'object',
          additionalProperties: false,
          required: ['date', 'count'],
          properties: {
            date: { type: 'string', description: 'JJJJ-MM-TT' },
            count: { type: 'integer', description: 'wie viele Gäste', minimum: 1, maximum: 30 },
          },
        },
      },
      skip_days: {
        type: 'array',
        items: { type: 'string' },
        description: 'Tage, die frei bleiben sollen (JJJJ-MM-TT)',
      },
    },
  },
  read_page: {
    type: 'object',
    additionalProperties: false,
    required: ['url'],
    properties: {
      url: {
        type: 'string',
        description: 'ein Link der Person oder ein Treffer der Websuche, genau wie dort (https)',
      },
    },
  },
  look_at_photos: {
    type: 'object',
    additionalProperties: false,
    required: ['kind', 'ids'],
    properties: {
      kind: { type: 'string', enum: ['recipe', 'restaurant', 'activity'] },
      ids: {
        type: 'array',
        items: { type: 'string' },
        description: `höchstens ${AGENT_PROPOSAL_LIMITS.photos} ids aus einem Werkzeug-Ergebnis`,
      },
    },
  },
  draft_recipe: {
    type: 'object',
    additionalProperties: false,
    required: [
      'dish',
      'components',
      'variants',
      'constraints',
      'use_recipes',
      'photos',
      'links',
      'page_text',
      'page_url',
      'refine',
      'check_existing',
      'dish_photos',
      'image',
    ],
    properties: {
      dish: {
        type: 'string',
        description: `das Gericht in einem Satz, z. B. „Focaccia als vollwertiges Gericht mit Belag und Beilagen“; bei Fotos oder Links der Name des Rezepts, wenn du ihn kennst, sonst leer; höchstens ${DRAFT_ORDER_LIMITS.dish} Zeichen`,
      },
      components: {
        type: 'array',
        items: PART_JSON,
        description: `Bestandteile des Gerichts (Basis, Belag, Soße, Beilage …; nie eine Variante), wie im Chat vereinbart, höchstens ${DRAFT_ORDER_LIMITS.components}; leer bei einem einfachen Gericht`,
      },
      variants: {
        type: 'array',
        items: PART_JSON,
        description: `Varianten, die man getrennt kocht (z. B. „Mit Prosciutto“), höchstens ${DRAFT_ORDER_LIMITS.variants}; Beilagen sind Bestandteile, keine Varianten`,
      },
      constraints: {
        type: 'array',
        items: { type: 'string' },
        description: `alle im Chat vereinbarten Vorgaben, je eine kurz und eindeutig („Teig nur mit Mehl, Wasser, Salz, Hefe, Olivenöl“, „ohne Koriander“, „für 2 Personen“, Namenszusatz, Schlagwort), auch aus früheren Nachrichten, höchstens ${DRAFT_ORDER_LIMITS.constraints}`,
      },
      use_recipes: {
        type: 'array',
        items: { type: 'string' },
        description: `ids von Rezepten des Haushalts (aus list_recipes, search_household oder get_details), die der Entwurf genau so übernimmt; das Werkzeug liest sie selbst; höchstens ${DRAFT_ORDER_LIMITS.recipes}`,
      },
      photos: {
        type: 'array',
        items: { type: 'integer', minimum: 1, maximum: AGENT_PROPOSAL_LIMITS.draftPhotos },
        description:
          'Nummern der Fotos dieser Nachricht (ab 1, in ihrer Reihenfolge), auf denen genau dieses Rezept steht, höchstens 4; sonst leer',
      },
      links: {
        type: 'array',
        items: { type: 'string' },
        description: `bis zu ${AGENT_PROPOSAL_LIMITS.links} Links der Person (TikTok, YouTube, Rezeptseiten)`,
      },
      page_text: nullable(
        'string',
        'ein Rezepttext, den du selbst gelesen hast: von einer Seite per Websuche, wenn ihr Link nicht lesbar war (mit page_url), oder abgeschrieben von Fotos einer früheren Nachricht (page_url null)',
      ),
      page_url: nullable('string', 'die Seite zu page_text; null bei abgeschriebenen Fotos'),
      refine: nullable(
        'string',
        'Titel des Entwurfs dieses Chats, den der Wunsch ändert; sonst null',
      ),
      check_existing: {
        type: 'boolean',
        description: 'false, wenn die Person sagt, du sollst nicht prüfen, ob es das Rezept gibt',
      },
      dish_photos: {
        type: 'array',
        items: { type: 'integer', minimum: 1, maximum: AGENT_PROPOSAL_LIMITS.draftPhotos },
        description:
          'Nummern der Fotos, auf denen das fertige Gericht abgebildet ist; eine Seite nur mit Text gehört nicht dazu',
      },
      image: nullable(
        'integer',
        'Rezeptbild, nur wenn die Person eins will: 0 = aus der Beschreibung, sonst die Nummer aus dish_photos, die als Vorlage dient; null = kein Bild',
        { minimum: 0, maximum: AGENT_PROPOSAL_LIMITS.draftPhotos },
      ),
    },
  },
  make_image: {
    type: 'object',
    additionalProperties: false,
    required: ['prompt', 'for', 'name'],
    properties: {
      prompt: {
        type: 'string',
        description: 'englische Beschreibung des Fotos (ohne Text, ohne Personen)',
      },
      for: { type: 'string', enum: [...AGENT_IMAGE_SUBJECTS], description: 'wofür das Foto ist' },
      name: nullable('string', 'Titel oder Name des Eintrags; bei draft null'),
    },
  },
  show_entities: {
    type: 'object',
    additionalProperties: false,
    required: ['title', 'all_from', 'items'],
    properties: {
      title: nullable('string', 'kurzer Titel, z. B. „Eure Sammlungen“'),
      all_from: {
        type: ['string', 'null'],
        enum: [...AGENT_LIST_SOURCES, null],
        description:
          'alle Treffer deines letzten Aufrufs dieses Werkzeugs mit seinen Filtern, auch die nicht gelesenen Seiten; items bleibt dann leer',
      },
      items: {
        type: 'array',
        description:
          'einzelne eigene Einträge mit ihrer id aus einem Werkzeug-Ergebnis, sonst leer',
        items: {
          type: 'object',
          additionalProperties: false,
          required: ['kind', 'id', 'variant'],
          properties: {
            kind: { type: 'string', enum: [...AGENT_ENTITY_KINDS] },
            id: { type: 'string', description: 'die id aus dem Werkzeug-Ergebnis' },
            variant: nullable(
              'string',
              'nur bei einem Rezept in einer bestimmten Variante: ihr Name (aus variant_diets), sonst null',
            ),
          },
        },
      },
    },
  },
  show_images: {
    type: 'object',
    additionalProperties: false,
    required: ['query', 'for', 'name'],
    properties: {
      query: { type: 'string', description: 'Google-Bildersuche, kurz, ohne Haushaltsdaten' },
      for: { type: 'string', enum: [...AGENT_IMAGE_SUBJECTS], description: 'wofür das Foto ist' },
      name: nullable('string', 'Titel oder Name des Eintrags; bei draft null'),
    },
  },
};

/** The JSON schema of a proposal tool as foundry/agents/household-agent.yaml must carry it. */
export function agentProposalParameters(name: AgentProposalTool): Record<string, unknown> {
  return PARAMETERS[name];
}

export const isProposalTool = (name: string): name is AgentProposalTool =>
  (AGENT_PROPOSAL_TOOLS as readonly string[]).includes(name);

// ---------- Parsing what the model sent ----------

function json(raw: string): unknown {
  try {
    return JSON.parse(raw || '{}');
  } catch {
    return undefined;
  }
}

const record = (value: unknown): Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};

/** null and "" are "not set": the model's strict mode sends every key. */
const given = (value: unknown) => (value === null || value === '' ? undefined : value);

/**
 * „lösch“, „entferne“, „streich“, „weg“, „raus“, „runter“ as words of their own: not „ablöschen“,
 * „bestreichen“, „Streichkäse“, „2 km entfernt“ or „darunter“.
 */
const DELETE_WISH =
  /(?<!ab|abge)(?:lösch|loesch)|(?<!\p{L})(?:entfern(?:en?|st)?|entfernt werden|(?:raus|weg|durch)?streich(?:en?|st)?|(?:he)?runter|weg|raus|(?:raus|weg|runter)(?:nehmen|schmei(?:ß|ss)en|werfen))(?!\p{L})|nicht mehr auf die liste/iu;
/** Where the agent can delete: list, plan, recurring items, collections. A recipe's step names none of them. */
const DELETE_PLACE =
  /liste|plan|termin|eintr[aä]g|posten|sammlung|woche|mittwoch|(?:mon|diens|donners|frei|sams|sonn)tag/iu;
/** Longer than this and a part of the message is probably pasted (up to 300,000 characters). */
const TYPED_CHARS = 300;

/**
 * AC-020: a delete only when the person's own message asks for one. Text from pages, TikTok or the
 * household's data never reaches here, but she may have pasted some: of a long message only its
 * first and last line count, and there only a sentence that also names where to delete.
 * A first line that ends in „:“ hands over everything after it. What stays possible (a sentence
 * hidden right at the edge of a pasted text) only shows a delete nobody has ticked.
 */
export function deleteWished(message: string): boolean {
  const text = message.trim();
  if (text.length <= TYPED_CHARS) return DELETE_WISH.test(text);
  const lines = text.split('\n').map((line) => line.trim());
  const first = lines[0] ?? '';
  const edges = [first.slice(0, TYPED_CHARS)];
  if (!first.endsWith(':')) edges.push((lines.at(-1) ?? '').slice(-TYPED_CHARS));
  return edges
    .flatMap((edge) => edge.split(/[.!?:;]\s/))
    .some((sentence) => DELETE_WISH.test(sentence) && DELETE_PLACE.test(sentence));
}

const NEEDS: Partial<Record<AgentActionKind, (action: AgentAction) => boolean>> = {
  plan: (action) => action.target !== undefined,
  set_favorite: (action) => action.target === 'restaurant' || action.target === 'activity',
  set_remembered: (action) => action.favorite !== undefined,
  set_servings: (action) => action.servings !== undefined,
  add_recurring: (action) => action.weekday !== undefined,
  remove_plan_entry: (action) => action.date !== undefined,
  // Only parseChangeProposal makes these, with their fields checked.
  change_entry: () => false,
  create_entry: () => false,
};

/**
 * The arguments of `propose_actions`: each entry checked on its own (one that fails drops out), at
 * most 20, deletes only with `deletesAllowed` (deleteWished of the person's message, AC-020).
 */
/**
 * Spec 0069, AC-086: plan lines with a Tageszeit the household does not have (not even as an
 * obvious synonym) refuse the whole card; the model hears the valid names and sends it again.
 * Without known Tageszeiten nothing is refused: the app shows the reason in the line.
 */
export function slotRefusal(
  actions: readonly Pick<AgentAction, 'kind' | 'slot'>[],
  slots: readonly { name: string; sort: number }[],
): { error: 'unknown_slot'; unknown: string[]; slots: string[]; hint: string } | undefined {
  if (slots.length === 0) return undefined;
  const unknown = [
    ...new Set(
      actions.flatMap((action) =>
        action.kind === 'plan' && action.slot && !matchMealSlot(slots, action.slot)
          ? [action.slot]
          : [],
      ),
    ),
  ];
  if (unknown.length === 0) return undefined;
  return {
    error: 'unknown_slot',
    unknown,
    slots: [...slots].sort((a, b) => a.sort - b.sort).map((slot) => slot.name),
    hint: 'Diese Tageszeiten gibt es nicht. Schick die Karte noch einmal, mit slot genau so wie in „slots“ (oder null).',
  };
}

/** Spec 0113, REQ-001: the model's name of a field of `propose_actions`. */
const MODEL_FIELD: Record<string, string> = { everyWeeks: 'every_weeks' };

/** How a field of `propose_actions` fits, in the model's words (spec 0113, REQ-001). */
const ACTION_FIX: Record<string, string> = {
  kind: `eins von: ${MODEL_ACTION_KINDS.join(', ')}`,
  target: 'recipe, restaurant, activity oder text',
  name: 'Titel oder Name genau wie in den Daten, höchstens 200 Zeichen',
  date: 'Tag als JJJJ-MM-TT, null = vorgemerkt',
  slot: 'Tageszeit genau wie im Kontext unter „Tageszeiten des Haushalts“, oder null',
  time: 'Uhrzeit als HH:MM, oder null',
  address: 'Adresse aus einer Quelle, höchstens 300 Zeichen',
  note: 'Kürz den Zusatz aufs Wichtigste, höchstens 200 Zeichen; Einzelheiten nennst du im Text.',
};

const ACTION_FORMAT: Record<string, string> = {
  date: 'kein Tag wie 2026-12-14',
  time: 'keine Uhrzeit wie 18:30',
  kind: 'diese Art gibt es nicht',
  target: 'dieses Ziel gibt es nicht',
};

/** A value as the model hears it back: long texts only by their length. */
function shownValue(value: unknown): string | undefined {
  if (value === undefined) return undefined;
  const text = typeof value === 'string' ? oneLine(value) : JSON.stringify(value);
  return text.length > 60 ? `${text.length} Zeichen` : text;
}

/** Why an entry of `propose_actions` dropped out, field by field. */
function actionProblems(
  candidate: Record<string, unknown>,
  issues: readonly { code: string; path: PropertyKey[]; maximum?: unknown }[],
  line: number,
): AgentProblem[] {
  const name = typeof candidate.name === 'string' ? oneLine(candidate.name).slice(0, 200) : '';
  const seen = new Set<string>();
  return issues.flatMap((issue) => {
    const key = String(issue.path[0] ?? 'actions');
    if (seen.has(key)) return [];
    seen.add(key);
    const raw = candidate[key];
    const max = issue.code === 'too_big' ? Number(issue.maximum) : undefined;
    const length = typeof raw === 'string' ? oneLine(raw).length : 0;
    const value = max !== undefined ? `${length} Zeichen` : shownValue(raw);
    return [
      {
        line,
        ...(name ? { name } : {}),
        field: MODEL_FIELD[key] ?? key,
        ...(value !== undefined ? { value } : {}),
        problem:
          max !== undefined
            ? `zu lang: ${length} Zeichen, höchstens ${max}`
            : issue.code === 'too_small'
              ? 'leer'
              : (ACTION_FORMAT[key] ?? 'passt nicht'),
        fix: ACTION_FIX[key] ?? (max !== undefined ? `höchstens ${max}` : 'siehe Beschreibung'),
      },
    ];
  });
}

/** A kind's needed field that is missing (NEEDS), in the model's words. */
const MISSING: Partial<Record<AgentActionKind, { field: string; fix: string }>> = {
  plan: { field: 'target', fix: 'recipe, restaurant, activity oder text' },
  remove_plan_entry: { field: 'date', fix: 'der Tag des Eintrags als JJJJ-MM-TT' },
};

export function parseProposalArgs(
  raw: string,
  /**
   * `allowPlan: false` (spec 0123, AC-007): a live call; its `plan` lines drop out with the hint
   * to `propose_drafts`. A chat stored before spec 0123 still reads them (the default).
   */
  options: { id: string; deletesAllowed: boolean; allowPlan?: boolean },
): {
  proposal: AgentProposal;
  dropped: number;
  deletesDropped: number;
  /** Spec 0113, REQ-001: why each dropped entry dropped out. */
  problems: AgentProblem[];
  /** The model's line (1-based) of each entry of the card. */
  lines: number[];
} {
  const args = record(json(raw));
  const entries = Array.isArray(args.actions) ? args.actions : [];
  const actions: AgentAction[] = [];
  const problems: AgentProblem[] = [];
  const lines: number[] = [];
  let dropped = 0;
  let deletesDropped = 0;
  for (const [index, entry] of entries.entries()) {
    const line = index + 1;
    const value = record(entry);
    const candidate = Object.fromEntries(
      Object.entries({
        kind: value.kind,
        target: value.target,
        id: value.id,
        name: value.name,
        date: value.date,
        slot: value.slot,
        time: value.time,
        address: value.address,
        note: value.note,
        servings: value.servings,
        favorite: value.favorite,
        weekday: value.weekday,
        everyWeeks: value.every_weeks,
      })
        .map(([key, field]) => [key, given(field)])
        .filter(([, field]) => field !== undefined),
    );
    // An id that is no uuid is a hint the app cannot use: the name finds the row.
    if (candidate.id !== undefined && !z.uuid().safeParse(candidate.id).success)
      delete candidate.id;
    const parsed = AgentActionSchema.safeParse(candidate);
    if (!parsed.success) {
      dropped += 1;
      problems.push(...actionProblems(candidate, parsed.error.issues, line));
      continue;
    }
    if (parsed.data.kind === 'plan' && options.allowPlan === false) {
      dropped += 1;
      problems.push({
        line,
        name: parsed.data.name,
        field: 'kind',
        value: 'plan',
        problem: 'gibt es hier nicht mehr',
        fix: 'Termine schlägst du mit propose_drafts vor (form calendar_entry).',
      });
      continue;
    }
    if (NEEDS[parsed.data.kind]?.(parsed.data) === false) {
      dropped += 1;
      const missing = MISSING[parsed.data.kind];
      problems.push({
        line,
        name: parsed.data.name,
        field: missing?.field ?? 'kind',
        problem: missing ? 'fehlt' : 'geht hier nicht',
        fix: missing?.fix ?? ACTION_FIX.kind!,
      });
      continue;
    }
    if (isDeleteKind(parsed.data.kind) && !options.deletesAllowed) {
      deletesDropped += 1;
      continue;
    }
    if (actions.length >= AGENT_PROPOSAL_LIMITS.actions) {
      dropped += 1;
      problems.push({
        line,
        name: parsed.data.name,
        field: 'actions',
        problem: `mehr als ${AGENT_PROPOSAL_LIMITS.actions} Einträge in einer Karte`,
        fix: 'Setz more: true; den Rest schlägst du in einer zweiten Karte vor.',
      });
      continue;
    }
    actions.push(parsed.data);
    lines.push(line);
  }
  const title = typeof args.title === 'string' ? oneLine(args.title).slice(0, 60) : '';
  // AC-023: a full card always offers the next pass.
  const more = args.more === true || entries.length > AGENT_PROPOSAL_LIMITS.actions;
  return {
    proposal: {
      id: options.id,
      ...(title ? { title } : {}),
      actions,
      ...(more && actions.length > 0 ? { more: true as const } : {}),
    },
    dropped,
    deletesDropped,
    problems,
    lines,
  };
}

// ---------- Spec 0113, REQ-002: names resolved before the model answers ----------

/** The household's rows a line can name, as `{ id, name }` (recipes and chores by title). */
export type TargetRows = Record<
  'recipe' | 'restaurant' | 'activity' | 'chore',
  readonly TargetRow[]
>;
export type TargetKind = keyof TargetRows;

export interface LineFeedback {
  line: number;
  kind: AgentActionKind;
  name: string;
  status: TargetMatch['status'];
  id?: string;
  /** The entry's name as the household writes it. */
  linked?: string;
  candidates?: string[];
  similar?: string[];
  /** What happens when the person takes it over. */
  note?: string;
}

/** Which kind of row a line names; undefined for list lines, text and deletes. */
type Targeted = Pick<AgentAction, 'kind' | 'target'> & { entity?: AgentAction['entity'] };

const CREATED: readonly TargetKind[] = ['restaurant', 'activity', 'chore'];

function targetOf(action: Targeted): TargetKind | undefined {
  if (action.kind === 'create_entry') return CREATED.find((kind) => kind === action.entity);
  if (action.kind === 'chore_done') return 'chore';
  if (action.kind === 'work_out') return 'recipe';
  if (action.kind === 'plan' && action.target && action.target !== 'text') return action.target;
  return undefined;
}

/** The kinds of rows the lines need, each once, in their order. */
export function targetKinds<T extends Targeted>(actions: readonly T[]): TargetKind[] {
  return [...new Set(actions.flatMap((action) => targetOf(action) ?? []))];
}

const NEW_NOTE: Record<TargetKind, string> = {
  recipe: '',
  restaurant: 'wird beim Übernehmen neu angelegt',
  activity: 'wird beim Übernehmen neu angelegt',
  chore: 'wird als neue Aufgabe „bei Bedarf“ angelegt und erledigt',
};

type LineAction = Targeted & Pick<AgentAction, 'name'> & { id?: string };

/**
 * Spec 0113, REQ-002: each line's target in the household (agent-target.ts, the app's rule). A
 * recipe that is not there leaves the card with a problem (the app could not plan it). A new place
 * or chore near existing ones, or one of several, holds the whole card once, so the model takes
 * the meant one or asks; sent again unchanged (`accepted` holds its key) it counts as new. The
 * same holds for a place or chore to create (`propose_changes`); one that exists is not created twice.
 */
export function resolveLines<T extends LineAction>(
  actions: readonly T[],
  rows: TargetRows,
  accepted: ReadonlySet<string>,
  lineOf: readonly number[] = actions.map((_, index) => index + 1),
): {
  actions: T[];
  lines: LineFeedback[];
  problems: AgentProblem[];
  hold: boolean;
  /** Keys of the lines that held the card. */
  held: string[];
} {
  const kept: T[] = [];
  const lines: LineFeedback[] = [];
  const problems: AgentProblem[] = [];
  const held: string[] = [];
  actions.forEach((action, index) => {
    const kind = targetOf(action);
    const line = lineOf[index] ?? index + 1;
    if (!kind) {
      kept.push(action);
      return;
    }
    const match = matchTarget(rows[kind], action);
    const base = { line, kind: action.kind, name: action.name };
    if (match.status === 'linked') {
      lines.push({ ...base, status: 'linked', id: match.id, linked: match.name });
      if (action.kind === 'create_entry')
        problems.push({
          line,
          name: action.name,
          field: 'name',
          value: action.name,
          problem: 'gibt es schon',
          fix: `Nicht neu anlegen: nimm den vorhandenen Eintrag „${match.name}“ (id ${match.id}).`,
        });
      else kept.push(action);
      return;
    }
    const near = match.status === 'ambiguous' ? match.candidates : match.similar;
    const feedback: LineFeedback =
      match.status === 'ambiguous'
        ? { ...base, status: 'ambiguous', candidates: match.candidates }
        : { ...base, status: 'new', similar: match.similar };
    lines.push(feedback);
    if (kind === 'recipe') {
      problems.push({
        line,
        name: action.name,
        field: 'name',
        value: action.name,
        problem: 'kein Rezept heißt genau so',
        fix:
          near.length > 0
            ? `Gemeint ist vielleicht: ${near.join(', ')}. Ist es eindeutig, nimm genau diesen Namen; sonst frag die Person.`
            : 'Schlag das Rezept zuerst mit draft_recipe vor, oder plane es mit target text.',
      });
      return;
    }
    const key = `${kind}:${normalizeText(action.name)}`;
    if (near.length > 0 && !accepted.has(key)) held.push(key);
    else feedback.note = NEW_NOTE[kind];
    kept.push(action);
  });
  return { actions: kept, lines, problems, hold: held.length > 0, held };
}

/** The arguments of `propose_changes` as a card (spec 0069, REQ-006), what was refused besides. */
export function parseChangeProposal(
  raw: string,
  id: string,
  /** Spec 0127, REQ-002: a live call may no longer create; a stored chat still reads its lines. */
  options: { allowCreate?: boolean } = {},
): {
  proposal: AgentProposal;
  refused: RefusedChange[];
  /** Spec 0113, REQ-001: the refused values as the model hears them. */
  problems: AgentProblem[];
  invalid?: 'not_creatable' | 'unknown_entity';
} {
  const args = record(json(raw));
  const { entries, refused, invalid } = parseChangeEntries(args, options);
  const entity = CHANGE_ENTITIES.find((candidate) => candidate === args.entity);
  const title = typeof args.title === 'string' ? oneLine(args.title).slice(0, 60) : '';
  const more = args.more === true || refused.some((entry) => entry.reason === 'too_many');
  return {
    proposal: {
      id,
      ...(title ? { title } : {}),
      actions: entries,
      ...(more && entries.length > 0 ? { more: true as const } : {}),
    },
    refused,
    problems: entity ? changeProblems(entity, entries, refused) : [],
    ...(invalid ? { invalid } : {}),
  };
}

/** A change in the words of an app from before spec 0069, REQ-006; undefined when it had none. */
function legacyAction(action: AgentAction): AgentAction | undefined {
  if (action.kind !== 'change_entry' && action.kind !== 'create_entry') return action;
  const { entity, name, id } = action;
  const fields = new Map((action.fields ?? []).map(({ field, value }) => [field, value]));
  const address = fields.get('address');
  const where = { name, ...(id ? { id } : {}) };
  if (action.kind === 'create_entry') {
    const rule = parseRhythm(fields.get('rule') ?? '');
    if (entity === 'recurring' && rule?.type === 'weekly' && rule.weekdays.length === 1)
      return {
        kind: 'add_recurring',
        name: [fields.get('amount'), name].filter(Boolean).join(' ').slice(0, 200),
        weekday: rule.weekdays[0],
        everyWeeks: rule.every,
      };
    if (entity !== 'restaurant' && entity !== 'activity') return undefined;
    const kind = entity === 'restaurant' ? 'create_restaurant' : 'create_activity';
    return { kind, name, ...(address ? { address } : {}) };
  }
  const only = fields.size === 1 ? [...fields][0] : undefined;
  if (!only) return undefined;
  const [field, value] = only;
  if (entity === 'recipe' && field === 'servings')
    return { kind: 'set_servings', ...where, servings: Number(value) };
  if (entity === 'activity' && field === 'remembered')
    return { kind: 'set_remembered', ...where, target: 'activity', favorite: value === 'ja' };
  if ((entity === 'restaurant' || entity === 'activity') && field === 'favorite')
    return { kind: 'set_favorite', ...where, target: entity, favorite: value === 'ja' };
  return undefined;
}

/**
 * The card for an app that cannot fix values (spec 0103, AC-006): without the fields to fix; a
 * change left with none drops out. Undefined when nothing is left.
 */
export function withoutFieldProblems(proposal: AgentProposal): AgentProposal | undefined {
  const actions = proposal.actions.flatMap((action) => {
    if (!action.fields?.some((field) => field.problem)) return [action];
    const fields = action.fields.filter((field) => !field.problem);
    return action.kind === 'change_entry' && fields.length === 0 ? [] : [{ ...action, fields }];
  });
  return actions.length > 0 ? { ...proposal, actions } : undefined;
}

/** The card for an app that does not know `propose_changes`; undefined when nothing is left. */
export function legacyProposal(proposal: AgentProposal): AgentProposal | undefined {
  const actions = (withoutFieldProblems(proposal)?.actions ?? []).flatMap(
    (action) => legacyAction(action) ?? [],
  );
  return actions.length > 0
    ? { ...proposal, actions: actions.slice(0, AGENT_PROPOSAL_LIMITS.actions) }
    : undefined;
}

export interface ChangeArgs {
  /** A hint only: the function finds the recipe by it or by its title, in the chat's household. */
  id?: string;
  name: string;
  wish: string;
}

/** The arguments of `change_recipe`; undefined without a wish or without a recipe. */
export function parseChangeArgs(raw: string): ChangeArgs | undefined {
  const args = record(json(raw));
  const wish =
    typeof args.wish === 'string' ? oneLine(args.wish).slice(0, AGENT_PROPOSAL_LIMITS.wish) : '';
  const name = typeof args.name === 'string' ? oneLine(args.name).slice(0, 200) : '';
  const id = typeof args.id === 'string' && z.uuid().safeParse(args.id).success ? args.id : '';
  if (!wish || (!name && !id)) return undefined;
  return { ...(id ? { id } : {}), name, wish };
}

const DAY_MS = 86_400_000;
const dayDiff = (from: string, to: string) =>
  Math.round((Date.parse(`${to}T12:00:00Z`) - Date.parse(`${from}T12:00:00Z`)) / DAY_MS);
const plusDays = (from: string, days: number) =>
  new Date(Date.parse(`${from}T12:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);

/** The checked wishes of `fill_week` (REQ-014); which evenings are free decides the app. */
export interface FillWeekArgs {
  from: string;
  to: string;
  slot?: string;
  vegetarian?: number;
  quick: string[];
  guests: { date: string; count: number }[];
  skip: string[];
}

/**
 * The arguments of `fill_week`: a valid range of at most 14 days, days inside it only, counts in
 * their bounds; undefined without a range.
 */
export function parseFillWeekArgs(raw: string): FillWeekArgs | undefined {
  const args = record(json(raw));
  const from = typeof args.from === 'string' && isIsoDate(args.from) ? args.from : undefined;
  const end = typeof args.to === 'string' && isIsoDate(args.to) ? args.to : undefined;
  if (!from || !end || end < from) return undefined;
  const to =
    dayDiff(from, end) >= AGENT_PROPOSAL_LIMITS.weekDays
      ? plusDays(from, AGENT_PROPOSAL_LIMITS.weekDays - 1)
      : end;
  const inRange = (value: unknown): value is string =>
    typeof value === 'string' && isIsoDate(value) && value >= from && value <= to;
  const days = (value: unknown) => [
    ...new Set((Array.isArray(value) ? value : []).filter(inRange)),
  ];
  const guests = (Array.isArray(args.guest_days) ? args.guest_days : []).flatMap((entry) => {
    const guest = record(entry);
    const count = guest.count;
    return inRange(guest.date) && Number.isInteger(count) && Number(count) >= 1
      ? [{ date: guest.date, count: Math.min(30, Number(count)) }]
      : [];
  });
  const slot = typeof args.slot === 'string' ? oneLine(args.slot).slice(0, 60) : '';
  const vegetarian = Number.isInteger(args.vegetarian)
    ? Math.max(0, Math.min(AGENT_PROPOSAL_LIMITS.weekDays, Number(args.vegetarian)))
    : undefined;
  return {
    from,
    to,
    ...(slot ? { slot } : {}),
    ...(vegetarian !== undefined ? { vegetarian } : {}),
    quick: days(args.quick_days),
    guests: guests.filter(
      (guest, index) => guests.findIndex((other) => other.date === guest.date) === index,
    ),
    skip: days(args.skip_days),
  };
}

export const AGENT_PHOTO_KINDS = ['recipe', 'restaurant', 'activity'] as const;
export type AgentPhotoKind = (typeof AGENT_PHOTO_KINDS)[number];

/** The arguments of `look_at_photos`: one kind, up to 6 uuids; undefined otherwise. */
export function parsePhotoArgs(raw: string): { kind: AgentPhotoKind; ids: string[] } | undefined {
  const args = record(json(raw));
  const kind = AGENT_PHOTO_KINDS.find((candidate) => candidate === args.kind);
  const ids = [
    ...new Set(
      (Array.isArray(args.ids) ? args.ids : []).filter(
        (id): id is string => typeof id === 'string' && z.uuid().safeParse(id).success,
      ),
    ),
  ].slice(0, AGENT_PROPOSAL_LIMITS.photos);
  return kind && ids.length > 0 ? { kind, ids } : undefined;
}

const HTTPS = /^https:\/\/[^\s/?#@]+[^\s]*$/i;

/** The address `read_page` asks for (spec 0069, REQ-016); undefined when it is none. */
export function parseReadPageArgs(raw: string): string | undefined {
  const { url } = record(json(raw));
  return typeof url === 'string' && url.length <= 2048 && HTTPS.test(url) ? url : undefined;
}

/** Spec 0124: the structured order of a recipe draft instead of one wish. */
export interface DraftOrder {
  dish: string;
  components: { name: string; content: string }[];
  variants: { name: string; content: string }[];
  /** The requirements agreed in the chat; they go before every other rule of the draft. */
  constraints: string[];
  /** Ids of the household's recipes the draft takes over; the edge function reads them. */
  useRecipes: string[];
}

export interface DraftArgs {
  /** The free wish of an agent from before spec 0124 (stored chats); empty with an order. */
  wish: string;
  /** Spec 0124: the order; absent for a call from before it. */
  order?: DraftOrder;
  /** Spec 0124, AC-003: what was cut or dropped from the order, with its fix. */
  problems?: AgentProblem[];
  links: string[];
  page?: { url: string; text: string };
  /** Spec 0124, decision 5: a recipe text the agent copied from photos of an earlier message. */
  ownText?: string;
  refine: boolean;
  /** The draft of this chat to change; without one the newest. */
  refineTitle?: string;
  usePhotos: boolean;
  /** Spec 0075, REQ-017: which photos of the message, from 1. Empty with `usePhotos`: all of them. */
  photos: number[];
  /** False only when the person said not to look for the same recipe. */
  checkExisting: boolean;
  /** Spec 0075, REQ-017: an image on request, 0 from the description or a photo as its template. */
  image?: number;
}

/** Spec 0124, AC-002: what the model hears when a call has nothing to draft from. */
export const DRAFT_ARGS_MISSING: AgentProblem[] = [
  {
    field: 'dish',
    problem: 'fehlt',
    fix: 'Nenn das Gericht in dish und, was im Chat vereinbart ist, in components, variants und constraints; oder gib Links, Fotos oder page_text.',
  },
];

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type Cut = (value: string, limit: number) => string;

/** One field of the order: too many entries and too long texts become problems (AC-003). */
function orderList<T>(
  field: string,
  raw: unknown,
  max: number,
  read: (entry: unknown, cut: Cut) => T | undefined,
  problems: AgentProblem[],
): T[] {
  const entries = Array.isArray(raw) ? raw : [];
  if (entries.length > max)
    problems.push({
      field,
      value: `${entries.length} Einträge`,
      problem: `zu viele: ${entries.length}, höchstens ${max}`,
      fix: `Fass zusammen; nach dem ${max}. Eintrag fehlt der Rest im Entwurf.`,
    });
  const cut: Cut = (value, limit) => {
    const line = oneLine(value);
    if (line.length > limit)
      problems.push({
        field,
        value: `${line.length} Zeichen`,
        problem: `zu lang: ${line.length} Zeichen, höchstens ${limit}`,
        fix: 'Kürz den Eintrag aufs Wesentliche; der Rest ist abgeschnitten.',
      });
    return line.slice(0, limit);
  };
  return entries.slice(0, max).flatMap((entry) => {
    const value = read(entry, cut);
    return value === undefined ? [] : [value];
  });
}

const orderPart = (entry: unknown, cut: Cut) => {
  const { name, content } = record(entry);
  const named = typeof name === 'string' ? cut(name, DRAFT_ORDER_LIMITS.name) : '';
  const said = typeof content === 'string' ? cut(content, DRAFT_ORDER_LIMITS.text) : '';
  if (!named && !said) return undefined;
  return { name: named || said.slice(0, DRAFT_ORDER_LIMITS.name), content: said };
};

function parseOrder(args: Record<string, unknown>, problems: AgentProblem[]): DraftOrder {
  const dish = typeof args.dish === 'string' ? oneLine(args.dish) : '';
  if (dish.length > DRAFT_ORDER_LIMITS.dish)
    problems.push({
      field: 'dish',
      value: `${dish.length} Zeichen`,
      problem: `zu lang: ${dish.length} Zeichen, höchstens ${DRAFT_ORDER_LIMITS.dish}`,
      fix: 'Nur das Gericht in einem Satz; Einzelheiten gehören in components, variants und constraints.',
    });
  const { components: maxParts, variants: maxVariants, constraints: maxRules } = DRAFT_ORDER_LIMITS;
  const components = orderList('components', args.components, maxParts, orderPart, problems);
  const variants = orderList('variants', args.variants, maxVariants, orderPart, problems);
  const constraints = orderList(
    'constraints',
    args.constraints,
    maxRules,
    (entry, cut) =>
      typeof entry === 'string' && entry.trim() ? cut(entry, DRAFT_ORDER_LIMITS.text) : undefined,
    problems,
  );
  const recipeId = (entry: unknown) => {
    if (typeof entry === 'string' && UUID.test(entry.trim())) return entry.trim().toLowerCase();
    problems.push({
      field: 'use_recipes',
      value: typeof entry === 'string' ? oneLine(entry).slice(0, 60) : String(entry),
      problem: 'keine id',
      fix: 'die id des Rezepts aus list_recipes, search_household oder get_details',
    });
    return undefined;
  };
  const useRecipes = [
    ...new Set(
      orderList('use_recipes', args.use_recipes, DRAFT_ORDER_LIMITS.recipes, recipeId, problems),
    ),
  ];
  return {
    dish: dish.slice(0, DRAFT_ORDER_LIMITS.dish),
    components,
    variants,
    constraints,
    useRecipes,
  };
}

const ORDER_KEYS = ['dish', 'components', 'variants', 'constraints', 'use_recipes'];

/** The arguments of `draft_recipe`; undefined when there is nothing to draft from. */
export function parseDraftArgs(raw: string): DraftArgs | undefined {
  const args = record(json(raw));
  const wish = typeof args.wish === 'string' ? oneLine(args.wish).slice(0, 2000) : '';
  const problems: AgentProblem[] = [];
  const order = ORDER_KEYS.some((key) => key in args) ? parseOrder(args, problems) : undefined;
  const ordered =
    order !== undefined &&
    (order.dish !== '' ||
      order.components.length > 0 ||
      order.variants.length > 0 ||
      order.useRecipes.length > 0);
  const links = (Array.isArray(args.links) ? args.links : [])
    .filter((link): link is string => typeof link === 'string')
    .map((link) => link.trim())
    .filter((link) => link.length <= 2048 && HTTPS.test(link))
    .slice(0, AGENT_PROPOSAL_LIMITS.links);
  const pageUrl = typeof args.page_url === 'string' ? args.page_url.trim() : '';
  const pageText =
    typeof args.page_text === 'string'
      ? args.page_text.replace(CONTROLS, ' ').trim().slice(0, AGENT_PROPOSAL_LIMITS.pageText)
      : '';
  const page =
    pageText && HTTPS.test(pageUrl) && pageUrl.length <= 2048
      ? { url: pageUrl, text: pageText }
      : undefined;
  // Decision 5: without a page it is what the agent copied from photos of an earlier message.
  const ownText = pageText && pageUrl === '' ? pageText : undefined;
  const refineTitle = typeof args.refine === 'string' ? oneLine(args.refine).slice(0, 200) : '';
  // `true` and `use_photos` are from before spec 0075, REQ-017: stored chats still have them.
  const refine = args.refine === true || refineTitle !== '';
  const number = z.int().min(1).max(AGENT_PROPOSAL_LIMITS.draftPhotos);
  const numbers = (value: unknown) => [
    ...new Set(
      (Array.isArray(value) ? value : []).filter(
        (photo): photo is number => number.safeParse(photo).success,
      ),
    ),
  ];
  const photos = numbers(args.photos);
  const usePhotos = args.use_photos === true || photos.length > 0;
  // AC-034: a photo that shows only text is never the template, whatever `image` says.
  const wanted = args.image === 0 ? 0 : number.safeParse(args.image).data;
  const image = wanted && !numbers(args.dish_photos).includes(wanted) ? 0 : wanted;
  if (!wish && !ordered && links.length === 0 && !page && !ownText && !usePhotos) return undefined;
  return {
    wish,
    ...(ordered ? { order } : {}),
    ...(problems.length > 0 ? { problems } : {}),
    links,
    ...(page ? { page } : {}),
    ...(ownText ? { ownText } : {}),
    refine,
    ...(refineTitle ? { refineTitle } : {}),
    usePhotos,
    photos,
    checkExisting: args.check_existing !== false,
    ...(image !== undefined ? { image } : {}),
  };
}

/** Spec 0124, AC-001: the order as the draft model reads it (German keys like its other data). */
export function draftOrderData(order: DraftOrder) {
  const parts = (list: DraftOrder['components']) =>
    list.map((part) => ({ name: part.name, inhalt: part.content }));
  return {
    gericht: order.dish,
    bestandteile: parts(order.components),
    varianten: parts(order.variants),
    vorgaben: order.constraints,
  };
}

const present = ([, value]: [string, unknown]) =>
  value !== undefined && value !== null && !(Array.isArray(value) && value.length === 0);

/**
 * Spec 0124, REQ-002: the household's recipes of `use_recipes`, from the output of `get_details`
 * (read as the person, in the chat's household). Only recipes count; a collection, an id the read
 * did not find (another household's, unknown) and every id of a failed read are `notFound`.
 */
export function draftRecipes(
  ids: readonly string[],
  detailsOutput: string,
): {
  recipes: Record<string, unknown>[];
  used: { id: string; title: string }[];
  notFound: string[];
} {
  const value = record(json(detailsOutput));
  const items = Array.isArray(value.items) ? value.items.map(record) : [];
  const recipes: Record<string, unknown>[] = [];
  const used: { id: string; title: string }[] = [];
  const notFound: string[] = [];
  for (const id of ids) {
    const item = items.find((entry) => entry.id === id && entry.kind === 'recipe');
    if (!item || typeof item.title !== 'string') {
      notFound.push(id);
      continue;
    }
    used.push({ id, title: item.title });
    const data = {
      titel: item.title,
      beschreibung: item.description,
      portionen: item.servings,
      varianten: item.variants,
      zutaten: item.ingredients,
      schritte: item.steps,
      vorlauf: item.lead_time,
      notizen: item.notes,
    };
    recipes.push(Object.fromEntries(Object.entries(data).filter(present)));
  }
  return { recipes, used, notFound };
}

/** A link's identity for personLinks: no scheme, lower-case host, no trailing slash. */
const linkKey = (url: string): string => {
  const bare = url.replace(/^https?:\/\//i, '').replace(/\/+$/, '');
  const cut = bare.search(/[/?#]/);
  return cut < 0 ? bare.toLowerCase() : bare.slice(0, cut).toLowerCase() + bare.slice(cut);
};

/**
 * Security check 28.11.: draft_recipe fetches only links the person sent herself (her messages in
 * this chat, the sources of the draft being refined). A link the model got from a web page, a
 * file or household data could carry the household's data out with the server's GET.
 */
export function personLinks(
  links: readonly string[],
  personTexts: readonly string[],
): { allowed: string[]; dropped: string[] } {
  const known = new Set<string>();
  for (const text of personTexts)
    for (const match of text.matchAll(/\bhttps?:\/\/[^\s<>"]+/gi))
      known.add(linkKey(match[0].replace(/[.,;:!?)\]]+$/, '')));
  const allowed: string[] = [];
  const dropped: string[] = [];
  for (const link of links) (known.has(linkKey(link)) ? allowed : dropped).push(link);
  return { allowed, dropped };
}

export interface ImageArgs {
  /** make_image: the English prompt; show_images: the query. */
  text: string;
  for: AgentImageSubject;
  name?: string;
}

/** The arguments of `make_image` and `show_images`; undefined without a prompt or a query. */
export function parseImageArgs(raw: string, max: number): ImageArgs | undefined {
  const args = record(json(raw));
  const value = typeof args.prompt === 'string' ? args.prompt : args.query;
  const textValue = typeof value === 'string' ? oneLine(value).slice(0, max) : '';
  if (!textValue) return undefined;
  const subject = (AGENT_IMAGE_SUBJECTS as readonly unknown[]).includes(args.for)
    ? (args.for as AgentImageSubject)
    : 'recipe';
  const name = typeof args.name === 'string' ? oneLine(args.name).slice(0, 200) : '';
  return { text: textValue, for: subject, ...(name && subject !== 'draft' ? { name } : {}) };
}

export const AgentEntityRefSchema = z.strictObject({
  kind: z.enum(AGENT_ENTITY_KINDS),
  id: z.uuid(),
  /** Spec 0210, REQ-004 (K13-06): the variant of a recipe the agent means („mit Hähnchen“). */
  variant: z.string().min(1).max(80).optional(),
});
export type AgentEntityRef = z.infer<typeof AgentEntityRefSchema>;

/**
 * The arguments of `show_entities` (preview 28.11.): own entries by kind and id, each once, or all
 * hits of a list (`allFrom`, spec 0069); an id that is no uuid or an unknown kind drops out. Whether they are the household's
 * the edge function checks (RLS), the app shows them from its own data.
 */
export function parseEntitiesArgs(raw: string): {
  title?: string;
  items: AgentEntityRef[];
  allFrom?: AgentListSource;
} {
  const args = record(json(raw));
  const items: AgentEntityRef[] = [];
  for (const entry of Array.isArray(args.items) ? args.items : []) {
    const raw = record(entry);
    const variant = typeof raw.variant === 'string' ? oneLine(raw.variant).slice(0, 80) : '';
    const parsed = AgentEntityRefSchema.safeParse({
      kind: raw.kind,
      id: raw.id,
      ...(variant ? { variant } : {}),
    });
    if (!parsed.success || items.some((item) => item.id === parsed.data.id)) continue;
    if (items.length >= AGENT_PROPOSAL_LIMITS.entities) break;
    items.push(parsed.data);
  }
  const title = typeof args.title === 'string' ? oneLine(args.title).slice(0, 60) : '';
  const allFrom = AGENT_LIST_SOURCES.find((source) => source === args.all_from);
  return { ...(title ? { title } : {}), items, ...(allFrom ? { allFrom } : {}) };
}

/**
 * Spec 0204, REQ-004 (Z12-06): the entities a change card finds by id only – the app has no name
 * to fall back on, so a wrong id would show „Den Eintrag gibt es nicht“.
 */
export const ID_CHECKED_ENTITIES = ['calendar', 'trip', 'recurring'] as const;
export type IdCheckedEntity = (typeof ID_CHECKED_ENTITIES)[number];

type IdAction = Pick<AgentAction, 'kind' | 'entity' | 'id' | 'name'>;

const idChecked = (action: IdAction): IdCheckedEntity | undefined =>
  action.kind === 'change_entry'
    ? ID_CHECKED_ENTITIES.find((entity) => entity === action.entity)
    : undefined;

/** The ids per entity the edge function looks up in the chat's household. */
export function idCheckIds(
  actions: readonly IdAction[],
): Partial<Record<IdCheckedEntity, string[]>> {
  const ids: Partial<Record<IdCheckedEntity, string[]>> = {};
  for (const action of actions) {
    const entity = idChecked(action);
    if (entity && action.id) ids[entity] = [...(ids[entity] ?? []), action.id];
  }
  return ids;
}

const ID_FIX: Record<IdCheckedEntity, string> = {
  calendar:
    'Nimm die id des Eintrags aus calendar (Feld id, nicht item_id) und schick die Karte noch einmal. Ein Termin einer Serie hat keine id: den ändert die Person im Kalender.',
  trip: 'Nimm die id aus list_trips und schick die Karte noch einmal.',
  recurring: 'Nimm die id aus list_recurring_items und schick die Karte noch einmal.',
};

/** The lines whose id the household does not have; an entity whose lookup failed is not judged. */
export function unknownIdProblems(
  actions: readonly IdAction[],
  known: Partial<Record<IdCheckedEntity, ReadonlySet<string>>>,
): AgentProblem[] {
  return actions.flatMap((action, index) => {
    const entity = idChecked(action);
    const found = entity ? known[entity] : undefined;
    if (!entity || !found || !action.id || found.has(action.id)) return [];
    return [
      {
        line: index + 1,
        name: action.name,
        field: 'id',
        value: action.id,
        problem: 'Diesen Eintrag gibt es nicht',
        fix: ID_FIX[entity],
      },
    ];
  });
}
