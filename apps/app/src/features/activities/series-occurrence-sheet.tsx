import {
  cancelOccurrence,
  deleteActivitySeries,
  editActivitySeries,
  moveOccurrence,
  plannedEntryOf,
  removeWithTrainings,
  restoreOccurrence,
  setOccurrenceNotes,
  singleFromSeries,
  useActivity,
  useActivitySeries,
  useActivitySeriesExceptions,
  useCurrentMember,
  useHousehold,
  useRecipe,
  useRestaurant,
  useMembers,
  useMembersById,
  useSeriesNotes,
  useToday,
  useWorkouts,
  useWorkoutsAtEntry,
  type WorkoutListItem,
} from '@housekeeping/api';
import {
  untilHint,
  formatPickerDate,
  MAX_REMINDER_TEXT,
  monthPickerStart,
  peopleLabel,
  planEntryCalendarEvent,
  planEntryPhoto,
  calendarSlotIndex,
  canPutRecipeOnList,
  canRateVisit,
  MAX_ENTRY_NOTE,
  isPastVisit,
  notThereHint,
  occurrenceNotesChanged,
  planSeriesEnd,
  reminderTextCounter,
  repeatRule,
  SERIES_REMINDER_DAY_OPTIONS,
  seriesEditStart,
  seriesPlanEntries,
  seriesReminderDraft,
  seriesReminderSave,
  seriesRuleLabel,
  showsRoute,
  slotForTime,
  TIME_FIELD_WORDS,
  visitRatedMessage,
  withNote,
  withTime,
  type ActivitySeries,
  type SeriesReminderDraft,
  type ISODate,
  type MealSlot,
  type Id,
  type MealPlanEntry,
  type RepeatDraft,
  type TimeOfDay,
  weekDates,
} from '@housekeeping/core';
import {
  afterSheetLeaves,
  handOverWindow,
  Button,
  ChoiceChips,
  Icon,
  KIND_ICONS,
  Row,
  Sheet,
  Stack,
  SwitchRow,
  Text,
  TextField,
  TimeField,
  toast,
} from '@housekeeping/ui';
import { useState } from 'react';
import { View } from 'react-native';

import { AddToCalendar, appLink } from '@/features/calendar/add-to-calendar';
import {
  EntryFilesButton,
  EntryFilesList,
  EntryFilesProblem,
  useEntryFiles,
  type EntryFilesProps,
} from '@/features/documents/entry-files-section';
import { EntryPhoto } from '@/features/meal-plan/entry-photo';
import { EntrySheet } from '@/features/meal-plan/entry-sheet';
import { ENTRY_EXAMPLES } from '@/features/meal-plan/labels';
import { EaterPicker } from '@/features/meal-plan/plan-fields';
import { discardFirst } from '@/features/shell/confirm-dialog';
import { errorMessage, FAILED_MESSAGE } from '@/features/shell/error-message';
import { undoAction, useOnlineOnly } from '@/features/shell/offline';
import { VisitStars } from '@/features/shell/visit-stars';
import { RouteSheet } from '@/features/restaurants/route-sheet';
import { PantryCheckSheet } from '@/features/shopping/pantry-check-sheet';
import { useOpenRecipe } from '@/features/recipes/navigation';
import { useOpenRestaurant } from '@/features/restaurants/navigation';
import { EntryTrainingSection } from '@/features/sport/entry-trainings';
import { TRAININGS_KEPT, useConfirmTerminRemoval } from '@/features/sport/termin-removal';
import { PlanDateCalendar } from '@/lib/plan-date-calendar';

import { useActivityIcon } from './activity-photo';
import { useOpenActivity } from './navigation';
import { OccurrenceNotes } from './occurrence-notes';
import { RepeatFields } from './series-fields';
import { SeriesTargetField, targetIdOf } from './series-target-field';

type Mode = 'view' | 'move' | 'edit';

/**
 * What "Serie bearbeiten" holds until "Speichern" (spec 0126, REQ-002). No Notiz: it belongs to
 * each Termin (spec 0162, REQ-001).
 */
interface SeriesDraft {
  /** The restaurant, activity or recipe (spec 0239, REQ-003). */
  target: Id | undefined;
  /** From the opened Termin on instead of today; counts only where the choice is offered. */
  fromTermin: boolean;
  repeat: RepeatDraft;
  slotId: Id;
  startsAt: TimeOfDay | undefined;
  endsAt: TimeOfDay | undefined;
  note: string;
  eaterIds: ActivitySeries['eaterIds'];
  guests: number;
  reminder: SeriesReminderDraft;
}

/** Under "Erinnern", and what the server refused. */
interface SeriesErrors {
  reminder?: string;
  save?: string;
}

function draftOf(series: ActivitySeries): SeriesDraft {
  return {
    target: targetIdOf(series),
    fromTermin: true,
    repeat: repeatOf(series),
    slotId: series.slotId,
    startsAt: series.startsAt,
    endsAt: series.endsAt,
    note: series.note ?? '',
    eaterIds: series.eaterIds,
    guests: series.guests,
    reminder: seriesReminderDraft(series.reminder),
  };
}

