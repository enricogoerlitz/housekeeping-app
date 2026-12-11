import {
  resolveFormDrafts,
  type DraftCreate,
  type DraftProblem,
  type ResolvedForm,
} from './agent-drafts';
import { parseRhythm, rhythmText } from './agent-rhythm';
import { AMOUNT_NOT_RECOGNIZED, parseItemAmount, type ItemAmount } from './amounts';
import {
  choreDraftErrors,
  choreFieldsOf,
  newChoreDraft,
  type ChoreDraft,
  type ChoreFields,
} from './chore-form';
import { monthShortName } from './calendar';
import { formatShortDate, weekdayShort } from './dates';
import { dietLabel } from './diet';
import { tripKindLabel } from './trips';
import type {
  Area,
  Article,
  Diet,
  Id,
  ISODate,
  Member,
  RecurringRule,
  ShoppingRule,
  TimeOfDay,
  TripKind,
} from './types';

// Spec 0127, REQ-004/REQ-005: a draft of a trip, chore, Dauerposten, article or a place on its own
// in the app. The card resolves it against the cache with the edge function's rules
// (resolveFormDrafts); `formSeed` is the state the real window opens with ("Vorschlag prüfen"),
// `formWrite` what "n übernehmen" writes – the same command with the same values the window's
// "Anlegen" sends with that state, so the agent has no save path of its own.

/** The household from the cache, as the card and the windows need it. */
export interface FormSeedData {
  members: readonly Member[];
  /** The person: "Wer?" of a trip without people starts with her, as by hand. */
  meId: Id;
  today: ISODate;
  chores: readonly { id: Id; title: string }[];
  articles: readonly Pick<Article, 'id' | 'name' | 'synonyms'>[];
  areas: readonly Pick<Area, 'id' | 'name'>[];
  recurringItems: readonly { articleId: Id }[];
  activities: readonly { id: Id; name: string }[];
  restaurants: readonly { id: Id; name: string }[];
}

/**
 * The forms and places on their own against the cache. The amount of a Dauerposten is checked
 * here only, with the app's parser (decision 6).
 */
export function resolveCardForms(
  drafts: Parameters<typeof resolveFormDrafts>[0],
  data: FormSeedData,
): ResolvedForm[] {
  return resolveFormDrafts(drafts, {
    rows: {
      recipe: [],
      restaurant: data.restaurants.map(({ id, name }) => ({ id, name })),
      activity: data.activities.map(({ id, name }) => ({ id, name })),
    },
    members: data.members.map(({ id, name }) => ({ id, name })),
    slots: [],
    chores: data.chores.map(({ id, title }) => ({ id, name: title })),
    articles: data.articles,
    areas: data.areas.map(({ id, name }) => ({ id, name })),
    recurring: data.recurringItems.map((item) => item.articleId),
  }).map((row) => {
    if (row.draft.form !== 'recurring') return row;
    const amount = row.draft.recurring.amount;
    if (amount === undefined || parseItemAmount(amount) !== undefined) return row;
    const problem: DraftProblem = {
      field: 'amount',
      value: amount,
      problem: 'nicht erkannt',
      fix: AMOUNT_NOT_RECOGNIZED,
    };
    return { ...row, problems: [...row.problems, problem], ready: false };
  });
}

/** "Reise eintragen" (TripSheet): its fields. */
export interface TripSeedFields {
  who: Id[];
  range: { from: ISODate; to: ISODate; editing: null };
  note: string;
  draft: boolean;
  kind: TripKind;
}

/** What `createArticle` takes (structurally the api's ArticleInput). */
export interface ArticleSeedInput {
  name: string;
  synonyms?: string[];
  areaId?: Id;
  diet?: Diet;
  isPantry?: boolean;
  defaultShoppingRule?: ShoppingRule;
}

export type FormSeed = { problems: DraftProblem[] } & (
  | { form: 'trip'; fields: TripSeedFields }
  | { form: 'chore'; draft: ChoreDraft; time?: TimeOfDay }
  | {
      form: 'recurring';
      /** The article found; undefined = the search starts with `query` ("„Tahini“ neu anlegen"). */
      articleId: Id | undefined;
      query: string;
      amountText: string;
      note: string;
      rule: RecurringRule | undefined;
    }
  | { form: 'article'; input: ArticleSeedInput }
  | { form: 'activity' | 'restaurant'; create: DraftCreate }
);

