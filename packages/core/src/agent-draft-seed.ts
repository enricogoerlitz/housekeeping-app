import {
  defaultRepeat,
  repeatRule,
  seriesRuleLabel,
  type RepeatDraft,
  type SeriesDraft,
} from './activity-series';
import {
  addEntryReducer,
  addEntryRequest,
  addEntrySeriesInput,
  initialAddEntryState,
  type AddEntryChoice,
  type AddEntryContext,
  type AddEntryDraftValues,
  type AddEntryRequest,
  type AddEntryState,
} from './add-entry';
import {
  resolveDrafts,
  type AgentDraft,
  type CalendarEntryDraft,
  type DraftCreate,
  type DraftProblem,
  type ResolvedDraft,
} from './agent-drafts';
import { formatShortDate, isoWeekday, weekdayShort } from './dates';
import type { Activity, Id, ISODate, MealSlot, Member, Recipe, Restaurant } from './types';

// Spec 0123, REQ-004/REQ-005: an agent's calendar entry draft in the app. The card resolves the
// drafts against the cache with the same rules as the edge function (resolveDrafts), and each
// draft becomes the state of the window "Hinzufügen" (addEntryReducer). "Einplanen" in the window
// and "n übernehmen" on the card both write what addEntryRequest makes of that state, so the agent
// has no save path of its own.

/** The household from the cache, as the card and the window need it. */
export interface DraftSeedData {
  recipes: readonly Recipe[];
  restaurants: readonly Restaurant[];
  activities: readonly Activity[];
  members: readonly Member[];
  slots: readonly MealSlot[];
  context: AddEntryContext;
  /** Everyone at home that day (defaultEaterIds), as the window chooses them. */
  atHome: Id[];
  /** Servings of a new recipe in the window. */
  servings: number;
}

/**
 * The drafts against the cache. `picks`: the name of a candidate the person tapped per draft line
 * (AC-017); it replaces the draft's target name.
 */
export function resolveCardDrafts(
  drafts: readonly AgentDraft[],
  data: DraftSeedData,
  picks: Readonly<Record<number, string>> = {},
): ResolvedDraft[] {
  const picked = drafts.map((draft) => {
    const name = picks[draft.line];
    if (draft.form !== 'calendar_entry' || !name || !draft.entry.target) return draft;
    const { id: _id, ref: _ref, ...target } = draft.entry.target;
    return { ...draft, entry: { ...draft.entry, target: { ...target, name } } };
  });
  return resolveDrafts(picked, {
    rows: {
      recipe: data.recipes.map((recipe) => ({ id: recipe.id, name: recipe.title })),
      restaurant: data.restaurants.map(({ id, name }) => ({ id, name })),
      activity: data.activities.map(({ id, name }) => ({ id, name })),
    },
    members: data.members.map(({ id, name }) => ({ id, name })),
    slots: data.slots,
  });
}

/** A place the draft creates, as "Neu" of the window does it first (spec 0096). */
export type DraftPlaceCreate = { kind: 'activity' | 'restaurant' } & DraftCreate;

export interface CalendarDraftSeed {
  /** The window's state: the choice made and the draft's values in, or the search with its name. */
  state: AddEntryState;
  /** Set again after a new place was created and chosen (the choice starts the second step over). */
  values: AddEntryDraftValues;
  /** "Rhythmus"; undefined = "Einmalig". */
  repeat?: RepeatDraft;
  /** A new activity or restaurant: the window starts with "Neu" and these fields. */
  create?: DraftPlaceCreate;
  /** What the person still has to fix, shown at the top of the window. */
  problems: DraftProblem[];
}

/** The choice of a place just created by its id, for the window and "n übernehmen". */
export function draftPlaceChoice(
  kind: 'activity' | 'restaurant',
  id: Id,
  create: DraftCreate,
): AddEntryChoice {
  const base = { id, name: create.name, favoriteOf: [], ratings: {}, createdAt: '' };
  return kind === 'activity'
    ? {
        kind: 'activity',
        activity: {
          ...base,
          remembered: true,
          ...(create.address ? { address: create.address } : {}),
          ...(create.description ? { description: create.description } : {}),
        },
      }
    : {
        kind: 'restaurant',
        restaurant: {
          ...base,
          tags: [],
          ...(create.address ? { address: create.address } : {}),
          ...(create.cuisine ? { cuisine: create.cuisine } : {}),
        },
      };
}

function choiceOf(resolved: ResolvedDraft, data: DraftSeedData): AddEntryChoice | undefined {
  const { target } = resolved;
  if (target.status === 'text') return { kind: 'text' };
  if (target.status !== 'linked') return undefined;
  if (target.kind === 'recipe') {
    const recipe = data.recipes.find((row) => row.id === target.id);
    return recipe && { kind: 'recipe', recipe };
  }
  if (target.kind === 'restaurant') {
    const restaurant = data.restaurants.find((row) => row.id === target.id);
    return restaurant && { kind: 'restaurant', restaurant };
  }
  const activity = data.activities.find((row) => row.id === target.id);
  return activity && { kind: 'activity', activity };
}