/**
 * Saves "Serie bearbeiten" for the Termine from `start` on (today or the opened Termin, spec 0239),
 * or makes the Termin `on` single when no rhythm is chosen (spec 0097, REQ-002): the toast's text, or
 * the errors to show.
 */
function saveSeries(
  series: ActivitySeries,
  on: ISODate,
  draft: SeriesDraft,
  start: ISODate,
  today: ISODate,
): { message: string | undefined } | { errors: SeriesErrors } {
  const rule = repeatRule(draft.repeat);
  const { slotId, startsAt, endsAt, note, eaterIds, guests } = draft;
  const target = series.restaurantId
    ? { restaurantId: draft.target }
    : series.activityId
      ? { activityId: draft.target }
      : { recipeId: draft.target };
  if (!rule) {
    try {
      // Spec 0162, AC-004: the entry takes the Notiz of the Termin.
      singleFromSeries(series.id, on, {
        ...target,
        slotId,
        startsAt,
        endsAt,
        note,
        eaterIds,
        guests,
      });
    } catch (caught) {
      return { errors: { save: errorMessage(caught, FAILED_MESSAGE) } };
    }
    return { message: 'Als Einzeltermin gespeichert' };
  }
  const checked = seriesReminderSave(draft.reminder);
  if (!checked.ok) return { errors: { reminder: checked.error } };
  if (start > today && draft.repeat.until !== undefined && draft.repeat.until < start) {
    return { errors: { save: '„Bis“ liegt vor diesem Termin.' } };
  }
  try {
    const { kind } = editActivitySeries(
      series.id,
      {
        ...target,
        rule,
        endsOn: draft.repeat.until,
        slotId,
        startsAt,
        endsAt,
        note,
        eaterIds,
        guests,
        reminder: checked.reminder,
      },
      start,
    );
    // Spec 0172, REQ-001: a plain change says nothing; a split is news, with its day.
    const since = start > today ? formatPickerDate(start) : 'heute';
    return { message: kind === 'split' ? `Serie ab ${since} geändert` : undefined };
  } catch (caught) {
    return { errors: { save: errorMessage(caught, FAILED_MESSAGE) } };
  }
}

/** The fields of "Rhythmus" for an existing series. */
function repeatOf(series: ActivitySeries): RepeatDraft {
  const { rule } = series;
  const day = Number(series.startsOn.slice(8, 10));
  if (rule.type === 'weekly') {
    return {
      kind: 'weekly',
      every: rule.every,
      weekdays: rule.weekdays,
      monthDay: day,
      until: series.endsOn,
    };
  }
  if (rule.type === 'monthly') {
    return { kind: 'monthly', every: 1, weekdays: [], monthDay: rule.day, until: series.endsOn };
  }
  if (rule.type === 'monthlyWeekday') {
    return {
      kind: 'monthly',
      every: 1,
      weekdays: [],
      monthDay: day,
      monthWeekday: { ordinal: rule.ordinal, weekday: rule.weekday },
      until: series.endsOn,
    };
  }
  return { kind: 'yearly', every: 1, weekdays: [], monthDay: day, until: series.endsOn };
}

/**
 * A Termin of a series in the calendar (spec 0041, REQ-003): when, rhythm and who is "dabei";
 * "Termin verschieben", "Termin absagen" (AC-008), "Serie bearbeiten" for the Termine from today
 * or this one on (AC-009, spec 0239), "Serie löschen" and the activity's page. Every change needs the network.
 */
