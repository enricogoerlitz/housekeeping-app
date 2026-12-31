import {
  addPlanEntryOf,
  createActivitySeries,
  defaultEaterIds,
  OfflineError,
  planSuggested,
  snapshot,
  useActivities,
  useActivitiesById,
  useArticlesById,
  useHousehold,
  useMembers,
  useRecipesById,
  useRestaurantsById,
  useToday,
} from '@housekeeping/api';
import {
  addEntryDate,
  addEntryChanged,
  addEntryStepKey,
  addEntryReducer,
  addEntryRequest,
  addEntrySeriesInput,
  addedNotice,
  draftDayDetail,
  draftProblemLine,
  defaultRepeat,
  duplicateEntryState,
  eatingSlotIds,
  freeSlotFor,
  initialAddEntryState,
  isSelectableMoveDay,
  moveBounds,
  offersReminder,
  parkedMoveTarget,
  repeatRule,
  seriesPlanButtonLabel,
  seriesRuleLabel,
  type RepeatDraft,
  type AddEntryAction,
  type AddEntryChoice,
  type AddEntryContext,
  type AddEntryState,
  type AddEntryTab,
  type AddEntryTarget,
  type CalendarDraftSeed,
  type EntryReminder,
  type Id,
  type MealPlanEntry,
  type PlanSuggestion,
  type SelectionItem,
  variantRows,
} from '@housekeeping/core';
import {
  focusAfterChange,
  Notice,
  Sheet,
  TabSwipeContent,
  TabSwipeMotionContext,
  Text,
  tabSwipe,
  toast,
  useListDragDismiss,
  useTabSwipeMotion,
  type SheetAction,
} from '@housekeeping/ui';
import { useReducer, useRef, useState, type ComponentRef } from 'react';
import { TextInput, View } from 'react-native';

import { useMoveEntry } from '@/features/calendar/move-entry';
import { DEFAULT_SERVINGS } from '@/features/recipes/recipe-form';
import { useTakeFromSelection } from '@/features/selection/use-take-from-selection';
import { discardFirst } from '@/features/shell/confirm-dialog';
import { errorMessage, FAILED_MESSAGE } from '@/features/shell/error-message';
import { OFFLINE_EDIT_HINT, undoAction, useOnlineOnly } from '@/features/shell/offline';

import { AddEntryCreateBody, addEntryCreateAction, useAddEntryCreate } from './add-entry-create';
import { AddEntryDetails } from './add-entry-details';
import { AddEntrySearch, AddEntrySearchHeader, addEntryTabs } from './add-entry-search';
import { addSheetTitle, draftSheetTitle } from './labels';
import { PLAN_ONLINE_HINT } from './plan-suggestions';
import { useReminderForm } from './reminder-block';
import { usePlanHistory } from './series-entries';

export type AddTarget = AddEntryTarget;

/** The pick of the "Auswahl" a choice may be. */
function pickOf(choice: AddEntryChoice): { kind: SelectionItem['kind']; itemId: Id }[] {
  if (choice.kind === 'recipe') return [{ kind: 'recipe', itemId: choice.recipe.id }];
  if (choice.kind === 'restaurant') return [{ kind: 'restaurant', itemId: choice.restaurant.id }];
  if (choice.kind === 'activity') return [{ kind: 'activity', itemId: choice.activity.id }];
  return [];
}

/**
 * "+ Hinzufügen" in the calendar (spec 0010, REQ-007): one large window of fixed size with the
 * search field "Was steht an?" and the tabs "Alle · Rezepte · Restaurants · Aktivitäten ·
 * Sammlungen · Reste" (spec 0009, AC-021; spec 0030, REQ-006); "Neu" creates a recipe,
 * collection, restaurant or activity right here (spec 0004, REQ-008), free text and "Reste" from
 * the seven days before (REQ-011) are in "Alle". The second step runs in the same window. With
 * `activityId` ("Einplanen" on an activity) that activity is chosen and the day can be picked.
 * The state lives in addEntryReducer (spec 0031, REQ-023).
 */
