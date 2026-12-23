import type { SeriesDraft } from './activity-series';
import { portionsFor, changeEaters, type PortionContext, type PortionState } from './entry-edit';
import { orderSlotEntries, withNote } from './meal-plan';
import type { DropTarget } from './plan-move';
import type {
  Activity,
  Course,
  Id,
  ISODate,
  MealPlanEntry,
  PlanEntryVariant,
  Recipe,
  Restaurant,
  SeriesRule,
  TimeOfDay,
} from './types';

// The window "+ Hinzufügen" / "Einplanen" in the calendar (spec 0010, REQ-007; spec 0031,
// REQ-023): search, "Neu", the second step. Its state changes only through addEntryReducer, so a
// new choice starts over and nothing of the one before stays (AC-056).

export interface AddEntryTarget {
  /** null = "Vormerken" without a day. */
  date: ISODate | null;
  slotId: Id;
  /**
   * false when added to a day as a whole ("+ Hinzufügen" under a day on phones): the title has no
   * Tageszeit and the second step preselects `slotId`, the last one ("Abend", spec 0010, REQ-007).
   */
  slotChosen?: boolean;
}

export type AddEntryTab =
  'all' | 'leftovers' | 'recipes' | 'collections' | 'restaurants' | 'activities';
export type AddEntryCreating = 'recipe' | 'collection' | 'restaurant' | 'activity';
export type AddEntryChoice =
  | { kind: 'recipe'; recipe: Recipe }
  | { kind: 'restaurant'; restaurant: Restaurant }
  | { kind: 'activity'; activity: Activity }
  | { kind: 'text' }
  | { kind: 'leftovers'; source: MealPlanEntry; title: string };

export interface AddEntryState {
  target: AddEntryTarget;
  tab: AddEntryTab;
  query: string;
  choice?: AddEntryChoice;
  creating?: AddEntryCreating;
  day: ISODate | null;
  slotId: Id;
  slotChosen: boolean;
  /** "Ohne Tag vormerken"; always on without a day. */
  later: boolean;
  note: string;
  noteError?: string;
  /** "Notiz" (spec 0071, REQ-011), several lines. */
  notes: string;
  /** "Uhrzeit (optional)", sent only for restaurants and activities. */
  startsAt?: TimeOfDay;
  /** "bis" (spec 0096, REQ-001), as startsAt. */
  endsAt?: TimeOfDay;
  olderLeftovers: boolean;
  /** Who eats and how much: eaters, guests, portions and the split over variants. */
  portions: PortionState;
  cookId?: Id;
  /** "Was gibt es?" of free text. */
  text: string;
  error?: string;
  /** The title and servings of a new recipe or collection. */
  newTitle: string;
  newTitleError?: string;
  newServings: number;
}

/** Members and articles for the split of portions; the recipe comes from the choice. */
export type AddEntryContext = Omit<PortionContext, 'recipe'>;

/**
 * Spec 0123, REQ-005: the values of an agent's draft for the second step, set after the choice
 * (agent-draft-seed.ts). `eaterIds` and `guests` undefined keep those of the choice.
 */
export interface AddEntryDraftValues {
  day: ISODate | null;
  slotId?: Id;
  note: string;
  notes: string;
  startsAt?: TimeOfDay;
  endsAt?: TimeOfDay;
  eaterIds?: Id[];
  guests?: number;
  cookId?: Id;
  text?: string;
}

