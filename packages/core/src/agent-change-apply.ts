import { ACTIVITY_ICONS, type ActivityIcon } from './activity-kinds';
import type { FieldProblem, ProposalData, ResolvedEntry } from './agent-apply';
import {
  CHANGE_FIELDS,
  changeLead,
  changeList,
  changePair,
  checkChangeValue,
  germanDay,
  type AgentFieldChange,
  type ChangeEntity,
} from './agent-changes';
import type { AgentAction } from './agent-proposals';
import { parseRhythm, rhythmText } from './agent-rhythm';
import { formatAmount, parseSmartInput, type ItemAmount } from './amounts';
import { findArticleByName, withExactArticleName } from './articles';
import { formatShortDate, weekdayShort } from './dates';
import { matchMealSlot } from './meal-slot-match';
import { normalizeText } from './text';
import type {
  Article,
  Assignment,
  Chore,
  Course,
  Diet,
  Id,
  ISODate,
  MealPlanEntry,
  Recipe,
  Recurrence,
  RecurringItem,
  RecurringRule,
  Restaurant,
  ShoppingRule,
  Trip,
} from './types';
import { canRateVisit } from './visit-ratings';

// Spec 0069, REQ-006: what a proposed change of any field means in the household's own data. The
// line of the card comes from the data ("Art: Museum", "Menge Spinat: 450 g statt 1 Packung"); what
// is so already is left out, and an entry with nothing left says so (AC-016). Each entry becomes one
// command (packages/api agent-changes.ts), the same ones the pages use.

interface Own {
  /** Heart and stars of the person herself. */
  favorite?: boolean;
  stars?: number;
}

export interface RecipeChange extends Own {
  title?: string;
  description?: string;
  servings?: number;
  /** null = no time. */
  totalMinutes?: number | null;
  course?: Course;
  cuisine?: string;
  tags?: string[];
  notes?: string;
  leadTime?: { text: string; hoursBefore: number } | null;
  addLinks?: string[];
  ingredients?: { ingredientId: Id; amountText?: string; group?: string }[];
}

/** Text fields are "" to empty them. */
export interface PlaceChange extends Own {
  name?: string;
  address?: string;
  /** The stored position belongs to the address before. */
  dropLocation?: true;
  websiteUrl?: string;
  mapsUrl?: string;
  cuisine?: string;
  priceLevel?: Restaurant['priceLevel'] | null;
  tags?: string[];
  notes?: string;
  kindId?: Id | null;
  icon?: ActivityIcon | null;
  placeName?: string;
  description?: string;
  remembered?: boolean;
}

export interface EntryChange {
  date?: ISODate | null;
  slotId?: Id;
  startsAt?: string | null;
  text?: string;
  note?: string;
  notes?: string;
  guests?: number;
  eaterIds?: Id[];
  cookId?: Id | null;
  portions?: number;
  notDone?: boolean;
  stars?: number;
}

export interface ArticleChange {
  name?: string;
  areaId?: Id | null;
  diet?: Diet;
  synonyms?: string[];
  isPantry?: boolean;
  shoppingRule?: ShoppingRule | null;
}

export interface RecurringChange {
  amount?: ItemAmount;
  rule?: RecurringRule;
  note?: string;
  paused?: boolean;
}

export interface ChoreChange {
  title?: string;
  room?: string;
  recurrence?: Recurrence;
  assignment?: Assignment;
  effort?: 1 | 2 | 3;
  nextDueOn?: ISODate;
  dueTime?: string | null;
  remind?: boolean;
  noticeDays?: number | null;
  activeMonths?: number[];
}

export interface TripChange {
  kind?: 'trip' | 'holiday';
  from?: ISODate;
  to?: ISODate;
  memberIds?: Id[];
  note?: string;
  draft?: boolean;
}

/** One command per entry; without `id` it is created. */
export type ChangeCommand =
  | { type: 'change'; entity: 'recipe'; id: Id; patch: RecipeChange }
  | { type: 'change'; entity: 'restaurant' | 'activity'; id?: Id; patch: PlaceChange }
  | { type: 'change'; entity: 'calendar'; id: Id; patch: EntryChange }
  | { type: 'change'; entity: 'article'; id?: Id; patch: ArticleChange }
  | { type: 'change'; entity: 'recurring'; id?: Id; name: string; patch: RecurringChange }
  | { type: 'change'; entity: 'chore'; id?: Id; patch: ChoreChange }
  | { type: 'change'; entity: 'trip'; id?: Id; patch: TripChange };

/** A value the data does not have ("Die Art „Zirkus“ gibt es nicht"): the entry cannot run. */
class Problem extends Error {}

const same = (a: string, b: string) => normalizeText(a) === normalizeText(b);

function named<T>(rows: readonly T[], name: (row: T) => string, value: string, what: string): T {
  const row = rows.find((candidate) => same(name(candidate), value));
  if (!row) throw new Problem(`${what} „${value}“ gibt es nicht`);
  return row;
}

const nameWords = (value: string) =>
  normalizeText(value)
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);

/**
 * Spec 0103, REQ-004: a member by her name, else the only one with this first name, else the only
 * one with all these words in her name ("Nadja" for "Beispiel-Nadja"); a ticket says "Enrico
 * Goerlitz", the agent "Enrico". The card shows the names it found.
 */