function tripFields(row: ResolvedForm & { draft: { form: 'trip' } }, data: FormSeedData) {
  const { trip } = row.draft;
  const from = trip.from ?? data.today;
  return {
    who: row.people.length > 0 ? row.people.map((member) => member.id) : [data.meId],
    range: { from, to: trip.to ?? from, editing: null },
    note: trip.note ?? '',
    draft: trip.planning === true,
    kind: trip.kind ?? 'trip',
  } satisfies TripSeedFields;
}

function choreDraft(
  row: ResolvedForm & { draft: { form: 'chore' } },
  data: FormSeedData,
): ChoreDraft {
  const { chore } = row.draft;
  const base = newChoreDraft(data.today, data.meId);
  const rule = chore.rhythm ? parseRhythm(chore.rhythm) : undefined;
  const rhythm: Partial<ChoreDraft> =
    rule?.type === 'once'
      ? { rhythm: 'once', ...(rule.date ? { onceDate: rule.date } : {}) }
      : rule?.type === 'weekly'
        ? { rhythm: 'weekly', weekdays: [...rule.weekdays], everyWeeks: rule.every }
        : rule?.type === 'monthly'
          ? { rhythm: 'monthly', monthDay: rule.day }
          : rule?.type === 'everyMonths'
            ? { rhythm: 'months', everyMonths: rule.every }
            : rule?.type === 'flexible'
              ? { rhythm: 'flexible', everyDays: rule.everyDays }
              : rule?.type === 'asNeeded'
                ? { rhythm: 'asNeeded' }
                : {};
  const who = row.who;
  // As a tap on "Bei Bedarf" when creating: "Egal", unless the draft says who (rhythmPatch).
  const assignment =
    who?.type === 'fixed'
      ? { assignment: 'fixed' as const, fixedMemberId: who.member.id }
      : who && chore.who
        ? { assignment: who.type }
        : rule?.type === 'asNeeded'
          ? { assignment: 'anyone' as const }
          : { assignment: 'rotating' as const };
  return {
    ...base,
    title: chore.title ?? '',
    room: chore.room ?? '',
    ...rhythm,
    ...assignment,
    effort: String(chore.effort ?? 1) as ChoreDraft['effort'],
    ...(chore.season
      ? { seasonOn: true, seasonFrom: chore.season.from, seasonTo: chore.season.to }
      : {}),
    ...(chore.next_due ? { nextDueOn: chore.next_due } : {}),
    touched: {
      rhythm: rule !== undefined,
      assignment: chore.who !== undefined,
      season: chore.season !== undefined,
      nextDue: chore.next_due !== undefined,
    },
  };
}

function articleInput(row: ResolvedForm & { draft: { form: 'article' } }): ArticleSeedInput {
  const { article } = row.draft;
  return {
    name: article.name ?? '',
    ...(article.synonyms && article.synonyms.length > 0 ? { synonyms: [...article.synonyms] } : {}),
    ...(row.area ? { areaId: row.area.id } : {}),
    ...(article.diet ? { diet: article.diet } : {}),
    ...(article.pantry !== undefined ? { isPantry: article.pantry } : {}),
    ...(article.shopping_rule ? { defaultShoppingRule: article.shopping_rule } : {}),
  };
}

const recurringRuleOf = (text: string | undefined): RecurringRule | undefined => {
  const rule = text ? parseRhythm(text) : undefined;
  return rule?.type === 'weekly' || rule?.type === 'monthly' ? rule : undefined;
};

const isForm = <F extends ResolvedForm['draft']['form']>(
  row: ResolvedForm,
  form: F,
): row is ResolvedForm & { draft: { form: F } } => row.draft.form === form;