export type AddEntryAction =
  | { type: 'setTab'; tab: AddEntryTab }
  | { type: 'setQuery'; query: string }
  /** `eaterIds`: everyone at home that day (defaultEaterIds). */
  | {
      type: 'choose';
      choice: AddEntryChoice;
      eaterIds: Id[];
      context: AddEntryContext;
      /** The household's first Tageszeit, for breakfast (I-16). */
      firstSlotId?: Id;
      /**
       * Spec 0215, REQ-016 (L14-07): leftovers added to a day as a whole start in this free meal
       * (`freeSlotFor`) instead of the last one, which may hold a dish already.
       */
      freeSlotId?: Id;
    }
  | { type: 'backToSearch' }
  | { type: 'startCreating'; kind: AddEntryCreating }
  | { type: 'stopCreating' }
  | { type: 'setDay'; day: ISODate }
  | { type: 'chooseSlot'; slotId: Id }
  | { type: 'toggleLater' }
  | { type: 'setNote'; note: string }
  | { type: 'noteFailed'; error: string }
  | { type: 'setNotes'; notes: string }
  | { type: 'setStartsAt'; startsAt: TimeOfDay | undefined }
  | { type: 'setEndsAt'; endsAt: TimeOfDay | undefined }
  | { type: 'toggleOlderLeftovers' }
  | { type: 'setEaters'; eaterIds: Id[]; context: AddEntryContext }
  | { type: 'setGuests'; guests: number; context: AddEntryContext }
  | { type: 'setPortions'; portions: PortionState }
  | { type: 'setCook'; cookId: Id | undefined }
  | { type: 'setText'; text: string }
  /** "Einplanen": shows the hint of what is missing. */
  | { type: 'save' }
  | { type: 'fail'; error: string }
  | { type: 'setNewTitle'; title: string }
  | { type: 'newTitleFailed'; error: string }
  | { type: 'setNewServings'; servings: number }
  /** Spec 0123: an agent's draft fills the second step ("Vorschlag prüfen"). */
  | { type: 'applyDraft'; values: AddEntryDraftValues; context: AddEntryContext };

const NO_PORTIONS: PortionState = { eaterIds: [], guests: 0, portions: 0, variants: [] };

export const TEXT_MISSING = 'Bitte etwas eintragen';

/** A fresh window; with `activity` ("Einplanen" on an activity) that activity is chosen. */
export function initialAddEntryState(
  target: AddEntryTarget,
  options: { servings: number; activity?: Activity },
): AddEntryState {
  return {
    target,
    tab: 'all',
    query: '',
    choice: options.activity ? { kind: 'activity', activity: options.activity } : undefined,
    day: target.date,
    slotId: target.slotId,
    slotChosen: target.slotChosen !== false,
    later: target.date === null,
    note: '',
    notes: '',
    olderLeftovers: false,
    portions: NO_PORTIONS,
    text: '',
    newTitle: '',
    newServings: options.servings,
  };
}

/**
 * Spec 0180, REQ-008 (E8-10): which step of „Hinzufügen“ the window shows, as a key for its scroll
 * place (`Sheet` `contentKey`): the search, a form to create something, or what was chosen to
 * plan. Another step starts at the top; typing in one keeps its place.
 */
export function addEntryStepKey(state: AddEntryState): string {
  if (state.creating) return `create:${state.creating}`;
  const { choice } = state;
  if (!choice) return 'search';
  if (choice.kind === 'recipe') return `recipe:${choice.recipe.id}`;
  if (choice.kind === 'restaurant') return `restaurant:${choice.restaurant.id}`;
  if (choice.kind === 'activity') return `activity:${choice.activity.id}`;
  if (choice.kind === 'leftovers') return `leftovers:${choice.source.id}`;
  return 'text';
}

/**
 * Spec 0174, REQ-001 (F6-04, decision 3): whether closing „Hinzufügen“ or „Einplanen“ loses
 * something typed or chosen since it opened: text, a time or guests. A search or a choice alone is
 * back with one tap and does not count.
 */
export function addEntryChanged(state: AddEntryState, opened: AddEntryState): boolean {
  const typed = (of: AddEntryState) =>
    [of.note, of.notes, of.text, of.newTitle].map((t) => t.trim());
  return (
    JSON.stringify(typed(state)) !== JSON.stringify(typed(opened)) ||
    state.startsAt !== opened.startsAt ||
    state.endsAt !== opened.endsAt ||
    state.portions.guests !== opened.portions.guests
  );
}