function memberNamed(data: ProposalData, name: string): ProposalData['members'][number] {
  const exact = data.members.find((member) => same(member.name, name));
  if (exact) return exact;
  const given = nameWords(name);
  const first = data.members.filter((member) => nameWords(member.name)[0] === given[0]);
  if (first.length === 1) return first[0]!;
  const words = data.members.filter((member) =>
    given.every((word) => nameWords(member.name).includes(word)),
  );
  if (words.length === 1 && first.length === 0) return words[0]!;
  if (first.length > 1 || words.length > 1) throw new Problem(`„${name}“ ist nicht eindeutig`);
  throw new Problem(`Person „${name}“ gibt es nicht`);
}

const memberIds = (value: string, data: ProposalData): Id[] => [
  ...new Set(changeList(value).map((name) => memberNamed(data, name).id)),
];
const memberNames = (ids: readonly Id[], data: ProposalData) =>
  ids.flatMap((id) => data.members.find((member) => member.id === id)?.name ?? []).join(', ');

function assignmentOf(value: string, data: ProposalData): Assignment {
  if (/^(egal wer|egal)$/i.test(value)) return { type: 'anyone' };
  if (/^zusammen$/i.test(value)) return { type: 'together' };
  const rotating = /^abwechselnd\s*:?\s*(.*)$/i.exec(value);
  if (rotating) {
    const ids = rotating[1] ? memberIds(rotating[1], data) : data.members.map((row) => row.id);
    return { type: 'rotating', memberIds: ids };
  }
  return { type: 'fixed', memberId: memberIds(value, data)[0]! };
}

function assignmentText(value: Assignment, data: ProposalData): string {
  switch (value.type) {
    case 'fixed':
      return memberNames([value.memberId], data);
    case 'rotating':
      return `abwechselnd ${memberNames(value.memberIds, data)}`;
    case 'together':
      return 'zusammen';
    case 'anyone':
      return 'egal wer';
  }
}

function amountOf(value: string): ItemAmount {
  if (value === '') return {};
  const parsed = parseSmartInput(`${value} Artikel`);
  if (!parsed || (parsed.count === undefined && parsed.qty === undefined))
    throw new Problem(`Die Menge „${value}“ verstehe ich nicht`);
  return { count: parsed.count, qty: parsed.qty, unit: parsed.unit };
}

const amountText = (item: ItemAmount) =>
  [
    item.count === undefined ? '' : `${item.count}${item.qty === undefined ? '' : ' ×'}`,
    item.qty === undefined ? '' : formatAmount(item.qty, item.unit),
  ]
    .filter(Boolean)
    .join(' ');

/** Without "yearly" and "n-ter Wochentag", which a Dauerposten has not (spec 0074). */
function recurringRule(value: string): RecurringRule {
  const rule = parseRhythm(value);
  if (!rule || rule.type === 'once' || rule.type === 'asNeeded' || rule.type === 'flexible')
    throw new Problem('Dieser Rhythmus geht bei Dauerposten nicht');
  if (rule.type === 'everyMonths') throw new Problem('Dieser Rhythmus geht bei Dauerposten nicht');
  return rule;
}

const yes = (value: string) => value === 'ja';
const yesNo = (value: boolean) => (value ? 'ja' : 'nein');
const orNull = (value: string) => (value === '' ? null : Number(value));

/** One field: how the entry has it now, and what the new value does to the patch. */
interface Slot<Row, Patch> {
  now: (row: Row) => string;
  put: (patch: Patch, value: string, row: Row | undefined) => void;
}
type Table<Row, Patch> = Record<string, Slot<Row, Patch>>;

const slot = <Row, Patch>(
  now: Slot<Row, Patch>['now'],
  put: Slot<Row, Patch>['put'],
): Slot<Row, Patch> => ({ now, put });

const ownSlots = <Row extends { favoriteOf: Id[]; ratings: Record<Id, number> }>(
  data: ProposalData,
) => ({
  favorite: slot<Row, Own>(
    (row) => yesNo(row.favoriteOf.includes(data.memberId)),
    (patch, value) => {
      patch.favorite = yes(value);
    },
  ),
  my_stars: slot<Row, Own>(
    (row) => String(row.ratings[data.memberId] ?? ''),
    (patch, value) => {
      patch.stars = Number(value);
    },
  ),
});

/**
 * The ingredient rows of an article; several (per group or variant) change together. Spec 0103,
 * REQ-003: also as get_details shows it – "2 EL Butter (geschmolzen)", "Milch [Vegan]" – where
 * the Zusatz or the variant picks among several rows of the same article.
 */
