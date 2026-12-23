import {
  OfflineError,
  planOnDays,
  undoPlannedDays,
  useActivitiesById,
  useActivityKindsById,
  useActivitySeries,
  useActivitySeriesExceptions,
  useMembers,
  usePlanEntries,
  useSportColors,
  useSportTypes,
  useToday,
  useWorkouts,
  type DaysPlan,
  type PlanDay,
  type PlannedDay,
} from '@housekeeping/api';
import {
  addDays,
  dayInMonth,
  dayIsPlanned,
  daysKeptText,
  daysMissingText,
  daysPlannedText,
  dayTermin,
  entryLinkFields,
  formatPickerDate,
  isSportCalendarEntry,
  leaveOutDays,
  monthTitle,
  NEW_ENTRY,
  NO_DAYS,
  pickedDays,
  PLAN_DAYS_AHEAD,
  PLAN_DAYS_LIMIT_TEXT,
  PLAN_DAYS_MAX,
  PLAN_WEEKS,
  planDayLabel,
  planDaysSummary,
  seriesPlanEntries,
  TIME_FIELD_WORDS,
  togglePickedDay,
  usualStartTime,
  weekdayHeads,
  withPlanWeeks,
  withTime,
  workoutTitle,
  type DayPick,
  type DayTermin,
  type Id,
  type ISODate,
  type MealPlanEntry,
  type TimeOfDay,
  type Workout,
  type WorkoutLinkFields,
} from '@housekeeping/core';
import {
  Button,
  ChoiceChips,
  GroupLabel,
  Icon,
  List,
  ListRow,
  MonthCalendar,
  NeutralDot,
  PersonDot,
  Row,
  Stack,
  Text,
  TimeField,
  toast,
  Unfold,
  useRevealOnShow,
  type MonthCalendarDot,
} from '@housekeeping/ui';
import { useMemo, useRef, useState, type ReactNode } from 'react';
import { View } from 'react-native';

import { OFFLINE_UNDO_HINT, useOnlineOnly } from '@/features/shell/offline';

import { useEntryName } from './day-entries';
import { NewEntryFields, type EntryChoiceState } from './plan-choice';
import { firstName, useMemberNames } from './sport-labels';

// Spec 0235 „Vorlage auf mehrere Tage einplanen“: „Mehrere Tage“ in the sheets that plan a training.
// `useDaysPlan` holds the chosen days and says what each gets, `DaysCalendar` is the month to tap
// them in, `DaysTermine` shows and changes the Termin of each, and `run` plans them all.

/** How many days the list shows before „Alle 16 Tage zeigen“; one that needs a choice always. */
const DAYS_SHOWN = 6;

const UNDO_MS = 10_000;

interface DayRow {
  date: ISODate;
  /** Everyone has the plan on this day already (AC-012). */
  planned: boolean;
  termin: DayTermin;
  /** Of a new Termin. */
  time: TimeOfDay | undefined;
  candidates: MealPlanEntry[];
  /** What else the day holds, by name. */
  others: string[];
}

export interface DaysPlanState {
  /** The chip „Mehrere Tage“ of `DayChoice`. */
  several: { open: boolean; onOpen: () => void; onClose: () => void };
  pick: DayPick;
  rows: DayRow[];
  /** AC-005: a tap went over the limit. */
  full: boolean;
  toggle: (date: ISODate) => void;
  setWeeks: (weeks: number) => void;
  leaveOut: (days: readonly ISODate[]) => void;
  setTermin: (date: ISODate, value: string) => void;
  setTime: (date: ISODate, time: TimeOfDay | undefined) => void;
  /** The time every new Termin gets, undefined when they differ or have none. */
  commonTime: TimeOfDay | undefined;
  timesDiffer: boolean;
  month: ISODate;
  setMonth: (month: ISODate) => void;
  entriesOf: (date: ISODate) => MealPlanEntry[];
  workoutsOf: (date: ISODate) => Workout[];
  /** How many days „Planen“ plans, and why it is off. */
  count: number;
  problem: string | undefined;
  /** What a part of the days that did not work says (AC-022). */
  error: string | undefined;
  /** Plans them; true when the sheet can close. */
  run: (plan: DaysPlan, title: string) => Promise<boolean>;
  /** The sheet closes: what an incomplete run planned still gets its „Rückgängig“. */
  leave: () => void;
}