export function SeriesOccurrenceSheet(props: {
  seriesId: Id;
  on: ISODate;
  onClose: () => void;
  /** A page opened from it stands above (spec 0106, REQ-002): hidden at once, back at once. */
  suspended?: boolean;
  /**
   * The recipe, restaurant or activity whose page the window stands over (spec 0125, REQ-002): no
   * button opens that page again.
   */
  over?: Id;
}) {
  const series = useActivitySeries().find((candidate) => candidate.id === props.seriesId);
  const exceptions = useActivitySeriesExceptions();
  const seriesNotes = useSeriesNotes();
  const activity = useActivity(series?.activityId);
  // Spec 0071, REQ-007: a series of a recipe or a restaurant.
  const recipe = useRecipe(series?.recipeId);
  const restaurant = useRestaurant(series?.restaurantId);
  const activityIcon = useActivityIcon(activity);
  const icon = recipe ? KIND_ICONS.recipe : restaurant ? KIND_ICONS.restaurant : activityIcon;
  const openRecipe = useOpenRecipe();
  const openRestaurant = useOpenRestaurant();
  const membersById = useMembersById();
  const household = useHousehold();
  const me = useCurrentMember();
  const today = useToday();
  const online = useOnlineOnly();
  const openActivity = useOpenActivity();
  const workouts = useWorkouts();
  const confirmRemoval = useConfirmTerminRemoval();
  const [mode, setMode] = useState<Mode>('view');
  // Spec 0237, REQ-002: "Route" and the pantry check in place of the window, as at an entry.
  const [routeOpen, setRouteOpen] = useState(false);
  const [toList, setToList] = useState(false);
  // Spec 0238, AC-005: the Termin while its PDFs are sent (it leaves the series on the way), then
  // the entry it became; the window goes on as that entry's.
  const [attaching, setAttaching] = useState<MealPlanEntry>();
  const [entryId, setEntryId] = useState<Id>();
  const files = useEntryFiles();
  // "Serie bearbeiten": what is typed, kept until "Speichern" or "Zurück" (spec 0126, REQ-002).
  const [draft, setDraft] = useState<SeriesDraft>();
  const [errors, setErrors] = useState<SeriesErrors>({});
  // Spec 0162: the Notiz of this Termin while it is changed.
  const [notesDraft, setNotesDraft] = useState<string>();
  // Spec 0059, REQ-001: this Termin as the calendar shows it, with the reminder of its series.
  const movedTo = exceptions.find(
    (candidate) => candidate.seriesId === props.seriesId && candidate.on === props.on,
  )?.movedTo;
  const shownOn = movedTo ?? props.on;
  const termin = series
    ? seriesPlanEntries([series], exceptions, shownOn, shownOn, seriesNotes).find(
        (entry) => entry.series?.on === props.on,
      )
    : undefined;
  const trainings = useWorkoutsAtEntry(termin);
  if (entryId) {
    return (
      <EntrySheet
        entryId={entryId}
        weekDates={weekDates(shownOn)}
        onClose={props.onClose}
        suspended={props.suspended}
        over={props.over}
      />
    );
  }
  if (!series) return null;
  const exception = exceptions.find(
    (candidate) => candidate.seriesId === series.id && candidate.on === props.on,
  );
  const date = exception?.movedTo ?? props.on;
  const slotId = exception?.slotId ?? series.slotId;
  const startsAt = exception?.startsAt ?? series.startsAt;
  const endsAt = exception?.endsAt ?? series.endsAt;
  const slotName = household.mealSlots.find((slot) => slot.id === slotId)?.name ?? '';
  const targetName = recipe?.title ?? restaurant?.name ?? activity?.name;
  const name = withNote(
    targetName ?? (series.recipeId ? 'Rezept' : series.restaurantId ? 'Restaurant' : 'Aktivität'),
    series.note ?? '',
  );
  const routeTarget = [activity, restaurant].find((place) => place && showsRoute(place));
  if (routeOpen && routeTarget) {
    return <RouteSheet restaurant={routeTarget} visible onClose={() => setRouteOpen(false)} />;
  }
  // With the portions and variants of its people, as the entry it becomes (spec 0237, AC-006).
  const planned = termin && recipe?.kind === 'recipe' ? plannedEntryOf(termin.id) : undefined;
  const canGoOnList =
    planned !== undefined &&
    recipe !== undefined &&
    canPutRecipeOnList(recipe, planned.portions, planned.variants);
  if (toList && planned?.recipeId) {
    return (
      <PantryCheckSheet
        recipes={[
          {
            recipeId: planned.recipeId,
            portions: planned.portions,
            variants: planned.variants,
            entryId: planned.id,
          },
        ]}
        // On the list the Termin is an entry of its own, and this window is over; closed without,
        // it comes back once the other one is out of sight (spec 0116, REQ-008).
        onClose={() =>
          plannedEntryOf(planned.id) ? afterSheetLeaves(() => setToList(false)) : props.onClose()
        }
      />
    );
  }
  const people = peopleLabel(series.eaterIds, series.guests, membersById);
  const rhythm = `${seriesRuleLabel(series.rule, series.startsOn)}, ${
    series.endsOn ? `bis ${formatPickerDate(series.endsOn)}` : 'dauerhaft'
  }`;
  // Spec 0162, AC-015: the photo on top as in an entry's window, only where there is one.
  const photo = termin
    ? planEntryPhoto(termin, {
        recipesById: recipe ? { [recipe.id]: recipe } : {},
        restaurantsById: restaurant ? { [restaurant.id]: restaurant } : {},
        activitiesById: activity ? { [activity.id]: activity } : {},
      })
    : undefined;
  const filesAt = termin ?? attaching;
  // Spec 0238: while PDFs are sent the Termin becomes an entry; nothing else acts on it meanwhile.
  const locked = online.disabled || attaching !== undefined;
  const notesDirty = occurrenceNotesChanged(notesDraft, termin?.notes);
  // Spec 0171, REQ-004 (TF-10): "Serie bearbeiten" asks before dropping what was changed.
  const editDirty =
    mode === 'edit' &&
    draft !== undefined &&
    JSON.stringify(draft) !== JSON.stringify(draftOf(series));
  const close = () => discardFirst(notesDirty || editDirty, props.onClose);

  // Spec 0079, REQ-007: a past Termin is rated here as in "Wie war's?"; the stars make it an entry
  // of its own (Entscheidung 5), so the window closes and says so, without „Rückgängig“: the
  // entry keeps its stars changeable (spec 0120, REQ-003).
  const rated = (stars: number) => {
    props.onClose();
    toast.show({ message: visitRatedMessage(stars, targetName ?? name) });
  };
  // Spec 0178, REQ-001 (F7-02): a typed Notiz goes with the stars (Entscheidung 1): saved first,
  // the entry the stars make takes it (spec 0162, AC-004). Refused, the window stays with it.
  const notesFirst = (): Promise<void> | undefined => {
    if (!notesDirty || notesDraft === undefined) return undefined;
    let saving: Promise<void>;
    try {
      saving = setOccurrenceNotes(series.id, props.on, notesDraft);
    } catch (caught) {
      toast.show({ message: errorMessage(caught, FAILED_MESSAGE) });
      return Promise.reject(caught);
    }
    return saving.then(
      () => setNotesDraft(undefined),
      (caught: unknown) => {
        toast.show({ message: errorMessage(caught) });
        throw caught;
      },
    );
  };
  // Spec 0237: a typed Notiz goes with the Termin onto its entry; refused, the window stays.
  const filesProps: EntryFilesProps | undefined = filesAt && {
    entry: filesAt,
    files,
    saveFirst: notesFirst,
    onSending: (sending) => setAttaching(sending ? termin : undefined),
    onOwnEntry: (id) => {
      handOverWindow();
      setEntryId(id);
    },
  };

  const openList = () => {
    const saving = notesFirst();
    if (saving)
      saving.then(
        () => setToList(true),
        () => undefined,
      );
    else setToList(true);
  };

  const run = (action: () => void, message: string) => {
    try {
      action();
    } catch (caught) {
      toast.show({ message: errorMessage(caught, FAILED_MESSAGE) });
      return;
    }
    toast.show({ message });
    props.onClose();
  };

  /** Spec 0229, REQ-004: with its planned trainings, and a way back for them (`undoable`). */
  const removeTogether = (
    action: () => void,
    going: readonly WorkoutListItem[],
    toastOf: { message: string; undoable: boolean },
  ) => {
    let undo = () => {};
    const say = (message: string) =>
      toast.show({
        message,
        ...(toastOf.undoable
          ? { actionLabel: 'Rückgängig', onAction: undoAction(() => undo()) }
          : {}),
      });
    try {
      ({ undo } = removeWithTrainings(action, going, () => say(TRAININGS_KEPT)));
    } catch (caught) {
      toast.show({ message: errorMessage(caught, FAILED_MESSAGE) });
      return;
    }
    say(toastOf.message);
    props.onClose();
  };
  const cancel = () =>
    confirmRemoval({
      title: `Termin am ${formatPickerDate(date)} absagen?`,
      message: 'Nur dieser Termin fällt weg, die anderen der Serie bleiben.',
      confirmLabel: 'Absagen',
      testID: 'occurrence-cancel-confirm',
      trainings,
      labels: {
        both: (what) => `Termin absagen und ${what} entfernen`,
        only: 'Nur den Termin absagen',
      },
      remove: (going) =>
        removeTogether(() => cancelOccurrence(series.id, props.on), going, {
          message: 'Termin abgesagt',
          undoable: going.length > 0,
        }),
    });
  const startEdit = () => {
    setDraft(draftOf(series));
    setErrors({});
    setMode('edit');
  };
  const changeDraft = (patch: Partial<SeriesDraft>) => {
    setDraft((current) => current && { ...current, ...patch });
    setErrors((current) => ({
      reminder: 'reminder' in patch ? undefined : current.reminder,
    }));
  };
  // Spec 0239, AC-009: today, or the opened Termin when another one comes before it.
  const laterStart = seriesEditStart(series, exceptions, props.on, today);
  const save = () => {
    if (!draft || online.disabled) return;
    const start = draft.fromTermin ? laterStart : today;
    const result = saveSeries(series, props.on, draft, start, today);
    if ('errors' in result) {
      setErrors(result.errors);
      return;
    }
    if (result.message) toast.show({ message: result.message });
    props.onClose();
  };
  const editing = mode === 'edit' ? draft : undefined;

  // Spec 0239: from today on only; what is past stays, unless nothing else is left of the series.
  const remove = () => {
    const plan = planSeriesEnd(series, exceptions, seriesNotes, today);
    confirmRemoval({
      title: `Serie „${name}“ löschen?`,
      message:
        plan.kind === 'end'
          ? 'Ab heute verschwinden alle Termine aus dem Kalender. Vergangene bleiben.'
          : plan.past
            ? 'Die Serie ist schon vorbei. Ihre vergangenen Termine verschwinden aus dem Kalender.'
            : 'Alle Termine der Serie verschwinden aus dem Kalender.',
      confirmLabel: 'Löschen',
      testID: 'series-delete-confirm',
      trainings: workouts.filter(
        ({ seriesId, occurrenceDate }) =>
          seriesId === series.id &&
          (plan.kind === 'delete' ||
            (occurrenceDate !== null &&
              (occurrenceDate > plan.endsOn || plan.cancel.includes(occurrenceDate)))),
      ),
      labels: {
        both: (what) => `Serie und ${what} löschen`,
        only: 'Nur die Serie löschen',
      },
      remove: (going) =>
        removeTogether(
          () => deleteActivitySeries(series.id, today, { keepPast: plan.kind === 'end' }),
          going,
          {
            message: plan.kind === 'end' ? 'Serie ab heute gelöscht' : 'Serie gelöscht',
            undoable: false,
          },
        ),
    });
  };

  return (
    <Sheet
      visible
      suspended={props.suspended}
      onClose={close}
      title={mode === 'move' ? 'Termin verschieben' : mode === 'edit' ? 'Serie bearbeiten' : name}
      size="m"
      // Spec 0126, Entscheidung 3: a step of the window, sliding in from the right and back.
      step={mode === 'view' ? 0 : 1}
      // Spec 0126, REQ-002: "‹ Zurück" and "Speichern" in the head (phone) as in an entry's window.
      actions={
        editing
          ? {
              cancel: {
                label: 'Zurück',
                icon: 'chevron-left',
                onPress: () => discardFirst(editDirty, () => setMode('view')),
                testID: 'series-edit-back',
              },
              primary: {
                label: editing.repeat.kind === 'none' ? 'Als Einzeltermin speichern' : 'Speichern',
                disabled: online.disabled,
                hint: online.hint,
                onPress: save,
                testID: 'series-edit-save',
              },
            }
          : undefined
      }
      footer={
        editing && errors.save ? (
          <Text variant="small" color="warn" testID="series-edit-error">
            {errors.save}
          </Text>
        ) : undefined
      }
      testID="occurrence-sheet"
    >
      {online.hint ? (
        <Text variant="small" color="warn" style={{ marginBottom: 8 }}>
          {online.hint}
        </Text>
      ) : null}
      {mode === 'move' ? (
        <MoveForm
          series={series}
          on={props.on}
          date={date}
          slotId={slotId}
          startsAt={startsAt}
          endsAt={endsAt}
          disabled={online.disabled}
          onBack={() => setMode('view')}
          onMoved={props.onClose}
        />
      ) : editing ? (
        <EditForm
          series={series}
          draft={editing}
          laterStart={laterStart > today ? laterStart : undefined}
          onChange={changeDraft}
          errors={errors}
          disabled={online.disabled}
          hint={online.hint}
        />
      ) : (
        <Stack gap={14}>
          {photo ? <EntryPhoto photo={photo} name={name} activity={activity} /> : null}
          <Stack gap={6}>
            <Row gap={8}>
              <Icon name={icon} size={18} color="muted" />
              <Text testID="occurrence-when">
                {withTime(
                  [formatPickerDate(date), slotName].filter(Boolean).join(' · '),
                  startsAt,
                  endsAt,
                )}
              </Text>
            </Row>
            <Row gap={8}>
              <Icon name="repeat" size={18} color="muted" />
              <Text
                variant="small"
                color="muted"
                testID="occurrence-rhythm"
                style={{ flexShrink: 1 }}
              >
                {rhythm}
              </Text>
            </Row>
            {people ? (
              <Row gap={8}>
                <Icon name="users" size={18} color="muted" />
                <Text variant="small" color="muted" testID="occurrence-people">
                  {people}
                </Text>
              </Row>
            ) : null}
            {exception?.movedTo ? (
              <Text variant="small" color="muted" testID="occurrence-moved">
                {`Verschoben vom ${formatPickerDate(props.on)}`}
              </Text>
            ) : null}
            {series.reminder ? (
              <Row gap={8}>
                <Icon name="alarm-clock" size={18} color="muted" />
                <Text variant="small" color="muted" testID="occurrence-reminder">
                  {reminderLine(series.reminder)}
                </Text>
              </Row>
            ) : null}
          </Stack>
          {filesAt ? <EntryFilesList entry={filesAt} files={files} /> : null}
          {filesProps ? <EntryFilesProblem {...filesProps} /> : null}
          {/* Spec 0162, REQ-001: the Notiz of this Termin, as on a plan entry (Markdown). */}
          <OccurrenceNotes
            seriesId={series.id}
            on={props.on}
            notes={termin?.notes}
            draft={notesDraft}
            beside={filesProps ? <EntryFilesButton {...filesProps} /> : undefined}
            onDraft={setNotesDraft}
            disabled={locked}
            hint={online.hint}
          />
          {/* Spec 0136, REQ-006; spec 0158, REQ-004: the trainings at a Termin of an activity with a Sportart. */}
          {activity ? (
            <EntryTrainingSection entry={termin} title={name} onClose={props.onClose} />
          ) : null}
          {termin && isPastVisit(termin, today) ? (
            <View testID="occurrence-visit" pointerEvents={attaching ? 'none' : 'auto'}>
              <Text variant="smallStrong" style={{ marginBottom: 6 }}>
                Wie war’s?
              </Text>
              <VisitStars
                entry={termin}
                today={today}
                testID="occurrence-visit"
                onRated={rated}
                saveFirst={notesFirst}
              />
              {canRateVisit(termin, me.id, today) ? null : (
                <Text variant="small" color="muted" testID="occurrence-visit-hint">
                  {notThereHint(termin)}
                </Text>
              )}
            </View>
          ) : null}
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
            {/* Spec 0237, REQ-002: as in the window of any entry; the Termin becomes one on the way. */}
            {canGoOnList ? (
              <Button
                label="Auf die Liste"
                icon="shopping-basket"
                variant="secondary"
                disabled={locked}
                hint={online.hint}
                onPress={openList}
                testID="occurrence-to-list"
              />
            ) : null}
            {routeTarget ? (
              <Button
                label="Route"
                icon="map-pin"
                variant="secondary"
                disabled={locked}
                onPress={() => setRouteOpen(true)}
                testID="occurrence-route"
              />
            ) : null}
            <Button
              label="Termin verschieben"
              icon="calendar-days"
              variant="secondary"
              disabled={locked}
              hint={online.hint}
              onPress={() => setMode('move')}
              testID="occurrence-move"
            />
            <Button
              label="Termin absagen"
              icon="calendar-off"
              variant="secondary"
              disabled={locked}
              hint={online.hint}
              onPress={cancel}
              testID="occurrence-cancel"
            />
            <Button
              label="Serie bearbeiten"
              icon="pencil"
              variant="secondary"
              disabled={locked}
              hint={online.hint}
              onPress={startEdit}
              testID="series-edit"
            />
          </View>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
            {exception?.movedTo ? (
              <Button
                label="Verschieben zurücknehmen"
                icon="undo"
                variant="link"
                disabled={locked}
                onPress={() =>
                  run(() => restoreOccurrence(series.id, props.on), 'Termin wieder am alten Tag')
                }
                testID="occurrence-restore"
              />
            ) : null}
            {recipe && recipe.id !== props.over ? (
              <Button
                label="Rezept öffnen"
                icon="chevron-right"
                variant="link"
                onPress={() => {
                  props.onClose();
                  openRecipe(recipe.id);
                }}
                testID="occurrence-open-recipe"
              />
            ) : null}
            {restaurant && restaurant.id !== props.over ? (
              <Button
                label="Restaurant öffnen"
                icon="chevron-right"
                variant="link"
                onPress={() => {
                  props.onClose();
                  openRestaurant(restaurant.id);
                }}
                testID="occurrence-open-restaurant"
              />
            ) : null}
            {activity && activity.id !== props.over ? (
              <Button
                label="Aktivität öffnen"
                icon="chevron-right"
                variant="link"
                onPress={() => {
                  props.onClose();
                  openActivity(activity.id);
                }}
                testID="occurrence-open-activity"
              />
            ) : null}
            <Button
              label="Serie löschen"
              icon="trash"
              variant="link"
              disabled={locked}
              hint={online.hint}
              onPress={remove}
              testID="series-delete"
            />
          </View>
          {termin ? (
            <AddToCalendar
              event={planEntryCalendarEvent({
                entry: termin,
                title: name,
                slotName,
                slotIndex: calendarSlotIndex(household.mealSlots, slotId),
                location: activity?.address ?? activity?.placeName ?? restaurant?.address,
                link: appLink({ screen: 'calendar', day: date }),
              })}
              testID="occurrence-calendar"
            />
          ) : null}
        </Stack>
      )}
    </Sheet>
  );
}