/**
 * "Duplizieren" (spec 0096, REQ-004): the window "Hinzufügen" in its second step with what the
 * entry has: the choice, day (or "vormerken"), Tageszeit, times, Zusatz, Notiz, free text, people
 * with guests, portions and variants (`portions`, as the entry window shows them) and the cook.
 */
export function duplicateEntryState(
  entry: MealPlanEntry,
  choice: AddEntryChoice,
  options: { servings: number; portions: PortionState },
): AddEntryState {
  return {
    ...initialAddEntryState({ date: entry.date, slotId: entry.slotId }, options),
    choice,
    note: entry.note ?? '',
    notes: entry.notes ?? '',
    text: entry.kind === 'text' ? (entry.text ?? '') : '',
    startsAt: entry.startsAt,
    endsAt: entry.endsAt,
    cookId: entry.cookId,
    portions: options.portions,
  };
}

/**
 * Which Tageszeit a recipe opens with when none was tapped: the first ("Vormittag") for
 * breakfast, else the last ("Abend") (iPhone click-through, review 0003, I-16).
 */
export function slotSideFor(course: Course | undefined): 'first' | 'last' {
  return course === 'breakfast' ? 'first' : 'last';
}

const recipeOf = (choice: AddEntryChoice | undefined): Recipe | undefined =>
  choice?.kind === 'recipe' ? choice.recipe : undefined;

export function addEntryReducer(state: AddEntryState, action: AddEntryAction): AddEntryState {
  switch (action.type) {
    case 'setTab':
      return { ...state, tab: action.tab };
    case 'setQuery':
      return { ...state, query: action.query };
    case 'choose': {
      // Spec 0031, AC-056: a new choice starts from the window's Tageszeit and everyone at home.
      const recipe = recipeOf(action.choice);
      // Added to a day as a whole: breakfast starts in the first Tageszeit (I-16).
      const breakfastFirst =
        state.target.slotChosen === false &&
        action.firstSlotId !== undefined &&
        slotSideFor(recipe?.course) === 'first';
      return {
        ...state,
        choice: action.choice,
        creating: undefined,
        slotId: breakfastFirst
          ? (action.firstSlotId ?? state.target.slotId)
          : state.target.slotChosen === false && action.choice.kind === 'leftovers'
            ? (action.freeSlotId ?? state.target.slotId)
            : state.target.slotId,
        slotChosen: state.target.slotChosen !== false,
        portions: portionsFor(action.eaterIds, 0, { ...action.context, recipe }),
        startsAt: undefined,
        endsAt: undefined,
        cookId: undefined,
        error: undefined,
        noteError: undefined,
        text: action.choice.kind === 'text' ? state.query.trim() : state.text,
      };
    }
    case 'backToSearch':
      return { ...state, choice: undefined, creating: undefined };
    case 'startCreating': {
      // What was searched for is usually the name of the new thing.
      const named = action.kind === 'recipe' || action.kind === 'collection';
      return {
        ...state,
        creating: action.kind,
        newTitle: named && !state.newTitle ? state.query.trim() : state.newTitle,
      };
    }
    case 'stopCreating':
      return { ...state, creating: undefined };
    case 'setDay':
      return { ...state, day: action.day };
    case 'chooseSlot':
      return { ...state, slotId: action.slotId, slotChosen: true };
    case 'toggleLater':
      // Spec 0030, REQ-008: "Wer isst mit?" does not depend on the day, so a choice made stays.
      return { ...state, later: !state.later };
    case 'setNote':
      return { ...state, note: action.note, noteError: undefined };
    case 'noteFailed':
      return { ...state, noteError: action.error };
    case 'setNotes':
      return { ...state, notes: action.notes };
    case 'setStartsAt':
      return { ...state, startsAt: action.startsAt };
    case 'setEndsAt':
      return { ...state, endsAt: action.endsAt };
    case 'toggleOlderLeftovers':
      return { ...state, olderLeftovers: !state.olderLeftovers };
    case 'setEaters':
      return {
        ...state,
        portions: changeEaters(
          state.portions,
          { eaterIds: action.eaterIds, guests: state.portions.guests },
          { ...action.context, recipe: recipeOf(state.choice) },
        ),
      };
    case 'setGuests':
      return {
        ...state,
        portions: changeEaters(
          state.portions,
          { eaterIds: state.portions.eaterIds, guests: action.guests },
          { ...action.context, recipe: recipeOf(state.choice) },
        ),
      };
    case 'setPortions':
      return { ...state, portions: action.portions };
    case 'setCook':
      return { ...state, cookId: action.cookId };
    case 'setText':
      return { ...state, text: action.text, error: undefined };
    case 'save':
      return state.choice?.kind === 'text' && !state.text.trim()
        ? { ...state, error: TEXT_MISSING }
        : state;
    case 'fail':
      return { ...state, error: action.error };
    case 'setNewTitle':
      return { ...state, newTitle: action.title, newTitleError: undefined };
    case 'newTitleFailed':
      return { ...state, newTitleError: action.error };
    case 'setNewServings':
      return { ...state, newServings: action.servings };
    case 'applyDraft': {
      const { values } = action;
      const eaters = {
        eaterIds: values.eaterIds ?? state.portions.eaterIds,
        guests: values.guests ?? state.portions.guests,
      };
      const portions =
        values.eaterIds !== undefined || values.guests !== undefined
          ? changeEaters(state.portions, eaters, {
              ...action.context,
              recipe: recipeOf(state.choice),
            })
          : state.portions;
      return {
        ...state,
        day: values.day ?? state.day,
        later: values.day === null,
        ...(values.slotId ? { slotId: values.slotId, slotChosen: true } : {}),
        note: values.note,
        notes: values.notes,
        startsAt: values.startsAt,
        endsAt: values.endsAt,
        cookId: values.cookId,
        text: values.text ?? state.text,
        portions,
      };
    }
  }
}

