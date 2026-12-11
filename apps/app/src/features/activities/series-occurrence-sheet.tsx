import {
  adoptOccurrence,
  cancelOccurrence,
  deleteActivitySeries,
  editActivitySeries,
  moveOccurrence,
  restoreOccurrence,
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
  useToday,
} from '@housekeeping/api';
import {
  formatPickerDate,
  MAX_REMINDER_TEXT,
  monthPickerStart,
  peopleLabel,
  planEntryCalendarEvent,
  calendarSlotIndex,
  canRateVisit,
  checkEntryNotes,
  MAX_ENTRY_NOTES,
  isPastVisit,
  notThereHint,
  reminderTextCounter,
  repeatRule,
  SERIES_REMINDER_DAY_OPTIONS,
  seriesPlanEntries,
  seriesReminderDraft,
  seriesReminderSave,
  seriesRuleLabel,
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
  type RepeatDraft,
  type TimeOfDay,
} from '@housekeeping/core';
import {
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

import { AnswerText } from '@/features/ai-agent/agent-answer-text';
import { AddToCalendar, appLink } from '@/features/calendar/add-to-calendar';
import { EaterPicker } from '@/features/meal-plan/plan-fields';
import { confirmFirst } from '@/features/shell/confirm-dialog';
import { errorMessage, FAILED_MESSAGE } from '@/features/shell/error-message';
import { useOnlineOnly } from '@/features/shell/offline';
import { VisitStars } from '@/features/shell/visits';
import { useOpenRecipe } from '@/features/recipes/navigation';
import { useOpenRestaurant } from '@/features/restaurants/navigation';
import { HomeEntryTraining } from '@/features/sport/entry-trainings';
import { PlanDateCalendar } from '@/lib/plan-date-calendar';

import { useActivityIcon } from './activity-photo';
import { useOpenActivity } from './navigation';
import { RepeatFields } from './series-fields';

type Mode = 'view' | 'move' | 'edit';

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
 * on (AC-009), "Serie löschen" and the activity's page. Every change needs the network.
 */
export function SeriesOccurrenceSheet(props: {
  seriesId: Id;
  on: ISODate;
  onClose: () => void;
  /** A page opened from it stands above (spec 0106, REQ-002): hidden at once, back at once. */
  suspended?: boolean;
}) {
  const series = useActivitySeries().find((candidate) => candidate.id === props.seriesId);
  const exceptions = useActivitySeriesExceptions();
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
  const [mode, setMode] = useState<Mode>('view');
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
  // "Übernehmen": a Termin of a recipe or restaurant becomes a real entry (shopping list, history).
  const adoptable = series.recipeId !== undefined || series.restaurantId !== undefined;
  const people = peopleLabel(series.eaterIds, series.guests, membersById);
  const rhythm = `${seriesRuleLabel(series.rule, series.startsOn)}, ${
    series.endsOn ? `bis ${formatPickerDate(series.endsOn)}` : 'dauerhaft'
  }`;
  // Spec 0059, REQ-001: this Termin as the calendar shows it, with the reminder of its series.
  const termin = seriesPlanEntries([series], exceptions, date, date).find(
    (entry) => entry.series?.on === props.on,
  );

  // Spec 0079, REQ-007: a past Termin is rated here as in "Wie war's?"; the stars make it an entry
  // of its own (Entscheidung 5), so the window closes and says so, without „Rückgängig“: the
  // entry keeps its stars changeable (spec 0120, REQ-003).
  const rated = (stars: number | null) => {
    if (stars === null) return;
    props.onClose();
    toast.show({ message: visitRatedMessage(stars, targetName ?? name) });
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

  const cancel = () =>
    confirmFirst({
      title: `Termin am ${formatPickerDate(date)} absagen?`,
      message: 'Nur dieser Termin fällt weg, die anderen der Serie bleiben.',
      confirmLabel: 'Absagen',
      testID: 'occurrence-cancel-confirm',
      onConfirm: () => run(() => cancelOccurrence(series.id, props.on), 'Termin abgesagt'),
    });
  const remove = () =>
    confirmFirst({
      title: `Serie „${name}“ löschen?`,
      message: 'Alle Termine der Serie verschwinden aus dem Kalender, auch vergangene.',
      confirmLabel: 'Löschen',
      testID: 'series-delete-confirm',
      onConfirm: () => run(() => deleteActivitySeries(series.id), 'Serie gelöscht'),
    });

  return (
    <Sheet
      visible
      suspended={props.suspended}
      onClose={props.onClose}
      title={mode === 'move' ? 'Termin verschieben' : mode === 'edit' ? 'Serie bearbeiten' : name}
      size="m"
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
      ) : mode === 'edit' ? (
        <EditForm
          series={series}
          on={props.on}
          disabled={online.disabled}
          onBack={() => setMode('view')}
          onSaved={props.onClose}
        />
      ) : (
        <Stack gap={14}>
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
          {series.notes ? (
            // Spec 0119, REQ-002: the Notiz of the series, as on a plan entry (Markdown).
            <View testID="occurrence-notes">
              <Text variant="smallStrong" style={{ marginBottom: 6 }}>
                Notiz
              </Text>
              <AnswerText
                text={series.notes}
                streaming={false}
                note
                small
                testID="occurrence-notes-text"
              />
            </View>
          ) : null}
          {/* Spec 0136, REQ-006: my training at a Termin of an activity with a Sportart. */}
          {activity ? <HomeEntryTraining entry={termin} title={name} /> : null}
          {termin && isPastVisit(termin, today) ? (
            <View testID="occurrence-visit">
              <Text variant="smallStrong" style={{ marginBottom: 6 }}>
                Wie war’s?
              </Text>
              <VisitStars entry={termin} today={today} testID="occurrence-visit" onRated={rated} />
              {canRateVisit(termin, me.id, today) ? null : (
                <Text variant="small" color="muted" testID="occurrence-visit-hint">
                  {notThereHint(termin)}
                </Text>
              )}
            </View>
          ) : null}
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
            {adoptable ? (
              <Button
                label="Übernehmen"
                icon="check"
                disabled={online.disabled}
                hint={online.hint ?? 'Macht diesen Termin zu einem normalen Eintrag.'}
                onPress={() =>
                  run(() => adoptOccurrence(series.id, props.on), `„${name}“ übernommen`)
                }
                testID="occurrence-adopt"
              />
            ) : null}
            <Button
              label="Termin verschieben"
              icon="calendar-days"
              variant="secondary"
              disabled={online.disabled}
              hint={online.hint}
              onPress={() => setMode('move')}
              testID="occurrence-move"
            />
            <Button
              label="Termin absagen"
              icon="calendar-off"
              variant="secondary"
              disabled={online.disabled}
              hint={online.hint}
              onPress={cancel}
              testID="occurrence-cancel"
            />
            <Button
              label="Serie bearbeiten"
              icon="pencil"
              variant="secondary"
              disabled={online.disabled}
              hint={online.hint}
              onPress={() => setMode('edit')}
              testID="series-edit"
            />
          </View>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
            {exception?.movedTo ? (
              <Button
                label="Verschieben zurücknehmen"
                icon="undo"
                variant="link"
                disabled={online.disabled}
                onPress={() =>
                  run(() => restoreOccurrence(series.id, props.on), 'Termin wieder am alten Tag')
                }
                testID="occurrence-restore"
              />
            ) : null}
            {recipe ? (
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
            {restaurant ? (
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
            {activity ? (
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
              disabled={online.disabled}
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

function EditForm(props: {
  series: ActivitySeries;
  /** The Termin the window was opened on: "Einmalig" makes it single (spec 0097, REQ-002). */
  on: ISODate;
  disabled: boolean;
  onBack: () => void;
  onSaved: () => void;
}) {
  const { series } = props;
  const today = useToday();
  const household = useHousehold();
  const members = useMembers();
  const [repeat, setRepeat] = useState<RepeatDraft>(() => repeatOf(series));
  const [slotId, setSlotId] = useState(series.slotId);
  const [startsAt, setStartsAt] = useState(series.startsAt);
  const [endsAt, setEndsAt] = useState(series.endsAt);
  const [note, setNote] = useState(series.note ?? '');
  const [notes, setNotes] = useState(series.notes ?? '');
  const [notesError, setNotesError] = useState<string | undefined>();
  const [eaterIds, setEaterIds] = useState(series.eaterIds);
  const [guests, setGuests] = useState(series.guests);
  const [reminder, setReminder] = useState(() => seriesReminderDraft(series.reminder));
  const [reminderError, setReminderError] = useState<string | undefined>();
  const [error, setError] = useState<string | undefined>();

  const save = () => {
    const rule = repeatRule(repeat);
    const notesCheck = checkEntryNotes(notes);
    if (!notesCheck.ok) {
      setNotesError(notesCheck.error);
      return;
    }
    if (!rule) {
      try {
        singleFromSeries(series.id, props.on, {
          slotId,
          startsAt,
          endsAt,
          note,
          notes,
          eaterIds,
          guests,
        });
      } catch (caught) {
        setError(errorMessage(caught, FAILED_MESSAGE));
        return;
      }
      toast.show({ message: 'Als Einzeltermin gespeichert' });
      props.onSaved();
      return;
    }
    const checked = seriesReminderSave(reminder);
    if (!checked.ok) {
      setReminderError(checked.error);
      return;
    }
    let kind: string;
    try {
      kind = editActivitySeries(
        series.id,
        {
          rule,
          endsOn: repeat.until,
          slotId,
          startsAt,
          endsAt,
          note,
          // Spec 0119, REQ-002: only a changed Notiz goes along.
          ...(notes === (series.notes ?? '') ? {} : { notes }),
          eaterIds,
          guests,
          reminder: checked.reminder,
        },
        today,
      ).kind;
    } catch (caught) {
      setError(errorMessage(caught, FAILED_MESSAGE));
      return;
    }
    toast.show({ message: kind === 'split' ? 'Serie ab heute geändert' : 'Serie geändert' });
    props.onSaved();
  };

  return (
    <Stack gap={16}>
      <Text variant="small" color="muted">
        {repeat.kind === 'none'
          ? 'Dieser Termin wird ein Einzeltermin; spätere Termine entfallen, frühere bleiben.'
          : 'Gilt für alle Termine ab heute; vergangene bleiben, wie sie waren.'}
      </Text>
      <RepeatFields
        value={repeat}
        onChange={setRepeat}
        startsOn={series.startsOn}
        today={today}
        disabled={props.disabled}
      />
      <Text variant="smallStrong">Tageszeit</Text>
      <ChoiceChips
        label="Tageszeit"
        options={household.mealSlots.map((slot) => ({ value: slot.id, label: slot.name }))}
        value={slotId}
        onChange={setSlotId}
        testID="series-edit-slot"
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
        until={{
          value: endsAt,
          onChange: (time) => setEndsAt(time as TimeOfDay | undefined),
          clearLabel: '„bis“ entfernen',
        }}
        testID="series-edit-time"
      />
      <EaterPicker
        label="Wer ist dabei?"
        members={members}
        eaterIds={eaterIds}
        guests={guests}
        onEaters={setEaterIds}
        onGuests={setGuests}
        disabled={props.disabled}
      />
      <TextField
        label="Zusatz"
        value={note}
        onChangeText={setNote}
        maxLength={120}
        testID="series-edit-note"
      />
      <TextField
        label="Notiz"
        value={notes}
        onChangeText={(value) => {
          setNotes(value);
          setNotesError(undefined);
        }}
        maxLength={MAX_ENTRY_NOTES}
        multiline
        grow
        growLines={12}
        error={notesError}
        hint="Mit Markdown: **fett**, *kursiv*, - Liste. Gilt für jeden Termin der Serie."
        testID="series-edit-notes"
      />
      <SeriesReminderFields
        value={reminder}
        onChange={(next) => {
          setReminder(next);
          setReminderError(undefined);
        }}
        error={reminderError}
        disabled={props.disabled}
      />
      {error ? (
        <Text variant="small" color="warn" testID="series-edit-error">
          {error}
        </Text>
      ) : null}
      <Row gap={10}>
        <Button
          label={repeat.kind === 'none' ? 'Als Einzeltermin speichern' : 'Speichern'}
          icon="check"
          disabled={props.disabled}
          onPress={save}
          testID="series-edit-save"
        />
        <Button
          label="Zurück"
          variant="secondary"
          onPress={props.onBack}
          testID="series-edit-back"
        />
      </Row>
    </Stack>
  );
}