function ingredientsOf(recipe: Recipe, name: string, data: ProposalData) {
  const articles = [...data.articles];
  const marked = /^(.*\S)\s*\[([^\]]+)\]$/.exec(name.trim());
  const bare = marked?.[1] ?? name;
  const variant = marked
    ? recipe.variants.find((candidate) => same(candidate.name, marked[2]!))
    : undefined;
  if (marked && !variant) throw new Problem(`Die Variante „${marked[2]}“ gibt es nicht`);
  const typed = findArticleByName(bare, articles) ? undefined : parseSmartInput(bare);
  const exact = typed ? withExactArticleName(typed, articles) : undefined;
  const article =
    findArticleByName(bare, articles) ??
    (exact ? findArticleByName(exact.name, articles) : undefined);
  let rows = article ? recipe.ingredients.filter((row) => row.articleId === article.id) : [];
  if (variant) rows = rows.filter((row) => row.variantId === variant.id);
  const note = exact?.note;
  const noted = note ? rows.filter((row) => same(row.prepNote ?? '', note)) : [];
  if (noted.length > 0) rows = noted;
  if (rows.length === 0) throw new Problem(`„${name}“ ist keine Zutat dieses Rezepts`);
  return rows;
}

function ingredientSlot(
  data: ProposalData,
  now: (row: Recipe['ingredients'][number]) => string,
  key: 'amountText' | 'group',
): Slot<Recipe, RecipeChange> {
  return {
    // "Spinat = 1 Packung": the same form as the value, so equal means "already so".
    now: () => '',
    put: (patch, value, recipe) => {
      const pair = changePair(value);
      if (!pair || !recipe) return;
      for (const row of ingredientsOf(recipe, pair.name, data)) {
        if (same(now(row), pair.value)) continue;
        const all = (patch.ingredients ??= []);
        const known = all.find((entry) => entry.ingredientId === row.id);
        if (known) known[key] = pair.value;
        else all.push({ ingredientId: row.id, [key]: pair.value });
      }
    },
  };
}

const recipeTable = (data: ProposalData): Table<Recipe, RecipeChange> => ({
  title: slot(
    (row) => row.title,
    (patch, value) => void (patch.title = value),
  ),
  description: slot(
    (row) => row.description ?? '',
    (patch, value) => void (patch.description = value),
  ),
  servings: slot(
    (row) => String(row.servings),
    (patch, value) => void (patch.servings = Number(value)),
  ),
  total_minutes: slot(
    (row) => String(row.totalMinutes ?? ''),
    (patch, value) => void (patch.totalMinutes = orNull(value)),
  ),
  course: slot(
    (row) => row.course ?? '',
    (patch, value) => void (patch.course = value as Course),
  ),
  cuisine: slot(
    (row) => row.cuisine ?? '',
    (patch, value) => void (patch.cuisine = value),
  ),
  tags: slot(
    (row) => row.tags.join(', '),
    (patch, value) => void (patch.tags = changeList(value)),
  ),
  add_tags: slot(
    () => '',
    (patch, value, row) => {
      const tags = patch.tags ?? row?.tags ?? [];
      const fresh = changeList(value).filter((tag) => !tags.some((other) => same(other, tag)));
      if (fresh.length > 0) patch.tags = [...tags, ...fresh];
    },
  ),
  notes: slot(
    (row) => row.notes ?? '',
    (patch, value) => void (patch.notes = value),
  ),
  lead_time: slot(
    (row) => (row.leadTime ? `${row.leadTime.hoursBefore} Std. vorher: ${row.leadTime.text}` : ''),
    (patch, value) => void (patch.leadTime = changeLead(value) ?? null),
  ),
  add_link: slot(
    () => '',
    (patch, value, row) => {
      if (row?.links.some((link) => link.url === value)) return;
      patch.addLinks = [...(patch.addLinks ?? []), value];
    },
  ),
  ingredient_amount: ingredientSlot(data, (row) => row.amount?.text ?? '', 'amountText'),
  ingredient_group: ingredientSlot(data, (row) => row.group ?? '', 'group'),
  ...ownSlots<Recipe>(data),
});

interface PlaceRow {
  name: string;
  address?: string;
  websiteUrl?: string;
  mapsUrl?: string;
  favoriteOf: Id[];
  ratings: Record<Id, number>;
}

const placeSlots = <Row extends PlaceRow>(data: ProposalData): Table<Row, PlaceChange> => ({
  name: slot(
    (row) => row.name,
    (patch, value) => void (patch.name = value),
  ),
  address: slot(
    (row) => row.address ?? '',
    (patch, value, row) => {
      patch.address = value;
      if (row?.address) patch.dropLocation = true;
    },
  ),
  website: slot(
    (row) => row.websiteUrl ?? '',
    (patch, value) => void (patch.websiteUrl = value),
  ),
  maps_url: slot(
    (row) => row.mapsUrl ?? '',
    (patch, value) => void (patch.mapsUrl = value),
  ),
  ...ownSlots<Row>(data),
});

const restaurantTable = (data: ProposalData): Table<Restaurant, PlaceChange> => ({
  ...placeSlots<Restaurant>(data),
  cuisine: slot(
    (row) => row.cuisine ?? '',
    (patch, value) => void (patch.cuisine = value),
  ),
  price_level: slot(
    (row) => String(row.priceLevel ?? ''),
    (patch, value) => void (patch.priceLevel = orNull(value) as Restaurant['priceLevel'] | null),
  ),
  tags: slot(
    (row) => row.tags.join(', '),
    (patch, value) => void (patch.tags = changeList(value)),
  ),
  notes: slot(
    (row) => row.notes ?? '',
    (patch, value) => void (patch.notes = value),
  ),
});