/** The day the window plans on: none while "Ohne Tag vormerken" is on. */
export function addEntryDate(state: AddEntryState): ISODate | null {
  return state.later ? null : state.day;
}

/** The entries without a day, as "Vorgemerkt" in the calendar lists them (spec 0016, REQ-003). */
export function parkedEntries(entries: readonly MealPlanEntry[]): MealPlanEntry[] {
  return orderSlotEntries(entries.filter((entry) => entry.date === null));
}

/**
 * Where a tap under "Vorgemerkt" in "Hinzufügen" moves the entry (spec 0076, REQ-015): like dragging
 * it onto the window's Tageszeit, or onto the day when the window is for the whole day, so it keeps
 * its own. Nothing while the window itself plans "Vormerken".
 */
export function parkedMoveTarget(target: AddEntryTarget): DropTarget | undefined {
  if (target.date === null) return undefined;
  return target.slotChosen === false
    ? { kind: 'day', date: target.date }
    : { kind: 'slot', date: target.date, slotId: target.slotId };
}

/** What "Einplanen" adds to the plan, in the shape of addPlanEntry's input. */
export interface AddEntryRequest {
  /** For the notice "„Lasagne (doppelte Menge)“ eingeplant". */
  title: string;
  input: {
    date: ISODate | null;
    slotId: Id;
    kind: MealPlanEntry['kind'];
    recipeId?: Id;
    restaurantId?: Id;
    activityId?: Id;
    text?: string;
    note: string;
    notes?: string;
    startsAt?: TimeOfDay;
    endsAt?: TimeOfDay;
    leftoversOfEntryId?: Id;
    eaterIds: Id[];
    guests?: number;
    portions?: number;
    variants?: PlanEntryVariant[];
    cookId?: Id;
  };
}