/** "Erinnern 1 Woche vorher, 18:00 · Geschenk besorgen" (spec 0059, REQ-003). */
function reminderLine(reminder: NonNullable<ActivitySeries['reminder']>): string {
  const day =
    SERIES_REMINDER_DAY_OPTIONS.find((option) => option.value === reminder.offsetDays)?.label ??
    `${reminder.offsetDays} Tage vorher`;
  return `Erinnern ${day}, ${reminder.at}${reminder.text ? ` · ${reminder.text}` : ''}`;
}

/** "Erinnern" of "Serie bearbeiten" (spec 0059, REQ-003): Vorlauf, Uhrzeit and text. */
function SeriesReminderFields(props: {
  value: SeriesReminderDraft;
  onChange: (value: SeriesReminderDraft) => void;
  error: string | undefined;
  disabled: boolean;
}) {
  const { value, onChange } = props;
  return (
    <View style={{ gap: 12 }} testID="series-edit-reminder">
      <SwitchRow
        label="Erinnern"
        description="Meldet sich in der Glocke, vor jedem Termin."
        value={value.on}
        onValueChange={(on) => onChange({ ...value, on })}
        disabled={props.disabled}
        testID="series-edit-reminder-switch"
      />
      {value.on ? (
        <>
          <ChoiceChips
            label="Wann"
            options={SERIES_REMINDER_DAY_OPTIONS.map((option) => ({
              value: String(option.value),
              label: option.label,
            }))}
            value={String(value.offsetDays)}
            onChange={(offset) => onChange({ ...value, offsetDays: Number(offset) })}
            disabled={props.disabled}
            testID="series-edit-reminder-day"
          />
          <TimeField
            label="Uhrzeit"
            {...TIME_FIELD_WORDS}
            value={value.at}
            onChange={(time) => {
              if (time !== undefined) onChange({ ...value, at: time as TimeOfDay });
            }}
            disabled={props.disabled}
            testID="series-edit-reminder-time"
          />
          <TextField
            label="Woran erinnern? (optional)"
            value={value.text}
            onChangeText={(text) => onChange({ ...value, text })}
            placeholder="z. B. Geschenk besorgen"
            maxLength={MAX_REMINDER_TEXT}
            error={props.error}
            hint={reminderTextCounter(value.text)}
            testID="series-edit-reminder-text"
          />
        </>
      ) : null}
    </View>
  );
}