/** The activity entries and Termine and the trainings of the days from…to; nothing until `open`. */
function useByDay(open: boolean, from: ISODate, to: ISODate) {
  const workouts = useWorkouts();
  const entries = usePlanEntries();
  const series = useActivitySeries();
  const exceptions = useActivitySeriesExceptions();
  const entriesByDay = useMemo(() => {
    const byDay = new Map<ISODate, MealPlanEntry[]>();
    if (!open) return byDay;
    for (const entry of [...entries, ...seriesPlanEntries(series, exceptions, from, to)]) {
      if (entry.kind !== 'activity' || entry.date === null || entry.date < from) continue;
      byDay.set(entry.date, [...(byDay.get(entry.date) ?? []), entry]);
    }
    return byDay;
  }, [open, entries, series, exceptions, from, to]);
  const workoutsByDay = useMemo(() => {
    const byDay = new Map<ISODate, Workout[]>();
    for (const workout of open ? workouts : []) {
      if (workout.memberId === null) continue;
      byDay.set(workout.date, [...(byDay.get(workout.date) ?? []), workout]);
    }
    return byDay;
  }, [open, workouts]);
  return { entriesByDay, workoutsByDay };
}

export function useDaysPlan(input: {
  /** „Mehrere Tage“ is chosen; the sheet holds it, since „Womit“ and the Termin depend on it. */
  open: boolean;
  setOpen: (open: boolean) => void;
  /** The day chosen by hand before; a day only offered is not taken over (AC-003). */
  chosenDay: ISODate | undefined;
  termin: EntryChoiceState;
  seriesId: Id | null;
  sportKey: string | undefined;
  /** The name the plans get, for „steht schon im Plan“. */
  name: string | null;
  memberIds: readonly Id[];
  preset?: { date: ISODate; link: WorkoutLinkFields };
}): DaysPlanState {
  const { open, termin, sportKey, memberIds } = input;
  const today = useToday();
  const max = addDays(today, PLAN_DAYS_AHEAD);
  const online = !useOnlineOnly().disabled;
  const workouts = useWorkouts();
  const entries = usePlanEntries();
  const activitiesById = useActivitiesById();
  const kindsById = useActivityKindsById();
  const nameOf = useEntryName();
  const names = useMemberNames();

  const [pick, setPick] = useState<DayPick>(NO_DAYS);
  const [full, setFull] = useState(false);
  const [month, setMonth] = useState<ISODate>(input.chosenDay ?? today);
  const [terminOf, setTerminOf] = useState<Readonly<Record<ISODate, string>>>({});
  const [timeOf, setTimeOf] = useState<Readonly<Record<ISODate, TimeOfDay | undefined>>>({});
  const [error, setError] = useState<string>();
  /** What earlier rounds planned: one „Rückgängig“ takes all of them (AC-022). */
  const running = useRef(false);
  /** Closed while it was still planning: what is missing is said in the notice then. */
  const closed = useRef(false);
  const done = useRef<{ planned: PlannedDay[]; title: string }>({ planned: [], title: '' });

  const chosen = open ? pickedDays(pick, max) : [];
  const monthEnd = dayInMonth(month, 0, 31);
  const lastChosen = chosen.at(-1) ?? monthEnd;
  const last = lastChosen > monthEnd ? lastChosen : monthEnd;
  const { entriesByDay, workoutsByDay } = useByDay(open, today, last);

  const activityId = 'activityId' in termin.newEntry ? termin.newEntry.activityId : undefined;
  const usual = (date: ISODate) => usualStartTime(entries, activityId, date);
  const rows = chosen.map((date): DayRow => {
    const onDay = entriesByDay.get(date) ?? [];
    const candidates = onDay.filter((entry) =>
      isSportCalendarEntry(entry, activitiesById, kindsById),
    );
    const day = dayTermin({
      candidates,
      preset: input.preset?.date === date ? input.preset.link : undefined,
      seriesId: input.seriesId,
      sportKey,
      activitiesById,
      online,
      picked: terminOf[date],
    });
    const used = day.kind === 'use' ? day.entry : undefined;
    return {
      date,
      termin: day,
      candidates,
      planned: dayIsPlanned(workouts, {
        memberIds,
        date,
        sportKey: sportKey ?? '',
        name: input.name,
        link: used && entryLinkFields(used),
      }),
      time: date in timeOf ? timeOf[date] : termin.timeTouched ? termin.time : usual(date),
      others: onDay
        .filter((entry) => entry !== used && !(day.kind === 'choose' && candidates.includes(entry)))
        .map((entry) => withTime(nameOf(entry), entry.startsAt)),
    };
  });
  const todo = rows.filter((row) => !row.planned);
  const fresh = todo.filter((row) => row.termin.kind === 'new');
  const times = new Set(fresh.map((row) => row.time));
  const problem =
    chosen.length === 0
      ? 'Tipp mindestens einen Tag an'
      : todo.length === 0
        ? 'Steht schon alles im Plan'
        : todo.some((row) => row.termin.kind === 'offline')
          ? 'Offline – neue Termine brauchen Netz'
          : todo.some((row) => row.termin.kind === 'choose')
            ? 'Wähl einen Termin'
            : fresh.length > 0
              ? termin.newEntryProblem
              : undefined;

  const change = (next: DayPick) => {
    const tooMany = pickedDays(next, max).length > PLAN_DAYS_MAX;
    setFull(tooMany);
    if (!tooMany) setPick(next);
  };

  const undo = async (planned: readonly PlannedDay[]) => {
    try {
      const kept = await undoPlannedDays(planned);
      if (kept > 0) toast.show({ message: daysKeptText(kept) });
    } catch (caught) {
      toast.show({
        message:
          caught instanceof OfflineError ? OFFLINE_UNDO_HINT : 'Das ließ sich nicht zurücknehmen.',
        actionLabel: 'Nochmal',
        onAction: () => void undo(planned),
        duration: UNDO_MS,
      });
    }
  };

  /** One notice for everything planned, with one „Rückgängig“ (AC-015, AC-018, AC-027). */
  const tell = (missing: readonly ISODate[] = []) => {
    const { planned, title } = done.current;
    done.current = { planned: [], title: '' };
    if (planned.length === 0) return;
    const [, ...others] = memberIds;
    toast.show({
      message:
        missing.length > 0
          ? daysMissingText(planned.length, missing)
          : daysPlannedText(
              title,
              planned.length,
              others.map((id) => firstName(names[id] ?? '')),
            ),
      actionLabel: 'Rückgängig',
      // So much at once wants a second look at the month.
      duration: UNDO_MS,
      onAction: () => void undo(planned),
    });
  };

  const run = async (plan: DaysPlan, title: string) => {
    // A double tap (AC-024).
    if (running.current) return false;
    running.current = true;
    try {
      return await planAll(plan, title);
    } finally {
      running.current = false;
    }
  };

  const planAll = async (plan: DaysPlan, title: string) => {
    setError(undefined);
    const days = todo.map((row): PlanDay =>
      row.termin.kind === 'use'
        ? { date: row.date, link: entryLinkFields(row.termin.entry) }
        : { date: row.date, ...(row.time === undefined ? {} : { startsAt: row.time }) },
    );
    const { planned, missing } = await planOnDays(days, plan, termin.newEntry);
    done.current = { planned: [...done.current.planned, ...planned], title };
    if (missing.length === 0) {
      tell();
      return true;
    }
    if (closed.current) {
      tell(missing);
      return false;
    }
    // Only what is missing stays chosen, so „Planen“ again makes no doubles.
    setPick((before) =>
      leaveOutDays(
        before,
        pickedDays(before).filter((date) => !missing.includes(date)),
      ),
    );
    setError(daysMissingText(done.current.planned.length, missing));
    return false;
  };

  return {
    several: {
      open,
      onOpen: () => {
        input.setOpen(true);
        if (pick !== NO_DAYS || input.chosenDay === undefined || input.chosenDay < today) return;
        setPick(togglePickedDay(NO_DAYS, input.chosenDay));
        setMonth(input.chosenDay);
      },
      onClose: () => {
        input.setOpen(false);
        setError(undefined);
      },
    },
    pick,
    rows,
    full,
    toggle: (date) => change(togglePickedDay(pick, date)),
    setWeeks: (weeks) => change(withPlanWeeks(pick, weeks)),
    leaveOut: (days) => change(leaveOutDays(pick, days)),
    setTermin: (date, value) => setTerminOf((before) => ({ ...before, [date]: value })),
    setTime: (date, time) => setTimeOf((before) => ({ ...before, [date]: time })),
    commonTime: times.size === 1 ? fresh[0]?.time : undefined,
    timesDiffer: times.size > 1,
    month,
    setMonth,
    entriesOf: (date) => entriesByDay.get(date) ?? [],
    workoutsOf: (date) => workoutsByDay.get(date) ?? [],
    count: todo.length,
    problem,
    error,
    run,
    leave: () => {
      closed.current = true;
      tell();
    },
  };
}