/**
 * The entry "Einplanen" adds, or undefined when nothing can be sent (no choice, empty free text,
 * leftovers without a day). `atHome`: everyone at home that day, for what has no "Wer isst mit?".
 */
export function addEntryRequest(state: AddEntryState, atHome: Id[]): AddEntryRequest | undefined {
  const { choice, note, slotId } = state;
  if (!choice) return undefined;
  const date = addEntryDate(state);
  const timed = choice.kind === 'restaurant' || choice.kind === 'activity';
  // Spec 0021, REQ-008, REQ-013: a Zusatz for every kind, a time for restaurants and activities.
  const extras = {
    note,
    ...(timed && state.startsAt ? { startsAt: state.startsAt } : {}),
    ...(timed && state.endsAt ? { endsAt: state.endsAt } : {}),
    // Spec 0071, REQ-011: the Notiz, only when there is one; never in the title.
    ...(state.notes.trim() ? { notes: state.notes } : {}),
  };
  const { eaterIds, guests } = state.portions;
  switch (choice.kind) {
    case 'recipe':
      return {
        title: withNote(choice.recipe.title, note),
        input: {
          date,
          slotId,
          kind: 'recipe',
          recipeId: choice.recipe.id,
          eaterIds,
          guests,
          cookId: state.cookId,
          portions: state.portions.portions,
          variants: state.portions.variants,
          ...extras,
        },
      };
    case 'restaurant':
      return {
        title: withNote(choice.restaurant.name, note),
        input: {
          date,
          slotId,
          kind: 'restaurant',
          restaurantId: choice.restaurant.id,
          eaterIds,
          guests,
          ...extras,
        },
      };
    case 'activity':
      return {
        title: withNote(choice.activity.name, note),
        input: {
          date,
          slotId,
          kind: 'activity',
          activityId: choice.activity.id,
          // Spec 0041, REQ-005: "Wer ist dabei?" and "Gäste", like who eats along.
          eaterIds,
          guests,
          ...extras,
        },
      };
    case 'text': {
      const value = state.text.trim();
      if (!value) return undefined;
      return {
        title: withNote(value, note),
        input: { date, slotId, kind: 'text', text: value, eaterIds: atHome, ...extras },
      };
    }
    case 'leftovers':
      if (!state.day) return undefined;
      return {
        title: choice.title,
        input: {
          date: state.day,
          slotId,
          kind: 'leftovers',
          recipeId: choice.source.recipeId,
          leftoversOfEntryId: choice.source.id,
          eaterIds: atHome,
          portions: Math.max(1, atHome.length),
          variants: [],
          ...extras,
        },
      };
  }
}

/**
 * The series "Einplanen" adds with a Rhythmus (spec 0041, REQ-003), from the entry it would add;
 * undefined without a recipe, restaurant or activity. With the Notiz (spec 0119, REQ-002), which
 * the window left out before spec 0123 (decision 7).
 */
export function addEntrySeriesInput(
  request: AddEntryRequest,
  rule: SeriesRule,
  startsOn: ISODate,
  endsOn: ISODate | undefined,
): SeriesDraft | undefined {
  const { input } = request;
  const target = input.activityId
    ? { activityId: input.activityId }
    : input.kind === 'recipe' && input.recipeId
      ? { recipeId: input.recipeId }
      : input.restaurantId
        ? { restaurantId: input.restaurantId }
        : undefined;
  if (!target) return undefined;
  return {
    ...target,
    rule,
    startsOn,
    ...(endsOn ? { endsOn } : {}),
    slotId: input.slotId,
    ...(input.startsAt ? { startsAt: input.startsAt } : {}),
    ...(input.endsAt ? { endsAt: input.endsAt } : {}),
    note: input.note,
    ...(input.notes ? { notes: input.notes } : {}),
    eaterIds: input.eaterIds,
    guests: input.guests ?? 0,
  };
}