/** The real window of the draft, filled ("Vorschlag prüfen"), with what is still to fix. */
export function formSeed(row: ResolvedForm, data: FormSeedData): FormSeed {
  const problems = row.problems;
  if (isForm(row, 'trip')) return { form: 'trip', fields: tripFields(row, data), problems };
  if (isForm(row, 'chore'))
    return {
      form: 'chore',
      draft: choreDraft(row, data),
      ...(row.draft.chore.due_time ? { time: row.draft.chore.due_time } : {}),
      problems,
    };
  if (isForm(row, 'recurring')) {
    const { recurring } = row.draft;
    const article = row.article;
    return {
      form: 'recurring',
      articleId: article?.status === 'linked' ? article.id : undefined,
      query: article?.name ?? recurring.article ?? '',
      amountText: recurring.amount ?? '1',
      note: recurring.note ?? '',
      rule: recurringRuleOf(recurring.rhythm),
      problems,
    };
  }
  if (isForm(row, 'article')) return { form: 'article', input: articleInput(row), problems };
  const draft = row.draft;
  if (draft.form === 'activity' || draft.form === 'restaurant') {
    const values = draft.form === 'activity' ? draft.activity : draft.restaurant;
    const create: DraftCreate = { name: values.name };
    for (const key of ['address', 'description', 'cuisine'] as const) {
      const value = (values as Partial<Record<typeof key, string | null>>)[key];
      if (value) create[key] = value;
    }
    return { form: draft.form, create, problems };
  }
  throw new Error('unknown form');
}

/** What "n übernehmen" writes for a ready row; undefined when the window has to decide. */
export type FormWrite =
  | {
      form: 'trip';
      input: {
        memberIds: Id[];
        from: ISODate;
        to: ISODate;
        note: string;
        bagIds: Id[];
        draft: boolean;
        kind: TripKind;
      };
    }
  | {
      form: 'chore';
      input: ChoreFields & {
        dueTime: TimeOfDay | undefined;
        remindAtDueTime: boolean;
        noticeDaysBefore: number;
      };
    }
  | {
      form: 'recurring';
      /** The article found, or a new one by its name ("„Tahini“ neu anlegen"). */
      article: { id: Id } | { create: string };
      input: { amount: ItemAmount; note: string; rule: RecurringRule; paused: boolean };
    }
  | { form: 'article'; input: ArticleSeedInput }
  | { form: 'activity' | 'restaurant'; input: DraftCreate };

export function formWrite(row: ResolvedForm, data: FormSeedData): FormWrite | undefined {
  if (!row.ready || row.status !== 'new') return undefined;
  const seed = formSeed(row, data);
  switch (seed.form) {
    case 'trip': {
      const { who, range, note, draft, kind } = seed.fields;
      // As "Speichern" of the window without Reisetaschen.
      return {
        form: 'trip',
        input: {
          memberIds: who,
          from: range.from,
          to: range.to,
          note: note.trim(),
          bagIds: [],
          draft,
          kind,
        },
      };
    }
    case 'chore': {
      const errors = choreDraftErrors(seed.draft);
      if (Object.values(errors).some(Boolean)) return undefined;
      // As "Anlegen" with the window's defaults: "Erinnern" on, no Vorwarnung.
      return {
        form: 'chore',
        input: {
          ...choreFieldsOf(seed.draft, [...data.members]),
          dueTime: seed.time,
          remindAtDueTime: true,
          noticeDaysBefore: 0,
        },
      };
    }
    case 'recurring': {
      const amount = parseItemAmount(seed.amountText);
      if (!amount || !seed.rule) return undefined;
      return {
        form: 'recurring',
        article: seed.articleId ? { id: seed.articleId } : { create: seed.query.trim() },
        input: { amount, note: seed.note, rule: seed.rule, paused: false },
      };
    }
    case 'article':
      return { form: 'article', input: seed.input };
    case 'activity':
    case 'restaurant':
      return { form: seed.form, input: seed.create };
  }
}

/** A row of the card (AC-013): "Rom" · "Reise · Mi 3.3.–So 7.3. · Nadja" · "neu". */
export interface FormRow {
  title: string;
  detail: string;
  status: 'neu' | 'gibt es schon' | 'offen';
  /** Saving it creates a new entry ("Prüfen und anlegen"). */
  creates: boolean;
  /** What else it creates, e.g. the article of a Dauerposten. */
  saves?: string;
}

const day = (iso: ISODate) => `${weekdayShort(iso)} ${formatShortDate(iso)}`;