function repeatOf(entry: Partial<CalendarEntryDraft>): RepeatDraft | undefined {
  if (!entry.repeat || !entry.date) return undefined;
  const { kind, every, weekdays, until } = entry.repeat;
  return {
    ...defaultRepeat(entry.date),
    kind,
    every: every ?? 1,
    weekdays: weekdays.length > 0 ? [...weekdays] : [isoWeekday(entry.date)],
    ...(until ? { until } : {}),
  };
}

/**
 * The window "Hinzufügen" with the draft (REQ-005): the target chosen and day, Tageszeit, times,
 * Zusatz, Notiz, people, guests and cook in the second step. A new place starts with "Neu"; an
 * open or unclear target with the search for its name. `created`: the place "Neu" just created.
 */
export function calendarDraftSeed(
  resolved: ResolvedDraft,
  data: DraftSeedData,
  created?: AddEntryChoice,
): CalendarDraftSeed {
  const { entry } = resolved.draft;
  const slots = [...data.slots].sort((a, b) => a.sort - b.sort);
  const slotId = resolved.slot?.id ?? slots.at(-1)?.id ?? '';
  const target = resolved.target;
  const values: AddEntryDraftValues = {
    day: entry.date ?? null,
    ...(resolved.slot?.id ? { slotId: resolved.slot.id } : {}),
    note: entry.note ?? '',
    notes: entry.notes ?? '',
    ...(entry.starts_at ? { startsAt: entry.starts_at } : {}),
    ...(entry.ends_at ? { endsAt: entry.ends_at } : {}),
    ...(resolved.people.length > 0 ? { eaterIds: resolved.people.map((member) => member.id) } : {}),
    ...(entry.guests !== undefined ? { guests: entry.guests } : {}),
    ...(resolved.cook ? { cookId: resolved.cook.id } : {}),
    ...(target.status === 'text' ? { text: target.text } : {}),
  };
  const create =
    target.status === 'new' && !created ? { kind: target.kind, ...target.create } : undefined;
  const name =
    target.status === 'ambiguous' || target.status === 'open' || target.status === 'new'
      ? (target.name ?? '')
      : '';
  const start: AddEntryState = {
    ...initialAddEntryState(
      { date: entry.date ?? null, slotId, slotChosen: true },
      { servings: data.servings },
    ),
    query: name,
    ...(create ? { creating: create.kind } : {}),
  };
  const choice = created ?? choiceOf(resolved, data);
  const state = choice
    ? [
        { type: 'choose' as const, choice, eaterIds: data.atHome, context: data.context },
        { type: 'applyDraft' as const, values, context: data.context },
      ].reduce(addEntryReducer, start)
    : start;
  const repeat = repeatOf(entry);
  return {
    state,
    values,
    ...(repeat ? { repeat } : {}),
    ...(create ? { create } : {}),
    problems: resolved.problems,
  };
}

/** A row of the drafts card (AC-014): "DB Fahrt" · "Fr 11.12. · 07:10–11:40" · "neu". */
export interface DraftRow {
  title: string;
  detail: string;
  /** Empty for a found target: nothing to say about it (spec 0204, AC-009). */
  status: '' | 'neu' | 'mehrdeutig' | 'Freitext' | 'offen';
  /** Saving it creates the activity or restaurant first ("Prüfen und anlegen"). */
  creates: boolean;
  /**
   * AC-026: what "n übernehmen" saves beyond day and time – Zusatz, Notiz, address and description
   * of a new place – so no value is saved that nobody saw. Undefined when there is none.
   */
  saves?: string;
}

const SAVES_PREVIEW = 80;

/** One line, at most 80 characters, in quotes. */
function preview(label: string, value: string | null | undefined): string | undefined {
  const flat = value?.replace(/\s+/g, ' ').trim();
  if (!flat) return undefined;
  const short = flat.length > SAVES_PREVIEW ? `${flat.slice(0, SAVES_PREVIEW - 1)}…` : flat;
  return `${label} „${short}“`;
}

const STATUS: Record<ResolvedDraft['target']['status'], DraftRow['status']> = {
  linked: '',
  new: 'neu',
  ambiguous: 'mehrdeutig',
  text: 'Freitext',
  open: 'offen',
};

/**
 * The day and time of a row: "Fr 11.12. · 07:10–11:40", "Do 24.12. · Abend", "vorgemerkt"; also
 * what the dialog saved (spec 0193, AC-016: the day may have changed there).
 */
export function draftDayDetail(input: {
  date: ISODate | null | undefined;
  startsAt?: string;
  endsAt?: string;
  slotName?: string;
}): string {
  const day = input.date
    ? `${weekdayShort(input.date)} ${formatShortDate(input.date)}`
    : 'vorgemerkt';
  const time = input.startsAt
    ? input.endsAt
      ? `${input.startsAt}–${input.endsAt}`
      : input.startsAt
    : input.slotName;
  return [day, time].filter(Boolean).join(' · ');
}