/** Spec 0119, REQ-005: a chosen time takes its Tageszeit along; without one the choice stays. */
function slotFollowingTime(slots: readonly MealSlot[], time: string | undefined, current: Id): Id {
  return (time ? slotForTime(slots, time as TimeOfDay) : undefined) ?? current;
}

function MoveForm(props: {
  series: ActivitySeries;
  on: ISODate;
  date: ISODate;
  slotId: Id;
  startsAt: TimeOfDay | undefined;
  endsAt: TimeOfDay | undefined;
  disabled: boolean;
  onBack: () => void;
  onMoved: () => void;
}) {
  const today = useToday();
  const household = useHousehold();
  const [date, setDate] = useState(props.date);
  const [slotId, setSlotId] = useState(props.slotId);
  const [startsAt, setStartsAt] = useState(props.startsAt);
  const [endsAt, setEndsAt] = useState(props.endsAt);
  const [error, setError] = useState<string | undefined>();
  const save = () => {
    try {
      moveOccurrence(props.series.id, props.on, {
        date,
        slotId: slotId === props.series.slotId ? undefined : slotId,
        startsAt: startsAt === props.series.startsAt ? undefined : startsAt,
        endsAt: endsAt === props.series.endsAt ? undefined : endsAt,
      });
    } catch (caught) {
      setError(errorMessage(caught, FAILED_MESSAGE));
      return;
    }
    toast.show({ message: `Termin auf ${formatPickerDate(date)} verschoben` });
    props.onMoved();
  };
  return (
    <Stack gap={14}>
      <Text variant="smallStrong" testID="occurrence-move-date">
        {formatPickerDate(date)}
      </Text>
      <PlanDateCalendar
        month={monthPickerStart(date, today)}
        today={today}
        marked={date}
        onSelect={setDate}
        testID="occurrence-move-calendar"
      />
      <Text variant="smallStrong">Tageszeit</Text>
      <ChoiceChips
        label="Tageszeit"
        options={household.mealSlots.map((slot) => ({ value: slot.id, label: slot.name }))}
        value={slotId}
        onChange={setSlotId}
        testID="occurrence-move-slot"
      />
      <TimeField
        label="Uhrzeit (optional)"
        {...TIME_FIELD_WORDS}
        value={startsAt}
        optional
        clearLabel="Uhrzeit entfernen"
        onChange={(time) => {
          setStartsAt(time as TimeOfDay | undefined);
          setSlotId(slotFollowingTime(household.mealSlots, time, slotId));
        }}
        // Spec 0196, REQ-006: an end before the start is the next day.
        hint={untilHint(startsAt, endsAt)}
        until={{
          value: endsAt,
          onChange: (time) => setEndsAt(time as TimeOfDay | undefined),
          clearLabel: '„bis“ entfernen',
        }}
        testID="occurrence-move-time"
      />
      {error ? (
        <Text variant="small" color="warn">
          {error}
        </Text>
      ) : null}
      <Row gap={10}>
        <Button
          label="Verschieben"
          icon="check"
          disabled={props.disabled}
          onPress={save}
          testID="occurrence-move-save"
        />
        <Button
          label="Zurück"
          variant="secondary"
          onPress={props.onBack}
          testID="occurrence-move-back"
        />
      </Row>
    </Stack>
  );
}