const activityTable = (
  data: ProposalData,
): Table<ProposalData['activities'][number], PlaceChange> => ({
  ...placeSlots<ProposalData['activities'][number]>(data),
  kind: slot(
    (row) => data.activityKinds.find((kind) => kind.id === row.kindId)?.name ?? '',
    (patch, value) => {
      patch.kindId = value
        ? named(data.activityKinds, (row) => row.name, value, 'Die Art').id
        : null;
    },
  ),
  icon: slot(
    (row) => ACTIVITY_ICONS.find((icon) => icon.name === row.icon)?.label ?? '',
    (patch, value) => {
      patch.icon = value ? named(ACTIVITY_ICONS, (icon) => icon.label, value, 'Symbol').name : null;
    },
  ),
  place_name: slot(
    (row) => row.placeName ?? '',
    (patch, value) => void (patch.placeName = value),
  ),
  description: slot(
    (row) => row.description ?? '',
    (patch, value) => void (patch.description = value),
  ),
  remembered: slot(
    (row) => yesNo(row.remembered),
    (patch, value) => void (patch.remembered = yes(value)),
  ),
});

const calendarTable = (data: ProposalData): Table<MealPlanEntry, EntryChange> => ({
  date: slot(
    (row) => row.date ?? '',
    (patch, value) => void (patch.date = value || null),
  ),
  slot: slot(
    (row) => data.mealSlots.find((entry) => entry.id === row.slotId)?.name ?? '',
    (patch, value) => {
      const slotRow = matchMealSlot(data.mealSlots, value);
      if (!slotRow) throw new Problem(`Die Tageszeit „${value}“ gibt es nicht`);
      patch.slotId = slotRow.id;
    },
  ),
  starts_at: slot(
    (row) => row.startsAt ?? '',
    (patch, value, row) => {
      if (row?.kind !== 'restaurant' && row?.kind !== 'activity')
        throw new Problem('Eine Uhrzeit gibt es nur bei Restaurant und Aktivität');
      patch.startsAt = value || null;
    },
  ),
  title: slot(
    (row) => row.text ?? '',
    (patch, value, row) => {
      if (row?.kind !== 'text') throw new Problem('Nur ein Freitext hat einen eigenen Text');
      patch.text = value;
    },
  ),
  note: slot(
    (row) => row.note ?? '',
    (patch, value) => void (patch.note = value),
  ),
  notes: slot(
    (row) => row.notes ?? '',
    (patch, value) => void (patch.notes = value),
  ),
  guests: slot(
    (row) => String(row.guests),
    (patch, value) => void (patch.guests = Number(value)),
  ),
  people: slot(
    (row) => memberNames(row.eaterIds, data),
    (patch, value) => void (patch.eaterIds = memberIds(value, data)),
  ),
  cook: slot(
    (row) => memberNames(row.cookId ? [row.cookId] : [], data),
    (patch, value) => void (patch.cookId = memberIds(value, data)[0] ?? null),
  ),
  portions: slot(
    (row) => String(row.portions),
    (patch, value, row) => {
      if (row && row.variants.length > 1)
        throw new Problem('Portionen je Variante änderst du im Kalender');
      patch.portions = Number(value);
    },
  ),
  not_done: slot(
    (row) => yesNo(row.notDone === true),
    (patch, value) => void (patch.notDone = yes(value)),
  ),
  my_stars: slot(
    (row) => String(row.ratings?.[data.memberId] ?? ''),
    (patch, value, row) => {
      if (!row || !canRateVisit(row, data.memberId, data.today))
        throw new Problem('Diesen Besuch kannst du nicht bewerten');
      patch.stars = Number(value);
    },
  ),
});

const articleTable = (data: ProposalData): Table<Article, ArticleChange> => ({
  name: slot(
    (row) => row.name,
    (patch, value) => void (patch.name = value),
  ),
  area: slot(
    (row) => data.areas.find((area) => area.id === row.areaId)?.name ?? '',
    (patch, value) => {
      patch.areaId = value ? named(data.areas, (row) => row.name, value, 'Den Bereich').id : null;
    },
  ),
  diet: slot(
    (row) => row.diet,
    (patch, value) => void (patch.diet = value as Diet),
  ),
  synonyms: slot(
    (row) => row.synonyms.join(', '),
    (patch, value) => void (patch.synonyms = changeList(value)),
  ),
  is_pantry: slot(
    (row) => yesNo(row.isPantry),
    (patch, value) => void (patch.isPantry = yes(value)),
  ),
  shopping_rule: slot(
    (row) => row.defaultShoppingRule ?? '',
    (patch, value) => void (patch.shoppingRule = (value || null) as ShoppingRule | null),
  ),
});

const recurringTable: Table<RecurringItem, RecurringChange> = {
  amount: slot(
    (row) => amountText(row),
    (patch, value) => void (patch.amount = amountOf(value)),
  ),
  rule: slot(
    (row) => rhythmText(row.rule) ?? '',
    (patch, value) => void (patch.rule = recurringRule(value)),
  ),
  note: slot(
    (row) => row.note ?? '',
    (patch, value) => void (patch.note = value),
  ),
  paused: slot(
    (row) => yesNo(row.paused),
    (patch, value) => void (patch.paused = yes(value)),
  ),
};