export function draftRow(resolved: ResolvedDraft): DraftRow {
  const { target } = resolved;
  const { entry } = resolved.draft;
  const title = target.status === 'text' ? target.text : (target.name ?? 'Was steht an?');
  const when = draftDayDetail({
    date: entry.date,
    ...(entry.starts_at ? { startsAt: entry.starts_at } : {}),
    ...(entry.ends_at ? { endsAt: entry.ends_at } : {}),
    ...(resolved.slot?.name ? { slotName: resolved.slot.name } : {}),
  });
  const repeat = repeatOf(entry);
  const rule = repeat && entry.date ? repeatRule(repeat) : undefined;
  const create = target.status === 'new' ? target.create : undefined;
  const saves = [
    preview('Zusatz', entry.note),
    preview('Notiz', entry.notes),
    preview('Adresse', create?.address),
    preview('Beschreibung', create?.description),
    resolved.people.length > 0
      ? `Personen: ${resolved.people.map((member) => member.name).join(', ')}`
      : undefined,
    entry.guests ? `${entry.guests} ${entry.guests === 1 ? 'Gast' : 'Gäste'}` : undefined,
    resolved.cook ? `Wer kocht: ${resolved.cook.name}` : undefined,
  ].filter(Boolean);
  return {
    title,
    detail: [when, rule && entry.date ? seriesRuleLabel(rule, entry.date) : undefined]
      .filter(Boolean)
      .join(' · '),
    status: STATUS[target.status],
    creates: target.status === 'new',
    ...(saves.length > 0 ? { saves: saves.join(' · ') } : {}),
  };
}

/** The draft's fields as the window names them. */
const FIELD_LABEL: Record<string, string> = {
  target: 'Ziel',
  date: 'Tag',
  slot: 'Tageszeit',
  starts_at: 'von',
  ends_at: 'bis',
  note: 'Zusatz',
  notes: 'Notiz',
  people: 'Personen',
  guests: 'Gäste',
  cook: 'Wer kocht',
  repeat: 'Rhythmus',
  name: 'Name',
  address: 'Adresse',
  description: 'Beschreibung',
  cuisine: 'Küche',
};

/** A problem of a draft in the person's words (AC-016): "Zusatz zu lang: 330 Zeichen, höchstens 120". */
export function draftProblemLine(problem: DraftProblem): string {
  const label = FIELD_LABEL[problem.field] ?? problem.field;
  if (problem.problem.startsWith('zu lang')) return `${label} ${problem.problem}`;
  const value = problem.value && !problem.value.endsWith('Zeichen') ? ` „${problem.value}“` : '';
  return `${label}${value}: ${problem.problem}`;
}

/** What "n übernehmen" writes for a draft, exactly as "Einplanen" of the window would. */
export type DraftWrite =
  | { kind: 'entry'; title: string; input: AddEntryRequest['input'] }
  | { kind: 'series'; title: string; input: SeriesDraft };

export function draftEntryWrite(seed: CalendarDraftSeed, atHome: Id[]): DraftWrite | undefined {
  const request = addEntryRequest(seed.state, atHome);
  if (!request) return undefined;
  const rule = seed.repeat ? repeatRule(seed.repeat) : undefined;
  const startsOn = request.input.date;
  if (rule && startsOn) {
    const input = addEntrySeriesInput(request, rule, startsOn, seed.repeat?.until);
    return input && { kind: 'series', title: request.title, input };
  }
  return { kind: 'entry', title: request.title, input: request.input };
}

type Omitted = { omitted: string };
type DraftField = keyof CalendarEntryDraft;

/**
 * Spec 0123, AC-004: every field "Einplanen" sends and the draft field it comes from, or why the
 * draft has none. A new field of the window fails the type check here until it is decided.
 */
export const CALENDAR_FORM_FIELDS = {
  date: 'date',
  slotId: 'slot',
  kind: 'target',
  recipeId: 'target',
  restaurantId: 'target',
  activityId: 'target',
  text: 'target',
  note: 'note',
  notes: 'notes',
  startsAt: 'starts_at',
  endsAt: 'ends_at',
  eaterIds: 'people',
  guests: 'guests',
  cookId: 'cook',
  leftoversOfEntryId: { omitted: 'Reste wählt die Person im Fenster unter „Reste“.' },
  portions: { omitted: 'Die Portionen rechnet das Fenster aus Personen und Gästen.' },
  variants: { omitted: 'Varianten teilt die Person im Fenster auf.' },
} as const satisfies Record<keyof AddEntryRequest['input'], DraftField | Omitted>;

/** The same for a series ("Rhythmus"). */
export const SERIES_FORM_FIELDS = {
  activityId: 'target',
  recipeId: 'target',
  restaurantId: 'target',
  rule: 'repeat',
  startsOn: 'date',
  endsOn: 'repeat',
  slotId: 'slot',
  startsAt: 'starts_at',
  endsAt: 'ends_at',
  note: 'note',
  notes: 'notes',
  eaterIds: 'people',
  guests: 'guests',
  reminder: { omitted: 'Erinnern stellt die Person im Fenster ein (Spec 0017).' },
} as const satisfies Record<keyof SeriesDraft, DraftField | Omitted>;