export function AddEntrySheet(props: {
  target: AddTarget;
  onClose: () => void;
  activityId?: Id;
  /** Spec 0096, REQ-004: "Duplizieren" opens with this entry's values (not for leftovers). */
  duplicateOf?: MealPlanEntry;
  /** Spec 0123, REQ-005: an agent's draft, "Vorschlag prüfen" (agent-draft-seed.ts). */
  seed?: CalendarDraftSeed;
  /**
   * Spec 0123: called once the entry or series is saved; spec 0193: with what takes it back
   * ("Rückgängig" of the agent's card, REQ-010) and the day it was saved on (AC-016).
   */
  onSaved?: (undo: () => boolean, detail: string) => void;
}) {
  const online = useOnlineOnly();
  const today = useToday();
  const household = useHousehold();
  /** What the duplicated entry plans; undefined when it is gone or is leftovers. */
  const duplicateChoice = (entry: MealPlanEntry): AddEntryChoice | undefined => {
    if (entry.kind === 'text') return { kind: 'text' };
    const recipe =
      entry.kind === 'recipe' && entry.recipeId ? recipesById[entry.recipeId] : undefined;
    if (recipe) return { kind: 'recipe', recipe };
    const restaurant =
      entry.kind === 'restaurant' && entry.restaurantId
        ? restaurantsById[entry.restaurantId]
        : undefined;
    if (restaurant) return { kind: 'restaurant', restaurant };
    const activity =
      entry.kind === 'activity' && entry.activityId ? activitiesById[entry.activityId] : undefined;
    if (activity) return { kind: 'activity', activity };
    return undefined;
  };
  const activities = useActivities();
  const members = useMembers();
  const planEntries = usePlanHistory(props.target.date ?? undefined);
  const articlesById = useArticlesById();
  const recipesById = useRecipesById();
  const restaurantsById = useRestaurantsById();
  const activitiesById = useActivitiesById();
  // Spec 0091, AC-015: dragging the results puts the keyboard away, as in Erleben (U-41).
  const dragDismiss = useListDragDismiss();

  const [state, dispatch] = useReducer(addEntryReducer, undefined, () => {
    if (props.seed) return props.seed.state;
    const copy = props.duplicateOf;
    const duplicated = copy ? duplicateChoice(copy) : undefined;
    if (copy && duplicated) {
      const recipe = duplicated.kind === 'recipe' ? duplicated.recipe : undefined;
      return duplicateEntryState(copy, duplicated, {
        servings: DEFAULT_SERVINGS,
        portions: {
          eaterIds: copy.eaterIds,
          guests: copy.guests,
          portions: copy.portions,
          variants:
            recipe?.kind === 'recipe' ? variantRows(recipe, copy.variants, copy.portions) : [],
        },
      });
    }
    return initialAddEntryState(props.target, {
      servings: DEFAULT_SERVINGS,
      activity: activities.find((candidate) => candidate.id === props.activityId),
    });
  });
  // Spec 0174, REQ-001 (F6-04): what was typed or set since it opened asks before it goes.
  const [opened] = useState(state);
  const { choice, creating, slotId, slotChosen } = state;
  const context: AddEntryContext = { members, articlesById };
  const date = addEntryDate(state);
  const slots = household.mealSlots;
  const slotName = slots.find((slot) => slot.id === slotId)?.name;
  // Spec 0041, REQ-003: "Rhythmus"; while "Einmalig" it follows the chosen day.
  const repeatDay = date ?? today;
  const [repeat, setRepeat] = useState<RepeatDraft>(
    () => props.seed?.repeat ?? defaultRepeat(repeatDay),
  );
  const [repeatFor, setRepeatFor] = useState(repeatDay);
  if (repeatFor !== repeatDay) {
    setRepeatFor(repeatDay);
    if (repeat.kind === 'none') setRepeat(defaultRepeat(repeatDay));
  }
  // Spec 0071, REQ-007: recipes and restaurants repeat like activities.
  const repeatable =
    choice?.kind === 'activity' || choice?.kind === 'recipe' || choice?.kind === 'restaurant';
  const rule = repeatable && date ? repeatRule(repeat) : undefined;

  // Spec 0017, REQ-001: "Erinnern" in the second step, only with a day (not for "Vormerken").
  const reminder = useReminderForm({
    entryDate: date ?? today,
    slotName: slotName ?? '',
    startsAt: state.startsAt,
  });
  const remindable = offersReminder(date, today);

  const slotOrder = [...slots].sort((a, b) => a.sort - b.sort).map((slot) => slot.id);
  /**
   * Spec 0215, REQ-016 (L14-07): leftovers for a day as a whole start in a meal free of dishes and
   * restaurants that lies after their dish; else as before.
   */
  const freeSlotOf = (next: AddEntryChoice): Id | undefined => {
    const day = state.target.date;
    if (next.kind !== 'leftovers' || state.target.slotChosen !== false || !day) return undefined;
    const bounds = moveBounds(
      { ...next.source, id: 'new', kind: 'leftovers', leftoversOfEntryId: next.source.id },
      planEntries,
      slotOrder,
    );
    return freeSlotFor(slotOrder, eatingSlotIds(planEntries, day), state.target.slotId, (slotId) =>
      isSelectableMoveDay(bounds, day, slotId),
    );
  };
  const chooseAction = (next: AddEntryChoice): AddEntryAction => ({
    type: 'choose',
    choice: next,
    eaterIds: defaultEaterIds(),
    context,
    firstSlotId: slotOrder[0],
    freeSlotId: freeSlotOf(next),
  });
  const choose = (next: AddEntryChoice) => {
    dispatch(chooseAction(next));
    // Spec 0123, AC-020: after "Neu" (or another pick) the draft's values stay in the second step.
    if (props.seed) dispatch({ type: 'applyDraft', values: props.seed.values, context });
    reminder.reset();
  };
  // "Freitext eintragen" without a search: its field takes the cursor within the tap (spec 0167,
  // F-02); an autofocus in the open window came too late, and the search's keyboard went.
  const textField = useRef<ComponentRef<typeof TextInput>>(null);
  const searchField = useRef<ComponentRef<typeof TextInput>>(null);
  const chooseFromSearch = (next: AddEntryChoice) => {
    if (next.kind === 'text' && !state.query.trim() && !props.seed) {
      focusAfterChange(
        () => choose(next),
        () => textField.current,
      );
    } else choose(next);
  };
  // What is planned leaves the "Auswahl" (spec 0070, AC-031; spec 0076, REQ-012).
  const takeFromSelection = useTakeFromSelection();
  const moveEntry = useMoveEntry();

  const create = useAddEntryCreate({
    state,
    dispatch,
    online,
    onChoose: choose,
  });
  // Spec 0123, AC-020: a new place of the draft starts as "Neu" with its name and address.
  const [prefilled, setPrefilled] = useState(false);
  const newPlace = props.seed?.create;
  if (newPlace && !prefilled) {
    setPrefilled(true);
    if (newPlace.kind === 'activity') {
      create.activityForm.setName(newPlace.name);
      if (newPlace.address) create.activityForm.setAddress(newPlace.address);
      if (newPlace.description) create.activityForm.setDescription(newPlace.description);
    } else {
      create.restaurantForm.setName(newPlace.name);
      if (newPlace.address) create.restaurantForm.setAddress(newPlace.address);
      if (newPlace.cuisine) create.restaurantForm.setCuisine(newPlace.cuisine);
    }
  }

  const save = () => {
    if (!choice || online.disabled) return;
    dispatch({ type: 'save' });
    const request = addEntryRequest(state, defaultEaterIds());
    if (!request) return;
    // Spec 0123, decision 7: the series as "n übernehmen" writes it, with the Notiz.
    const series =
      rule && date ? addEntrySeriesInput(request, rule, date, repeat.until) : undefined;
    // Spec 0193, decision 7: taken right before the write, so it undoes only this one.
    const undo = props.onSaved ? snapshot() : undefined;
    const saved = [
      draftDayDetail({
        date,
        ...(state.startsAt ? { startsAt: state.startsAt } : {}),
        ...(state.endsAt ? { endsAt: state.endsAt } : {}),
        ...(slotName ? { slotName } : {}),
      }),
      ...(rule && date ? [seriesRuleLabel(rule, date)] : []),
    ].join(' · ');
    if (rule && date && series) {
      try {
        createActivitySeries(series);
      } catch (caught) {
        dispatch({ type: 'fail', error: errorMessage(caught, FAILED_MESSAGE) });
        return;
      }
      takeFromSelection(pickOf(choice));
      if (undo) props.onSaved?.(undo, saved);
      props.onClose();
      return;
    }
    // A reminder that cannot be saved keeps the window open with its hint (REQ-003).
    let checked: EntryReminder | undefined;
    if (remindable) {
      const decision = reminder.check();
      if (decision.action === 'invalid') return;
      if (decision.action === 'set') checked = decision.reminder;
    }
    try {
      addPlanEntryOf({ ...request.input, ...(checked ? { reminder: checked } : {}) });
    } catch (caught) {
      const error = errorMessage(caught, FAILED_MESSAGE);
      // An activity's refusal concerns its Zusatz (spec 0021, REQ-008).
      dispatch(
        choice.kind === 'activity' ? { type: 'noteFailed', error } : { type: 'fail', error },
      );
      return;
    }
    takeFromSelection(pickOf(choice));
    if (undo) props.onSaved?.(undo, saved);
    props.onClose();
  };

  // Spec 0063, REQ-006: "+" plans with the defaults of the second step, then "Rückgängig".
  const planSuggestion = (suggestion: PlanSuggestion) => {
    const day = props.target.date;
    if (online.disabled || day === null) return;
    const restore = snapshot();
    try {
      planSuggested(
        [
          {
            recipeId: suggestion.recipe.id,
            date: day,
            plannedLaterEntryId: suggestion.plannedLaterEntryId,
          },
        ],
        props.target.slotId,
      );
    } catch (caught) {
      toast.show({
        message:
          caught instanceof OfflineError ? OFFLINE_EDIT_HINT : errorMessage(caught, FAILED_MESSAGE),
      });
      return;
    }
    takeFromSelection([{ kind: 'recipe', itemId: suggestion.recipe.id }]);
    props.onClose();
    toast.show({
      message: addedNotice(suggestion.recipe.title, day, today),
      actionLabel: 'Rückgängig',
      onAction: undoAction(restore),
    });
  };

  // Spec 0076, REQ-012: what "Einplanen" of the second step would add, without the step.
  const planPick = (picked: AddEntryChoice) => {
    if (online.disabled) return;
    const chosen = addEntryReducer(state, chooseAction(picked));
    const request = addEntryRequest(chosen, defaultEaterIds());
    if (!request) return;
    const restore = snapshot();
    try {
      addPlanEntryOf(request.input);
    } catch (caught) {
      toast.show({ message: errorMessage(caught, FAILED_MESSAGE) });
      return;
    }
    takeFromSelection(pickOf(picked));
    props.onClose();
    toast.show({
      message: addedNotice(request.title, request.input.date, today),
      actionLabel: 'Rückgängig',
      onAction: undoAction(restore),
    });
  };

  // Spec 0076, REQ-015: moved like dragging it from "Vorgemerkt" onto the day, with the same hint
  // and "Rückgängig"; a refusal of the leftovers rule keeps the window open with its reason.
  const moveParked = (entry: MealPlanEntry) => {
    const target = parkedMoveTarget(props.target);
    if (online.disabled || !target) return;
    if (moveEntry(entry, target) === 'moved') props.onClose();
  };

  let actions: { primary: SheetAction } | undefined;
  if (creating) {
    const primary = addEntryCreateAction(state, create, online);
    actions = primary ? { primary } : undefined;
  } else if (choice) {
    const needsEaters = choice.kind === 'recipe' || choice.kind === 'restaurant';
    const noEaters = needsEaters && state.portions.eaterIds.length + state.portions.guests === 0;
    actions = {
      primary: {
        // A series says so (review 0003, B-11): "Wöchentlich ab Di 1.12. einplanen".
        label: state.later
          ? 'Vormerken'
          : rule && date
            ? seriesPlanButtonLabel(rule, date)
            : 'Einplanen',
        icon: 'plus',
        disabled: online.disabled || noEaters,
        hint: online.hint ?? (noEaters ? 'Wähl aus, wer mitisst.' : undefined),
        testID: 'add-entry-save',
        onPress: save,
      },
    };
  }

  const searching = !choice && !creating;
  const withLeftovers = props.target.date !== null;
  const tabOptions = addEntryTabs(withLeftovers);
  const tabMotion = useTabSwipeMotion(tabOptions.length);
  const chooseTab = (tab: AddEntryTab) => dispatch({ type: 'setTab', tab });
  const search = (shown: AddEntryState) => (
    <AddEntrySearch
      state={shown}
      slots={slots}
      offline={online.disabled}
      onChoose={chooseFromSearch}
      onCreate={create.start}
      onTab={chooseTab}
      onToggleOlder={() => dispatch({ type: 'toggleOlderLeftovers' })}
      onPlanSuggestion={planSuggestion}
      onPlanPick={planPick}
      onMoveParked={moveParked}
      planHint={online.offline ? PLAN_ONLINE_HINT : online.hint}
    />
  );
  const stopCreating = () =>
    focusAfterChange(
      () => dispatch({ type: 'stopCreating' }),
      () => searchField.current,
    );
  // Spec 0220 (A15-04): Android's back key in a step does what its "‹ Zurück" does.
  const presetDetails = props.activityId !== undefined || props.duplicateOf !== undefined;
  const stepBack = creating
    ? stopCreating
    : choice && !presetDetails
      ? () => dispatch({ type: 'backToSearch' })
      : undefined;
  // Beside a swipe the neighbouring tab's hits, as the tab would show them.
  const tabsSwipe = tabSwipe(tabOptions, state.tab, chooseTab, (tab) => search({ ...state, tab }));
  return (
    <Sheet
      visible
      // An agent's draft stays on its card: closing loses nothing (spec 0127).
      onClose={() =>
        props.seed
          ? props.onClose()
          : discardFirst(addEntryChanged(state, opened) || repeat.kind !== 'none', props.onClose)
      }
      title={props.seed ? draftSheetTitle(date) : addSheetTitle(date, slotName, slotChosen)}
      testID="add-entry-sheet"
      // Spec 0180, REQ-008 (E8-10): a new step starts at the top, not mid-form.
      contentKey={addEntryStepKey(state)}
      stepBack={stepBack}
      size="l"
      // Search and tabs stay at the top; switching tabs keeps the window's size (AC-022).
      header={
        searching ? (
          <TabSwipeMotionContext.Provider value={tabMotion}>
            <AddEntrySearchHeader
              query={state.query}
              tab={state.tab}
              withLeftovers={withLeftovers}
              onQuery={(query) => dispatch({ type: 'setQuery', query })}
              onTab={chooseTab}
              inputRef={searchField}
            />
          </TabSwipeMotionContext.Provider>
        ) : undefined
      }
      actions={actions}
    >
      {online.hint ? (
        <Text variant="small" color="warn" style={{ marginBottom: 8 }}>
          {online.hint}
        </Text>
      ) : null}
      {props.seed && props.seed.problems.length > 0 ? (
        <View style={{ gap: 4, marginBottom: 12 }} testID="add-entry-draft-problems">
          {props.seed.problems.map((problem) => (
            <Notice key={`${problem.field}:${problem.problem}`} text={draftProblemLine(problem)} />
          ))}
        </View>
      ) : null}
      {creating ? (
        <AddEntryCreateBody
          state={state}
          dispatch={dispatch}
          create={create}
          onChoose={choose}
          onBack={stopCreating}
        />
      ) : choice ? (
        <AddEntryDetails
          state={state}
          dispatch={dispatch}
          context={context}
          slots={slots}
          today={today}
          // A duplicate chooses its day like "Einplanen" on an activity (spec 0096, AC-012).
          preset={presetDetails}
          // Spec 0193, REQ-009: an agent's draft shows its day and lets it be changed.
          pickDay={props.seed !== undefined}
          reminder={reminder}
          remindable={remindable}
          online={online}
          onSave={save}
          textRef={textField}
          repeat={{ value: repeat, onChange: setRepeat }}
        />
      ) : (
        <View {...dragDismiss}>
          {/* F-10 (spec 0169, REQ-007): the tabs "Art" swipe like a page's, the neighbour beside. */}
          <TabSwipeContent swipe={tabsSwipe} motion={tabMotion} testID="add-entry-swipe">
            {search(state)}
          </TabSwipeContent>
        </View>
      )}
    </Sheet>
  );
}
