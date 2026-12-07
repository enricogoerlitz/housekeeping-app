import {
  addPlanEntry,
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
  addEntryReducer,
  addEntryRequest,
  addedNotice,
  defaultRepeat,
  duplicateEntryState,
  initialAddEntryState,
  offersReminder,
  parkedMoveTarget,
  repeatRule,
  seriesPlanButtonLabel,
  seriesRuleLabel,
  type RepeatDraft,
  type AddEntryAction,
  type AddEntryChoice,
  type AddEntryContext,
  type AddEntryTarget,
  type EntryReminder,
  type Id,
  type ISODate,
  type MealPlanEntry,
  type PlanSuggestion,
  type SelectionItem,
  type SeriesRule,
  variantRows,
} from '@housekeeping/core';
import { Sheet, Text, toast, useListDragDismiss, type SheetAction } from '@housekeeping/ui';
import { useReducer, useState } from 'react';
import { View } from 'react-native';

import { useMoveEntry } from '@/features/calendar/move-entry';
import { DEFAULT_SERVINGS } from '@/features/recipes/recipe-form';
import { useTakeFromSelection } from '@/features/selection/use-take-from-selection';
import { errorMessage, FAILED_MESSAGE } from '@/features/shell/error-message';
import { OFFLINE_EDIT_HINT, undoAction, useOnlineOnly } from '@/features/shell/offline';

import { AddEntryCreateBody, addEntryCreateAction, useAddEntryCreate } from './add-entry-create';
import { AddEntryDetails } from './add-entry-details';
import { AddEntrySearch, AddEntrySearchHeader } from './add-entry-search';
import { addSheetTitle } from './labels';
import { PLAN_ONLINE_HINT } from './plan-suggestions';
import { useReminderForm } from './reminder-block';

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
  const articlesById = useArticlesById();
  const recipesById = useRecipesById();
  const restaurantsById = useRestaurantsById();
  const activitiesById = useActivitiesById();
  // Spec 0091, AC-015: dragging the results puts the keyboard away, as in Erleben (U-41).
  const dragDismiss = useListDragDismiss();

  const [state, dispatch] = useReducer(addEntryReducer, undefined, () => {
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
  const { choice, creating, slotId, slotChosen } = state;
  const context: AddEntryContext = { members, articlesById };
  const date = addEntryDate(state);
  const slots = household.mealSlots;
  const slotName = slots.find((slot) => slot.id === slotId)?.name;
  // Spec 0041, REQ-003: "Rhythmus"; while "Einmalig" it follows the chosen day.
  const repeatDay = date ?? today;
  const [repeat, setRepeat] = useState<RepeatDraft>(() => defaultRepeat(repeatDay));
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

  const chooseAction = (next: AddEntryChoice): AddEntryAction => ({
    type: 'choose',
    choice: next,
    eaterIds: defaultEaterIds(),
    context,
    firstSlotId: [...slots].sort((a, b) => a.sort - b.sort)[0]?.id,
  });
  const choose = (next: AddEntryChoice) => {
    dispatch(chooseAction(next));
    reminder.reset();
  };
  // What is planned leaves the "Auswahl" (spec 0070, AC-031; spec 0076, REQ-012).
  const takeFromSelection = useTakeFromSelection();
  const moveEntry = useMoveEntry();

  const create = useAddEntryCreate({
    state,
    dispatch,
    online,
    onChoose: choose,
    repeat: { value: repeat, onChange: setRepeat, today },
    onCreated: (title: string, planned: ISODate | null, rule?: SeriesRule) => {
      props.onClose();
      toast.show({
        message: planned
          ? rule
            ? `„${title}“ angelegt und ${seriesRuleLabel(rule, planned)} eingeplant`
            : `„${title}“ angelegt und eingeplant`
          : `„${title}“ angelegt und vorgemerkt`,
      });
    },
  });

  const save = () => {
    if (!choice || online.disabled) return;
    dispatch({ type: 'save' });
    const request = addEntryRequest(state, defaultEaterIds());
    if (!request) return;
    const target = request.input.activityId
      ? { activityId: request.input.activityId }
      : request.input.recipeId
        ? { recipeId: request.input.recipeId }
        : request.input.restaurantId
          ? { restaurantId: request.input.restaurantId }
          : undefined;
    if (rule && date && target) {
      try {
        createActivitySeries({
          ...target,
          rule,
          startsOn: date,
          endsOn: repeat.until,
          slotId: request.input.slotId,
          startsAt: request.input.startsAt,
          endsAt: request.input.endsAt,
          note: request.input.note,
          eaterIds: request.input.eaterIds,
          guests: request.input.guests ?? 0,
        });
      } catch (caught) {
        dispatch({ type: 'fail', error: errorMessage(caught, FAILED_MESSAGE) });
        return;
      }
      takeFromSelection(pickOf(choice));
      props.onClose();
      toast.show({ message: `„${request.title}“ ${seriesRuleLabel(rule, date)} eingeplant` });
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
      addPlanEntry({ ...request.input, ...(checked ? { reminder: checked } : {}) });
    } catch (caught) {
      const error = errorMessage(caught, FAILED_MESSAGE);
      // An activity's refusal concerns its Zusatz (spec 0021, REQ-008).
      dispatch(
        choice.kind === 'activity' ? { type: 'noteFailed', error } : { type: 'fail', error },
      );
      return;
    }
    takeFromSelection(pickOf(choice));
    props.onClose();
    toast.show({ message: addedNotice(request.title, request.input.date, today) });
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
      addPlanEntry(request.input);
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
  return (
    <Sheet
      visible
      onClose={props.onClose}
      title={addSheetTitle(date, slotName, slotChosen)}
      testID="add-entry-sheet"
      size="l"
      // Search and tabs stay at the top; switching tabs keeps the window's size (AC-022).
      header={
        searching ? (
          <AddEntrySearchHeader
            query={state.query}
            tab={state.tab}
            withLeftovers={props.target.date !== null}
            onQuery={(query) => dispatch({ type: 'setQuery', query })}
            onTab={(tab) => dispatch({ type: 'setTab', tab })}
          />
        ) : undefined
      }
      actions={actions}
    >
      {online.hint ? (
        <Text variant="small" color="warn" style={{ marginBottom: 8 }}>
          {online.hint}
        </Text>
      ) : null}
      {creating ? (
        <AddEntryCreateBody state={state} dispatch={dispatch} create={create} onChoose={choose} />
      ) : choice ? (
        <AddEntryDetails
          state={state}
          dispatch={dispatch}
          context={context}
          slots={slots}
          today={today}
          // A duplicate chooses its day like "Einplanen" on an activity (spec 0096, AC-012).
          preset={props.activityId !== undefined || props.duplicateOf !== undefined}
          reminder={reminder}
          remindable={remindable}
          online={online}
          onSave={save}
          repeat={{ value: repeat, onChange: setRepeat }}
        />
      ) : (
        <View {...dragDismiss}>
          <AddEntrySearch
            state={state}
            slots={slots}
            offline={online.disabled}
            onChoose={choose}
            onCreate={create.start}
            onTab={(tab) => dispatch({ type: 'setTab', tab })}
            onToggleOlder={() => dispatch({ type: 'toggleOlderLeftovers' })}
            onPlanSuggestion={planSuggestion}
            onPlanPick={planPick}
            onMoveParked={moveParked}
            planHint={online.offline ? PLAN_ONLINE_HINT : online.hint}
          />
        </View>
      )}
    </Sheet>
  );
}