/** „Planen“ with the number of days it plans (AC-002). */
export const planDaysLabel = (days: DaysPlanState) =>
  days.count === 0 ? 'Planen' : `${days.count} planen`;

/**
 * REQ-001, REQ-002: the month to tap the days in, with dots for what they hold, „Wiederholen“ and
 * what comes out of it.
 */
export function DaysCalendar(props: { days: DaysPlanState; testIDPrefix: string }) {
  const { days, testIDPrefix } = props;
  const today = useToday();
  const max = addDays(today, PLAN_DAYS_AHEAD);
  const colors = useSportColors();
  const members = useMembers();
  const names = useMemberNames();
  const sportTypes = useSportTypes();
  const nameOf = useEntryName();
  const dots = (date: ISODate): MonthCalendarDot[] => [
    ...(days.entriesOf(date).length > 0 ? [{}] : []),
    ...days.workoutsOf(date).flatMap((workout) => {
      const color = colors[workout.memberId ?? ''];
      return color ? [{ color, hollow: workout.status === 'planned' }] : [];
    }),
  ];
  const chosen = days.rows.map((row) => row.date);
  return (
    <Stack gap={12}>
      <MonthCalendar
        month={days.month}
        onMonthChange={days.setMonth}
        onSelect={days.toggle}
        title={monthTitle(days.month)}
        weekdayLabels={weekdayHeads(false)}
        previousLabel="Voriger Monat"
        nextLabel="Nächster Monat"
        dayLabel={(date) =>
          [
            formatPickerDate(date),
            ...days.entriesOf(date).map((entry) => withTime(nameOf(entry), entry.startsAt)),
            ...days
              .workoutsOf(date)
              .map(
                (workout) =>
                  `${firstName(names[workout.memberId ?? ''] ?? '')}: ${workoutTitle(workout, sportTypes)}`,
              ),
          ].join(', ')
        }
        selected={chosen}
        dots={dots}
        today={today}
        isDisabled={(date) => date < today || date > max}
        testID={`${testIDPrefix}-days`}
      />
      <Row wrap gap={12} align="center">
        <Legend text="Termin">
          <NeutralDot />
        </Legend>
        {members.map((member) => {
          const color = colors[member.id];
          return color ? (
            <Legend key={member.id} text={`Training ${firstName(member.name)}`}>
              <PersonDot color={color} size={6} hollow />
            </Legend>
          ) : null;
        })}
      </Row>
      <Stack gap={8}>
        <GroupLabel>Wiederholen</GroupLabel>
        <ChoiceChips
          label="Wiederholen"
          value={String(days.pick.weeks)}
          onChange={(weeks) => days.setWeeks(Number(weeks))}
          options={PLAN_WEEKS.map((weeks) => ({
            value: String(weeks),
            label: weeks === 1 ? 'Nein' : `${weeks} Wochen`,
          }))}
          fill
          testID={`${testIDPrefix}-weeks`}
        />
      </Stack>
      <Text
        variant={chosen.length === 0 ? 'small' : 'smallStrong'}
        color={chosen.length === 0 ? 'muted' : 'text'}
        testID={`${testIDPrefix}-days-summary`}
      >
        {planDaysSummary({
          days: chosen.length,
          fresh: days.rows.filter((row) => !row.planned && row.termin.kind === 'new').length,
          planned: days.rows.length - days.count,
          last: chosen.at(-1),
        })}
      </Text>
      {chosen.length > 0 && days.problem ? (
        <Text variant="small" color="warn" testID={`${testIDPrefix}-days-problem`}>
          {days.problem}
        </Text>
      ) : null}
      {days.full ? (
        <Text variant="small" color="warn" testID={`${testIDPrefix}-days-full`}>
          {PLAN_DAYS_LIMIT_TEXT}
        </Text>
      ) : null}
    </Stack>
  );
}