const choreTable = (data: ProposalData): Table<Chore, ChoreChange> => ({
  title: slot(
    (row) => row.title,
    (patch, value) => void (patch.title = value),
  ),
  room: slot(
    (row) => row.room ?? '',
    (patch, value) => void (patch.room = value),
  ),
  recurrence: slot(
    (row) => rhythmText(row.recurrence) ?? '',
    (patch, value) => void (patch.recurrence = parseRhythm(value)),
  ),
  assignment: slot(
    (row) => assignmentText(row.assignment, data),
    (patch, value) => void (patch.assignment = assignmentOf(value, data)),
  ),
  effort: slot(
    (row) => String(row.effort),
    (patch, value) => void (patch.effort = Number(value) as 1 | 2 | 3),
  ),
  next_due_on: slot(
    (row) => row.nextDueOn ?? '',
    (patch, value) => {
      if (value < data.today) throw new Problem('Der Tag liegt in der Vergangenheit');
      patch.nextDueOn = value;
    },
  ),
  due_time: slot(
    (row) => row.dueTime ?? '',
    (patch, value) => void (patch.dueTime = value || null),
  ),
  remind: slot(
    (row) => yesNo(row.remindAtDueTime !== false),
    (patch, value) => void (patch.remind = yes(value)),
  ),
  notice_days: slot(
    (row) => String(row.noticeDaysBefore ?? ''),
    (patch, value) => void (patch.noticeDays = orNull(value)),
  ),
  active_months: slot(
    (row) => (row.activeMonths ?? []).join(', '),
    (patch, value) => {
      const months = changeList(value).map(Number);
      if (months.some((month) => !Number.isInteger(month) || month < 1 || month > 12))
        throw new Problem('Monate sind Zahlen von 1 bis 12');
      patch.activeMonths = months;
    },
  ),
});

const tripTable = (data: ProposalData): Table<Trip, TripChange> => ({
  kind: slot(
    (row) => (row.kind === 'holiday' ? 'Urlaub' : 'Reise'),
    (patch, value) => void (patch.kind = value === 'Urlaub' ? 'holiday' : 'trip'),
  ),
  from_on: slot(
    (row) => row.from,
    (patch, value) => void (patch.from = value),
  ),
  to_on: slot(
    (row) => row.to,
    (patch, value) => void (patch.to = value),
  ),
  people: slot(
    (row) =>
      memberNames(
        row.members.map((member) => member.memberId),
        data,
      ),
    (patch, value) => void (patch.memberIds = memberIds(value, data)),
  ),
  note: slot(
    (row) => row.note ?? '',
    (patch, value) => void (patch.note = value),
  ),
  draft: slot(
    (row) => yesNo(row.draft === true),
    (patch, value) => void (patch.draft = yes(value)),
  ),
});

const day = (value: string) =>
  /^\d{4}-\d{2}-\d{2}$/.test(value) ? `${weekdayShort(value)} ${formatShortDate(value)}` : value;
const shown = (value: string) => {
  const text = day(value).replace(/\s+/g, ' ');
  return text === '' ? 'leer' : text.length > 60 ? `${text.slice(0, 59)}…` : text;
};

/** "Art: Museum", "Adresse: Neue Straße 1 statt Alte Straße 2". */
function line(entity: ChangeEntity, field: string, value: string, before: string): string {
  const label = CHANGE_FIELDS[entity][field]?.label ?? field;
  return `${label}: ${shown(value)}${before ? ` statt ${shown(before)}` : ''}`;
}