const KIND: Record<'activity' | 'restaurant', string> = {
  activity: 'Aktivität',
  restaurant: 'Restaurant',
};

const VALUE_PREVIEW = 40;

/** "Label: value", the value on one line and cut at 40 characters with "…"; undefined when empty. */
function labelled(label: string, value: string | null | undefined): string | undefined {
  const flat = value?.replace(/\s+/g, ' ').trim();
  if (!flat) return undefined;
  const short = flat.length > VALUE_PREVIEW ? `${flat.slice(0, VALUE_PREVIEW - 1)}…` : flat;
  return `${label}: ${short}`;
}

const SHOPPING_RULE_LABEL: Record<ShoppingRule, string> = {
  count: 'Anzahl',
  recipeAmount: 'Menge des Rezepts',
  skip: 'nie auf die Liste',
};

/** The fields a row would otherwise hide although "n übernehmen" writes them (spec 0127, Risiken). */
const joinSaves = (parts: (string | undefined)[]): string | undefined => {
  const kept = parts.filter((part): part is string => !!part);
  return kept.length > 0 ? kept.join(' · ') : undefined;
};

function rowDetail(row: ResolvedForm): { title: string; detail: string[]; saves?: string } {
  const draft = row.draft;
  switch (draft.form) {
    case 'trip': {
      const { from, to, note, kind } = draft.trip;
      const label = tripKindLabel(kind ?? 'trip');
      return {
        title: note || label,
        detail: [
          label,
          from ? (to && to !== from ? `${day(from)}–${day(to)}` : day(from)) : undefined,
          row.people.map((member) => member.name).join(', ') || undefined,
        ].filter((part): part is string => part !== undefined),
        saves: joinSaves([draft.trip.planning ? 'Entwurf' : undefined]),
      };
    }
    case 'chore': {
      const { chore } = draft;
      const who = row.who;
      return {
        title: draft.chore.title ?? '',
        detail: [
          'Aufgabe',
          draft.chore.rhythm
            ? (rhythmText(parseRhythm(draft.chore.rhythm)) ?? undefined)
            : undefined,
          who?.type === 'fixed'
            ? who.member.name
            : who?.type === 'together'
              ? 'zusammen'
              : who?.type === 'anyone'
                ? 'egal wer'
                : undefined,
        ].filter((part): part is string => part !== undefined),
        saves: joinSaves([
          labelled('Raum', chore.room),
          chore.effort && chore.effort !== 1 ? `Aufwand ${chore.effort}` : undefined,
          chore.season
            ? `Saison: ${monthShortName(chore.season.from - 1)}–${monthShortName(chore.season.to - 1)}`
            : undefined,
          chore.next_due ? `fällig ab ${day(chore.next_due)}` : undefined,
          chore.due_time ? `um ${chore.due_time}` : undefined,
        ]),
      };
    }
    case 'recurring': {
      const article = row.article;
      const name = article?.name ?? draft.recurring.article ?? '';
      return {
        title: name,
        detail: [
          'Dauerposten',
          draft.recurring.amount,
          draft.recurring.note,
          draft.recurring.rhythm
            ? (rhythmText(parseRhythm(draft.recurring.rhythm)) ?? undefined)
            : undefined,
        ].filter((part): part is string => !!part),
        ...(article?.status === 'new' ? { saves: `Artikel „${name}“ wird neu angelegt` } : {}),
      };
    }
    case 'article':
      return {
        title: draft.article.name ?? '',
        detail: [
          'Artikel',
          row.area?.name,
          draft.article.diet ? dietLabel(draft.article.diet) : undefined,
          draft.article.pantry ? 'Vorrat' : undefined,
        ].filter((part): part is string => part !== undefined),
        saves: joinSaves([
          labelled('Andere Namen', draft.article.synonyms?.join(', ')),
          draft.article.shopping_rule
            ? `Einkaufsregel: ${SHOPPING_RULE_LABEL[draft.article.shopping_rule]}`
            : undefined,
        ]),
      };
    case 'activity':
    case 'restaurant': {
      const values = draft.form === 'activity' ? draft.activity : draft.restaurant;
      return {
        title: values.name,
        detail: [KIND[draft.form], values.address ?? undefined].filter(
          (part): part is string => !!part,
        ),
      };
    }
  }
}