function Label(props: { children: string }) {
  return (
    <Text variant="smallStrong" style={{ marginBottom: 6 }}>
      {props.children}
    </Text>
  );
}

/**
 * "Serie bearbeiten" (spec 0126, REQ-001): the fields in the order, spacing, words and hints of an
 * entry's window — Wer ist dabei?, Uhrzeit, Zusatz, Erinnern, then "Rhythmus" where the entry has
 * "Wiederholen", and Tageszeit. The window's head saves it (REQ-002). The Notiz is the Termin's,
 * changed in the window itself (spec 0162, REQ-001).
 */
function EditForm(props: {
  series: ActivitySeries;
  draft: SeriesDraft;
  /** The opened Termin, when the changes may also apply from there on only (spec 0239). */
  laterStart: ISODate | undefined;
  onChange: (patch: Partial<SeriesDraft>) => void;
  errors: SeriesErrors;
  disabled: boolean;
  /** Why the fields are greyed out (offline). */
  hint: string | undefined;
}) {
  const { series, draft, onChange } = props;
  const today = useToday();
  const household = useHousehold();
  const members = useMembers();
  const kind = series.recipeId ? 'recipe' : series.restaurantId ? 'restaurant' : 'activity';
  const examples = ENTRY_EXAMPLES[kind];
  return (
    <Stack gap={20}>
      <Stack gap={10}>
        <Text variant="small" color="muted" testID="series-edit-scope">
          {draft.repeat.kind === 'none'
            ? 'Dieser Termin wird ein Einzeltermin; spätere Termine entfallen, frühere bleiben.'
            : props.laterStart && draft.fromTermin
              ? `Gilt für alle Termine ab ${formatPickerDate(props.laterStart)}; frühere bleiben, wie sie sind.`
              : 'Gilt für alle Termine ab heute; vergangene bleiben, wie sie waren.'}
        </Text>
        {props.laterStart && draft.repeat.kind !== 'none' ? (
          <ChoiceChips
            label="Gilt"
            options={[
              { value: 'termin', label: 'Ab diesem Termin' },
              { value: 'today', label: 'Ab heute' },
            ]}
            value={draft.fromTermin ? 'termin' : 'today'}
            onChange={(from) => onChange({ fromTermin: from === 'termin' })}
            disabled={props.disabled}
            testID="series-edit-from"
          />
        ) : null}
      </Stack>
      <SeriesTargetField
        series={series}
        value={draft.target}
        onChange={(target) => onChange({ target })}
        disabled={props.disabled}
        hint={props.hint}
      />
      <EaterPicker
        label={kind === 'activity' ? 'Wer ist dabei?' : undefined}
        members={members}
        eaterIds={draft.eaterIds}
        guests={draft.guests}
        onEaters={(eaterIds) => onChange({ eaterIds })}
        onGuests={(guests) => onChange({ guests })}
        disabled={props.disabled}
      />
      <TimeField
        label="Uhrzeit (optional)"
        {...TIME_FIELD_WORDS}
        value={draft.startsAt}
        optional
        clearLabel="Uhrzeit entfernen"
        onChange={(time) =>
          onChange({
            startsAt: time as TimeOfDay | undefined,
            slotId: slotFollowingTime(household.mealSlots, time, draft.slotId),
          })
        }
        hint={
          props.hint ??
          untilHint(draft.startsAt, draft.endsAt) ??
          (kind === 'restaurant'
            ? 'Die Uhrzeit, für die ihr reserviert habt.'
            : kind === 'activity'
              ? 'Wann es losgeht.'
              : undefined)
        }
        disabled={props.disabled}
        until={{
          value: draft.endsAt,
          onChange: (time) => onChange({ endsAt: time as TimeOfDay | undefined }),
          clearLabel: '„bis“ entfernen',
        }}
        testID="series-edit-time"
      />
      <TextField
        label="Zusatz"
        value={draft.note}
        onChangeText={(note) => onChange({ note })}
        maxLength={MAX_ENTRY_NOTE}
        placeholder={examples.zusatz}
        editable={!props.disabled}
        hint="Steht im Kalender in Klammern hinter dem Namen."
        testID="series-edit-note"
      />
      <SeriesReminderFields
        value={draft.reminder}
        onChange={(reminder) => onChange({ reminder })}
        error={props.errors.reminder}
        disabled={props.disabled}
      />
      <RepeatFields
        value={draft.repeat}
        onChange={(repeat) => onChange({ repeat })}
        startsOn={series.startsOn}
        today={today}
        disabled={props.disabled}
      />
      {household.mealSlots.length > 1 ? (
        <View>
          <Label>Tageszeit</Label>
          <ChoiceChips
            label="Tageszeit"
            options={household.mealSlots.map((slot) => ({ value: slot.id, label: slot.name }))}
            value={draft.slotId}
            onChange={(slotId) => onChange({ slotId })}
            disabled={props.disabled}
            testID="series-edit-slot"
          />
        </View>
      ) : null}
    </Stack>
  );
}