/** REQ-003: what happens on each day; a tap opens its Termin, its time and „Weglassen“. */
export function DaysTermine(props: {
  days: DaysPlanState;
  termin: EntryChoiceState;
  /** The plans bring exercises with values (AC-020). */
  withValues: boolean;
  busy: boolean;
  /** Why nothing was planned (AC-021). */
  error: string | undefined;
  testIDPrefix: string;
}) {
  const { days, termin, testIDPrefix } = props;
  const offline = useOnlineOnly().disabled;
  const nameOf = useEntryName();
  const [editing, setEditing] = useState<ISODate>();
  const [all, setAll] = useState(false);
  const [editNew, setEditNew] = useState(false);
  const { rows } = days;
  // The button is at the top of the window, what went wrong stands below the days.
  const error = props.error ?? days.error;
  const errorRef = useRevealOnShow(error);
  if (rows.length === 0) return null;

  const needs = (row: DayRow) =>
    !row.planned && (row.termin.kind === 'choose' || row.termin.kind === 'offline');
  // One hidden row alone would be a button for nothing.
  const short = !all && rows.length > DAYS_SHOWN + 1;
  const shown = short
    ? rows.filter((row, index) => index < DAYS_SHOWN || needs(row) || row.date === editing)
    : rows;
  const waiting = rows.filter((row) => !row.planned && row.termin.kind === 'offline');
  const fresh = rows.filter((row) => !row.planned && row.termin.kind === 'new');
  const what = (row: DayRow): string => {
    if (row.planned) return 'steht schon im Plan';
    switch (row.termin.kind) {
      case 'use':
        return `nutzt ${withTime(nameOf(row.termin.entry), row.termin.entry.startsAt)}`;
      case 'new':
        return `neuer Termin ${withTime(termin.newEntryName, row.time)}`;
      case 'choose':
        return 'Wähl einen Termin';
      case 'offline':
        return 'braucht Netz für einen neuen Termin';
    }
  };
  return (
    <Stack gap={12}>
      <Stack gap={8}>
        <GroupLabel>Termine</GroupLabel>
        <List testID={`${testIDPrefix}-day-list`}>
          {shown.map((row) => {
            const id = `${testIDPrefix}-day-row-${row.date}`;
            const open = editing === row.date;
            return (
              <View key={row.date}>
                <ListRow
                  title={planDayLabel(row.date)}
                  subtitle={
                    <Stack gap={2}>
                      <Text variant="small" color={needs(row) ? 'warn' : 'muted'}>
                        {what(row)}
                      </Text>
                      {row.others.length > 0 && !row.planned ? (
                        <Text variant="small" color="muted">
                          {`auch an dem Tag: ${row.others.join(', ')}`}
                        </Text>
                      ) : null}
                    </Stack>
                  }
                  accessibilityLabel={`${planDayLabel(row.date)}, ${what(row)}`}
                  hint={open ? 'Schließen' : 'Ändern oder weglassen'}
                  trailing={
                    <Icon name={open ? 'chevron-up' : 'chevron-down'} size={18} color="muted" />
                  }
                  onPress={() => setEditing(open ? undefined : row.date)}
                  testID={id}
                />
                <Unfold open={open}>
                  <Stack
                    gap={12}
                    style={{ paddingHorizontal: 16, paddingTop: 8, paddingBottom: 16 }}
                  >
                    {row.planned || row.candidates.length === 0 ? null : (
                      <ChoiceChips
                        label={`Termin am ${planDayLabel(row.date)}`}
                        value={
                          row.termin.kind === 'use'
                            ? row.termin.entry.id
                            : row.termin.kind === 'new'
                              ? NEW_ENTRY
                              : ''
                        }
                        onChange={(value) => days.setTermin(row.date, value)}
                        options={[
                          ...row.candidates.map((entry) => ({
                            value: entry.id,
                            label: withTime(nameOf(entry), entry.startsAt),
                          })),
                          ...(offline ? [] : [{ value: NEW_ENTRY, label: 'Neuer Termin' }]),
                        ]}
                        testID={`${id}-termin`}
                      />
                    )}
                    {!row.planned && row.termin.kind === 'new' ? (
                      <TimeField
                        label="Uhrzeit an diesem Tag"
                        {...TIME_FIELD_WORDS}
                        optional
                        value={row.time}
                        onChange={(time) => days.setTime(row.date, time as TimeOfDay | undefined)}
                        testID={`${id}-time`}
                      />
                    ) : null}
                    <Row>
                      <Button
                        label="Tag weglassen"
                        variant="secondary"
                        size="sm"
                        onPress={() => {
                          setEditing(undefined);
                          days.leaveOut([row.date]);
                        }}
                        testID={`${id}-leave-out`}
                      />
                    </Row>
                  </Stack>
                </Unfold>
              </View>
            );
          })}
        </List>
        {short ? (
          <Row>
            <Button
              label={`Alle ${rows.length} Tage zeigen`}
              variant="link"
              size="sm"
              onPress={() => setAll(true)}
              testID={`${testIDPrefix}-day-list-all`}
            />
          </Row>
        ) : null}
        {waiting.length > 0 ? (
          <Stack gap={8}>
            <Text variant="small" color="warn" testID={`${testIDPrefix}-days-offline`}>
              Offline – neue Termine brauchen Netz. Tage mit einem Termin gehen auch jetzt.
            </Text>
            <Row>
              <Button
                label={
                  waiting.length === 1 ? '1 Tag weglassen' : `${waiting.length} Tage weglassen`
                }
                variant="secondary"
                size="sm"
                onPress={() => days.leaveOut(waiting.map((row) => row.date))}
                testID={`${testIDPrefix}-days-offline-leave-out`}
              />
            </Row>
          </Stack>
        ) : null}
      </Stack>
      {fresh.length > 0 ? (
        <List>
          <View>
            <ListRow
              title={fresh.length === 1 ? 'Der neue Termin' : `Die ${fresh.length} neuen Termine`}
              subtitle={`${withTime(termin.newEntryName, days.commonTime)}${
                days.timesDiffer
                  ? ' · Uhrzeit je Tag verschieden'
                  : days.commonTime === undefined
                    ? ' · ohne Uhrzeit'
                    : ''
              }`}
              hint={editNew ? 'Schließen' : 'Aktivität und Uhrzeit für alle ändern'}
              trailing={
                <Icon name={editNew ? 'chevron-up' : 'chevron-down'} size={18} color="muted" />
              }
              onPress={() => setEditNew((before) => !before)}
              testID={`${testIDPrefix}-days-new`}
            />
            <Unfold open={editNew || termin.newEntryProblem !== undefined}>
              <View style={{ paddingHorizontal: 16, paddingTop: 8, paddingBottom: 16 }}>
                <NewEntryFields
                  choice={termin}
                  time={days.commonTime}
                  timeHint={
                    days.timesDiffer
                      ? 'Gerade je Tag verschieden. Hier gilt sie für alle.'
                      : undefined
                  }
                  testIDPrefix={testIDPrefix}
                />
              </View>
            </Unfold>
          </View>
        </List>
      ) : null}
      {props.withValues ? (
        <Text variant="small" color="muted" testID={`${testIDPrefix}-days-values`}>
          Alle Tage bekommen die Werte von jetzt. Steigerst du dazwischen, bleiben die späteren
          Pläne gleich; beim Training zeigt „Zuletzt“, was du geschafft hast.
        </Text>
      ) : null}
      {props.busy && offline ? (
        <Text variant="small" color="warn" testID={`${testIDPrefix}-days-waiting`}>
          Kein Netz – die Trainings werden angelegt, sobald es wieder da ist.
        </Text>
      ) : null}
      {error ? (
        <View ref={errorRef}>
          <Text variant="small" color="warn" testID={`${testIDPrefix}-days-error`}>
            {error}
          </Text>
        </View>
      ) : null}
    </Stack>
  );
}

function Legend(props: { text: string; children: ReactNode }) {
  return (
    <Row gap={6} align="center">
      {props.children}
      <Text variant="caption" color="muted">
        {props.text}
      </Text>
    </Row>
  );
}