export function formRow(row: ResolvedForm): FormRow {
  const { title, detail, saves } = rowDetail(row);
  return {
    title,
    detail: detail.join(' · '),
    status: row.status === 'exists' ? 'gibt es schon' : row.open.length > 0 ? 'offen' : 'neu',
    creates: row.status === 'new',
    ...(saves ? { saves } : {}),
  };
}

/** The draft's fields as each window names them. */
const FORM_FIELD_LABEL: Record<ResolvedForm['draft']['form'], Record<string, string>> = {
  trip: { kind: 'Art', from: 'Von', to: 'Bis', people: 'Wer?', note: 'Notiz', planning: 'Entwurf' },
  chore: {
    title: 'Titel',
    room: 'Raum',
    rhythm: 'Rhythmus',
    who: 'Wer macht es?',
    effort: 'Aufwand',
    next_due: 'Nächstes Mal',
    due_time: 'Uhrzeit',
    season: 'Saison',
  },
  recurring: { article: 'Artikel', amount: 'Menge', note: 'Zusatz', rhythm: 'Rhythmus' },
  article: {
    name: 'Name',
    area: 'Bereich',
    diet: 'Ernährung',
    synonyms: 'Andere Namen',
    pantry: 'Vorrat',
    shopping_rule: 'Einkaufsregel',
  },
  activity: { name: 'Name', address: 'Adresse', description: 'Beschreibung' },
  restaurant: { name: 'Name', address: 'Adresse', cuisine: 'Küche' },
};

/** A problem of a form draft in the person's words: "Notiz zu lang: 600 Zeichen, höchstens 500". */
export function formProblemLine(
  form: ResolvedForm['draft']['form'],
  problem: DraftProblem,
): string {
  const label = FORM_FIELD_LABEL[form][problem.field] ?? problem.field;
  if (problem.problem.startsWith('zu lang')) return `${label} ${problem.problem}`;
  const value = problem.value && !problem.value.endsWith('Zeichen') ? ` „${problem.value}“` : '';
  return `${label}${value}: ${problem.problem}`;
}

type Omitted = { omitted: string };

/**
 * Spec 0127, AC-004: every field the commands behind the windows take and the draft field it comes
 * from, or why the draft has none. The api checks the keys against the commands' inputs.
 */
export const TRIP_FORM_FIELDS = {
  memberIds: 'people',
  from: 'from',
  to: 'to',
  note: 'note',
  draft: 'planning',
  kind: 'kind',
  bagIds: { omitted: 'Reisetaschen wählt die Person im Fenster (Packliste).' },
} as const satisfies Record<keyof Extract<FormWrite, { form: 'trip' }>['input'], string | Omitted>;

export const CHORE_FORM_FIELDS = {
  title: 'title',
  room: 'room',
  recurrence: 'rhythm',
  assignment: 'who',
  effort: 'effort',
  activeMonths: 'season',
  nextDueOn: 'next_due',
  dueTime: 'due_time',
  remindAtDueTime: { omitted: 'Erinnern stellt die Person im Fenster ein (an wie von Hand).' },
  noticeDaysBefore: { omitted: 'Die Vorwarnung stellt die Person im Fenster ein.' },
  lastDoneOn: { omitted: '„Zuletzt erledigt“ weiß nur die Person.' },
  nextAssigneeId: { omitted: '„Als Nächstes dran“ wählt die Person im Fenster.' },
} as const satisfies Record<keyof Extract<FormWrite, { form: 'chore' }>['input'], string | Omitted>;

export const RECURRING_FORM_FIELDS = {
  articleId: 'article',
  amount: 'amount',
  note: 'note',
  rule: 'rhythm',
  paused: {
    omitted: 'Ein neuer Dauerposten ist nicht pausiert; „Pausiert“ stellt die Person ein.',
  },
} as const;

export const ARTICLE_FORM_FIELDS = {
  name: 'name',
  synonyms: 'synonyms',
  areaId: 'area',
  diet: 'diet',
  isPantry: 'pantry',
  defaultShoppingRule: 'shopping_rule',
} as const satisfies Record<keyof ArticleSeedInput, string | Omitted>;