const hostOf = (url: string) =>
  (/^https?:\/\/(?:[^/?#@]*@)?([^/?#:]+)/i.exec(url)?.[1] ?? '').toLowerCase();

/**
 * Security check G3, finding 1: emptying a filled field, a link over plain http or a link to
 * another host than the one it replaces is never ticked with the others.
 */
function destroys(entity: ChangeEntity, field: string, value: string, now: string): boolean {
  if (value === '') return now !== '';
  // Spec 0103: "Butter =" empties the amount of an ingredient that has one.
  if (CHANGE_FIELDS[entity][field]?.check.type === 'pair')
    return changePair(value)?.value === '' && now !== '';
  if (CHANGE_FIELDS[entity][field]?.check.type !== 'link') return false;
  return !/^https:\/\//i.test(value) || (now !== '' && hostOf(now) !== hostOf(value));
}

interface Found<Row> {
  row: Row | undefined;
  title: string;
}

/** A problem of the whole change at one field ("bis" before "von"): nothing runs then. */
type Blocking<Row, Patch> = (patch: Patch, row: Row | undefined) => FieldProblem | undefined;

function build<Row, Patch extends object>(
  action: AgentAction,
  found: Found<Row>,
  table: Table<Row, Patch>,
  command: (patch: Patch) => ChangeCommand,
  options: {
    before?: (field: string, value: string) => string;
    blocking?: Blocking<Row, Patch>;
    /** Fields a new entry needs that the agent left out, and the line that says so. */
    missing?: { fields: string[]; problem: string };
  } = {},
): ResolvedEntry {
  const entity = action.entity!;
  const create = action.kind === 'create_entry';
  const patch = {} as Patch;
  const lines: string[] = [];
  const entry = { title: found.title, destructive: false };
  const seen = JSON.stringify([found.row ?? null]);
  const problems: FieldProblem[] = [];
  (action.fields ?? ([] as AgentFieldChange[])).forEach(({ field, value, problem }, index) => {
    // Spec 0103: a value the edge function refused is shown to fix, never put.
    if (problem) {
      problems.push({ index, field, value, problem });
      return;
    }
    const own = Object.hasOwn(table, field) ? table[field] : undefined;
    if (!own) return;
    const now = found.row ? own.now(found.row) : '';
    if (found.row && now !== '' && now === value) return;
    if (found.row && now === '' && value === '') return;
    const was = JSON.stringify(patch);
    try {
      own.put(patch, value, found.row);
    } catch (error) {
      if (!(error instanceof Problem)) throw error;
      for (const key of Object.keys(patch)) delete (patch as Record<string, unknown>)[key];
      Object.assign(patch, JSON.parse(was) as Patch);
      problems.push({ index, field, value, problem: error.message });
      return;
    }
    if (JSON.stringify(patch) === was) return;
    const before = options.before?.(field, value) ?? now;
    lines.push(line(entity, field, value, before));
    if (destroys(entity, field, value, before)) entry.destructive = true;
  });
  const missing = (options.missing?.fields ?? []).map((field): FieldProblem => ({
    index: -1,
    field,
    value: '',
    problem: 'Fehlt',
  }));
  const blocked = options.blocking?.(patch, found.row);
  const all = [...problems, ...(blocked ? [blocked] : []), ...missing];
  const detail = [...(found.row ? [] : ['Neu anlegen']), ...lines].join(' · ');
  const fieldProblems = {
    ...(all.length > 0 ? { fieldProblems: all } : {}),
    ...(lines.length > 0 ? { changes: lines } : {}),
  };
  const changes = Object.keys(patch).length > 0;
  // A new entry waits for every field, a change runs without the ones to fix (REQ-002).
  if (missing.length > 0 || blocked || (all.length > 0 && (create || !changes))) {
    // One reason by its words; several by their number, so none hides behind another.
    const problem =
      missing.length === all.length && options.missing
        ? options.missing.problem
        : all.length > 1
          ? `${all.length} Angaben passen nicht`
          : all[0]!.problem;
    return { ...entry, detail: detail || 'Ändern', problem, seen, ...fieldProblems };
  }
  if (found.row && !changes)
    return { ...entry, detail: detail || 'Keine Änderung', problem: 'Ist schon so', seen };
  return { ...entry, detail, command: command(patch), seen, ...fieldProblems };
}

/** "Bis" before "von", at the field the change names (spec 0103, AC-015). */
const tripOrder =
  (action: AgentAction): Blocking<Trip, TripChange> =>
  (patch, row) => {
    const from = patch.from ?? row?.from;
    const to = patch.to ?? row?.to;
    if (!from || !to || to >= from) return undefined;
    const fields = action.fields ?? [];
    const index = fields.findIndex(({ field }) => field === (patch.to ? 'to_on' : 'from_on'));
    const at = fields[index];
    return at
      ? { index, field: at.field, value: at.value, problem: '„Bis“ liegt vor „Von“' }
      : undefined;
  };

const GONE: Record<ChangeEntity, string> = {
  recipe: 'Das Rezept gibt es nicht',
  restaurant: 'Das Restaurant gibt es nicht',
  activity: 'Die Aktivität gibt es nicht',
  calendar: 'Den Eintrag gibt es nicht',
  article: 'Den Artikel gibt es nicht',
  recurring: 'Den Dauerposten gibt es nicht',
  chore: 'Die Aufgabe gibt es nicht',
  trip: 'Diesen Eintrag gibt es nicht',
};

function entryTitle(entry: MealPlanEntry, data: ProposalData): string {
  return (
    data.recipes.find((row) => row.id === entry.recipeId)?.title ??
    data.restaurants.find((row) => row.id === entry.restaurantId)?.name ??
    data.activities.find((row) => row.id === entry.activityId)?.name ??
    entry.text ??
    'Reste'
  );
}

/** `change_entry` and `create_entry` in the household's data, with the command or why not. */
export function resolveChange(action: AgentAction, data: ProposalData): ResolvedEntry {
  const { entity, name } = action;
  const create = action.kind === 'create_entry';
  const failed = (problem: string): ResolvedEntry => ({
    title: name,
    detail: create ? 'Neu anlegen' : 'Ändern',
    destructive: false,
    problem,
    seen: '',
  });
  if (!entity) return failed('Geht nicht');
  const gone = () => failed(GONE[entity]);
  const exists = () => failed('Habt ihr schon');
  const byId = <T extends { id: Id }>(rows: readonly T[], title?: (row: T) => string) => {
    if (create) return undefined;
    const row = rows.find((candidate) => candidate.id === action.id);
    if (row || !title) return row;
    // The model copies long ids and now and then misses a digit: then the own entry that alone has
    // exactly this name. The card shows its title, so nobody changes another one unseen.
    const hits = rows.filter((candidate) => same(title(candidate), name));
    return hits.length === 1 ? hits[0] : undefined;
  };
  const id = (row: { id: Id } | undefined) => (row ? { id: row.id } : {});
  switch (entity) {
    case 'recipe': {
      const row = byId(data.recipes, (entry) => entry.title);
      if (!row) return gone();
      const part = (field: string, value: string) => {
        const pair = field.startsWith('ingredient_') ? changePair(value) : undefined;
        if (!pair) return undefined;
        return ingredientRows(row, pair.name, data)
          .map((entry) => (field === 'ingredient_amount' ? entry.amount?.text : entry.group) ?? '')
          .filter(Boolean)
          .join(' / ');
      };
      return build(
        action,
        { row, title: row.title },
        recipeTable(data),
        (patch) => ({ type: 'change', entity, id: row.id, patch }),
        {
          before: (field, value) => part(field, value) ?? recipeTable(data)[field]?.now(row) ?? '',
        },
      );
    }
    case 'restaurant': {
      const row = byId(data.restaurants, (entry) => entry.name);
      if (!row && !create) return gone();
      if (create && data.restaurants.some((other) => same(other.name, name))) return exists();
      return build(action, { row, title: row?.name ?? name }, restaurantTable(data), (patch) => ({
        type: 'change',
        entity,
        ...id(row),
        patch: row ? patch : { ...patch, name },
      }));
    }
    case 'activity': {
      const row = byId(data.activities, (entry) => entry.name);
      if (!row && !create) return gone();
      if (create && data.activities.some((other) => same(other.name, name))) return exists();
      return build(action, { row, title: row?.name ?? name }, activityTable(data), (patch) => ({
        type: 'change',
        entity,
        ...id(row),
        patch: row ? patch : { ...patch, name },
      }));
    }
    case 'calendar': {
      const row = byId(data.planEntries);
      if (!row) return gone();
      const title = [entryTitle(row, data), row.date ? day(row.date) : 'vorgemerkt'].join(' · ');
      return build(action, { row, title }, calendarTable(data), (patch) => ({
        type: 'change',
        entity,
        id: row.id,
        patch,
      }));
    }
    case 'article': {
      const row = byId(data.articles, (entry) => entry.name);
      if (!row && !create) return gone();
      if (create && findArticleByName(name, [...data.articles])) return exists();
      return build(action, { row, title: row?.name ?? name }, articleTable(data), (patch) => ({
        type: 'change',
        entity,
        ...id(row),
        patch: row ? patch : { ...patch, name },
      }));
    }
    case 'recurring': {
      const row = byId(data.recurringItems);
      if (!row && !create) return gone();
      const articleName = data.articles.find((article) => article.id === row?.articleId)?.name;
      if (create) {
        const article = findArticleByName(name, [...data.articles]);
        if (article && data.recurringItems.some((other) => other.articleId === article.id))
          return failed('Dafür gibt es schon einen Dauerposten');
      }
      return build(
        action,
        { row, title: articleName ?? name },
        recurringTable,
        (patch) => ({ type: 'change', entity, ...id(row), name, patch }),
        create ? { missing: missingOf(action, 'Der Rhythmus fehlt') } : {},
      );
    }
    case 'chore': {
      const row = byId(data.chores, (entry) => entry.title);
      if (!row && !create) return gone();
      if (create && data.chores.some((other) => same(other.title, name))) return exists();
      return build(action, { row, title: row?.title ?? name }, choreTable(data), (patch) => ({
        type: 'change',
        entity,
        ...id(row),
        patch: row ? patch : { title: name, ...patch },
      }));
    }
    case 'trip': {
      const row = byId(data.trips);
      if (!row && !create) return gone();
      const title = row ? [row.note ?? 'Reise', day(row.from)].join(' · ') : name;
      return build(
        action,
        { row, title },
        tripTable(data),
        (patch) => ({
          type: 'change',
          entity,
          ...id(row),
          patch: row ? patch : { note: name, ...patch },
        }),
        {
          blocking: tripOrder(action),
          ...(create ? { missing: missingOf(action, 'Zeitraum und Personen fehlen') } : {}),
        },
      );
    }
  }
}

/** What a new entry of a kind cannot be without (spec 0103, AC-003). */
const NEEDED_ON_CREATE: Partial<Record<ChangeEntity, readonly string[]>> = {
  trip: ['from_on', 'to_on', 'people'],
  recurring: ['rule'],
};

function missingOf(action: AgentAction, problem: string): { fields: string[]; problem: string } {
  const given = new Set((action.fields ?? []).map(({ field }) => field));
  const needed = action.entity ? (NEEDED_ON_CREATE[action.entity] ?? []) : [];
  return { fields: needed.filter((field) => !given.has(field)), problem };
}

/** The rows of `ingredientsOf`, none when there are none. */
function ingredientRows(recipe: Recipe, name: string, data: ProposalData) {
  try {
    return ingredientsOf(recipe, name, data);
  } catch (error) {
    if (error instanceof Problem) return [];
    throw error;
  }
}

/** One field of the window "Angaben korrigieren" (spec 0103, REQ-001). */
export interface EditableField {
  /** Its place in the action's fields; -1 for one a new entry needs and the agent left out. */
  index: number;
  field: string;
  label: string;
  value: string;
  problem?: string;
  /** Values to pick: members, Tageszeiten, kinds …; for a pair the ingredients on its left. */
  choices: string[];
  /** Picking adds to a list ("wer") instead of replacing the value. */
  multi: boolean;
  /** "Zutat = Wert": two inputs. */
  pair: boolean;
  /** A new entry cannot be without it: no "Weglassen". */
  required: boolean;
  /** A text of more than one line (description, notes). */
  long: boolean;
  /** A day: shown and typed as "24.12.2026", with the calendar beside it. */
  date: boolean;
  placeholder?: string;
}

const PLACEHOLDER: Partial<Record<string, string>> = {
  date: '24.12.2026',
  time: '18:30',
  link: 'https://…',
  stars: '4,5',
  rhythm: 'jeden Samstag',
  lead: '8 Std. vorher: …',
};

function choicesOf(
  action: AgentAction,
  field: string,
  data: ProposalData,
): { choices: string[]; multi: boolean } {
  const entity = action.entity!;
  const check = CHANGE_FIELDS[entity][field]?.check;
  const members = data.members.map((member) => member.name);
  if (field === 'people') return { choices: members, multi: true };
  if (field === 'cook') return { choices: members, multi: false };
  if (field === 'assignment')
    return { choices: [...members, 'zusammen', 'egal wer'], multi: false };
  if (entity === 'calendar' && field === 'slot')
    return {
      choices: [...data.mealSlots].sort((a, b) => a.sort - b.sort).map((slot) => slot.name),
      multi: false,
    };
  if (entity === 'activity' && field === 'kind')
    return { choices: data.activityKinds.map((kind) => kind.name), multi: false };
  if (entity === 'article' && field === 'area')
    return { choices: data.areas.map((area) => area.name), multi: false };
  if (check?.type === 'one') return { choices: [...check.values], multi: false };
  if (check?.type === 'yesNo') return { choices: ['ja', 'nein'], multi: false };
  if (check?.type === 'pair') {
    const recipe =
      data.recipes.find((row) => row.id === action.id) ??
      data.recipes.find((row) => same(row.title, action.name));
    const names = (recipe?.ingredients ?? []).flatMap(
      (row) => data.articles.find((article) => article.id === row.articleId)?.name ?? [],
    );
    return { choices: [...new Set(names)], multi: false };
  }
  return { choices: [], multi: false };
}

/**
 * The fields of a change line to correct (spec 0103, REQ-001): every field it has, each with its
 * problem, then the fields a new entry needs and the agent left out.
 */
export function editableChange(
  action: AgentAction,
  entry: ResolvedEntry,
  data: ProposalData,
): EditableField[] {
  const entity = action.entity;
  if (!entity) return [];
  const problems = entry.fieldProblems ?? [];
  const field = (index: number, name: string, value: string): EditableField => {
    const own = CHANGE_FIELDS[entity][name];
    const check = own?.check.type ?? 'text';
    const problem = problems.find(
      (candidate) => candidate.index === index && candidate.field === name,
    )?.problem;
    return {
      index,
      field: name,
      label: own?.label ?? name,
      value: check === 'date' ? germanDay(value) : value,
      ...(problem ? { problem } : {}),
      ...choicesOf(action, name, data),
      pair: check === 'pair',
      required: action.kind === 'create_entry' && (NEEDED_ON_CREATE[entity] ?? []).includes(name),
      long: own?.check.type === 'text' && own.check.max > 200,
      date: check === 'date',
      ...(PLACEHOLDER[check] ? { placeholder: PLACEHOLDER[check] } : {}),
    };
  };
  return [
    ...(action.fields ?? []).map(({ field: name, value }, index) => field(index, name, value)),
    ...problems
      .filter((problem) => problem.index === -1)
      .map((problem) => field(-1, problem.field, '')),
  ];
}

/**
 * The line with the person's values (spec 0103, AC-002). Each value goes through the field's
 * check again: one that still does not fit keeps its problem and is never written.
 */
export function editChangeAction(
  action: AgentAction,
  fields: readonly { field: string; value: string }[],
  /** For a day typed without a year. */
  today?: string,
): AgentAction {
  const entity = action.entity;
  return {
    ...action,
    fields: fields.map(({ field, value }) => {
      const checked = entity
        ? checkChangeValue(entity, field, value, today)
        : { problem: 'Geht nicht' };
      return 'value' in checked
        ? { field, value: checked.value }
        : { field, value: value.slice(0, 4000), problem: checked.problem };
    }),
  };
}

/**
 * What is left of a change after its valid part ran (spec 0103, REQ-002): only the fields to
 * fix; undefined when nothing is left or the line created an entry.
 */
export function restOfChange(action: AgentAction, entry: ResolvedEntry): AgentAction | undefined {
  if (action.kind !== 'change_entry' || !entry.command) return undefined;
  const indexes = new Set((entry.fieldProblems ?? []).map((problem) => problem.index));
  const fields = (action.fields ?? []).filter((_, index) => indexes.has(index));
  return fields.length > 0 ? { ...action, fields } : undefined;
}
