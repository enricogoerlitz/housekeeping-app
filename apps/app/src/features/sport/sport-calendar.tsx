import {
  useActivitiesById,
  useActivityKindsById,
  useActivitySeries,
  useActivitySeriesExceptions,
  useCurrentMemberId,
  useHousehold,
  usePlanEntries,
  useSportColors,
  useSportTypes,
  useToday,
  useWorkouts,
  type WorkoutListItem,
} from '@housekeeping/api';
import {
  activityIconOf,
  dayMonthLabel,
  entriesForDay,
  entryShownFor,
  isSportCalendarEntry,
  monthGrid,
  monthTitle,
  periodStart,
  seriesPlanEntries,
  shiftPeriod,
  sportCalendarDays,
  isStartDay,
  startActionLabel,
  togetherPeopleLabel,
  togetherRows,
  weekdayHeads,
  weekDates,
  weekRangeLabel,
  withTime,
  workoutPhase,
  workoutPhaseLabel,
  workoutsAtEntry,
  workoutTitle,
  type ISODate,
  type MealPlanEntry,
  type SportCalendarDay,
  type TogetherRow,
} from '@housekeeping/core';
import {
  Button,
  ChoiceChips,
  Icon,
  IconButton,
  List,
  ListRow,
  PersonDot,
  Row,
  Screen,
  ScreenHeader,
  Stack,
  Text,
  useBreakpoint,
  useTheme,
} from '@housekeeping/ui';
import { useIsFocused, useRouter } from 'expo-router';
import { useMemo } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { useAddressedId, useHandedHousehold } from '@/lib/addressed';
import { openOtherApp } from '@/lib/open-link';
import { usePageParams } from '@/lib/url-state';

import { useMemberNames } from './sport-labels';
import { SportEntrySheet, type OpenedEntry } from './sport-entry-sheet';
import { homeCalendarUrl } from './sport-links';
import { SportPersonFilterControl, useSportPeople } from './sport-person-filter';
import { SportHeaderActions } from './sport-header-actions';
import { useTrainingStart, workoutHref } from './training-start';
import { useEntryName } from './workout-calendar';

type CalendarView = 'week' | 'month';
/** Spec 0155, REQ-004: the day's trainings also as rows, one per training group. */
type Day = SportCalendarDay<WorkoutListItem, MealPlanEntry> & {
  rows: TogetherRow<WorkoutListItem>[];
};

/** How many lines a day of the month shows on wider screens before „+2“. */
const MONTH_LINES = 3;

/**
 * „Kalender“ in Sport (spec 0150, REQ-006, REQ-007; Entscheidung 8): Woche as a list per day and
 * Monat as a grid, the trainings of the people shown (filled dot done, ring planned) and the sport
 * Termine of Zuhause (Sportart or dumbbell). A tap on a day opens „Training starten“ with that day,
 * a training its page, a Termin its window; Termine are changed in Zuhause.
 */
export function SportCalendarScreen() {
  const address = usePageParams('kalender');
  const { params } = address;
  const today = useToday();
  const people = useSportPeople();
  const { isPhone } = useBreakpoint();
  const start = useTrainingStart();
  // The Termin window hides while a training page opened from it lies on top (as in Zuhause).
  const focused = useIsFocused();
  // A notification's household becomes active once; an addressed Termin of another own household
  // switches there (spec 0013, spec 0019 REQ-017), as the Zuhause calendar did for Sport (0136).
  useHandedHousehold(params.haushalt, address.replace);
  useAddressedId('planEntries', params.eintrag);
  useAddressedId('activitySeries', params.serie);
  // Woche unless the address says Monat (or Jahr, which Sport shows as its month).
  const view: CalendarView =
    params.ansicht === 'monat' || params.ansicht === 'jahr' ? 'month' : 'week';
  const day = params.tag ?? today;
  const first = periodStart(view, day);
  const dates = useMemo(
    () => (view === 'week' ? weekDates(first) : monthGrid(first).flat()),
    [view, first],
  );
  const days = useSportDays(dates, people.shown, people.filter);

  const show = (nextView: CalendarView, nextDay: ISODate) =>
    address.replace({
      ansicht: nextView === 'week' ? undefined : 'monat',
      tag: nextDay === today ? undefined : nextDay,
    });
  const openDay = (date: ISODate) => start.open(undefined, undefined, { date });
  const openEntry = (entry: MealPlanEntry) => {
    if (entry.series) address.open({ serie: entry.series.seriesId, termin: entry.series.on });
    else address.open({ eintrag: entry.id });
  };
  const opened: OpenedEntry | undefined = params.eintrag
    ? { entryId: params.eintrag }
    : params.serie && params.termin
      ? { seriesId: params.serie, on: params.termin }
      : undefined;
  const closeEntry = () =>
    address.close({ eintrag: undefined, serie: undefined, termin: undefined });

  const title = view === 'week' ? weekRangeLabel(first) : monthTitle(first);
  const home = (
    <Button
      // Spec 0156, REQ-006 (R-25): named for what it opens, beside the switch (the house).
      label={isPhone ? 'Zuhause-Kalender' : 'Im Zuhause-Kalender öffnen'}
      icon="external-link"
      variant="secondary"
      size="sm"
      accessibilityLabel="Im Zuhause-Kalender öffnen"
      onPress={() =>
        openOtherApp(
          homeCalendarUrl({ ansicht: view === 'week' ? 'woche' : 'monat', tag: params.tag }),
        )
      }
      testID="sport-calendar-home"
    />
  );

  return (
    <Screen
      testID="sport-calendar"
      header={
        <ScreenHeader
          title="Kalender"
          subtitle={title}
          above={
            isPhone ? (
              <SportPersonFilterControl people={people} testID="sport-person-filter" />
            ) : undefined
          }
          right={
            isPhone ? (
              <>
                {home}
                <SportHeaderActions />
              </>
            ) : (
              <Row gap={16}>
                <SportPersonFilterControl people={people} testID="sport-person-filter" />
                {home}
              </Row>
            )
          }
          testID="sport-calendar-header"
        />
      }
    >
      <Stack gap={16}>
        <Row wrap gap={12} style={{ alignItems: 'center', justifyContent: 'space-between' }}>
          <ChoiceChips
            label="Ansicht"
            value={view}
            onChange={(next) => show(next, day)}
            options={[
              { value: 'week', label: 'Woche' },
              { value: 'month', label: 'Monat' },
            ]}
            testID="sport-calendar-view"
          />
          <Row gap={4} style={{ alignItems: 'center' }}>
            <IconButton
              icon="chevron-left"
              label={view === 'week' ? 'Vorige Woche' : 'Voriger Monat'}
              variant="soft"
              size={40}
              onPress={() => show(view, shiftPeriod(view, first, -1))}
              testID="sport-calendar-previous"
            />
            <Button
              label="Heute"
              variant="secondary"
              size="sm"
              onPress={() => show(view, today)}
              testID="sport-calendar-today"
            />
            <IconButton
              icon="chevron-right"
              label={view === 'week' ? 'Nächste Woche' : 'Nächster Monat'}
              variant="soft"
              size={40}
              onPress={() => show(view, shiftPeriod(view, first, 1))}
              testID="sport-calendar-next"
            />
          </Row>
        </Row>
        {view === 'week' ? (
          <WeekList days={days} today={today} onDay={openDay} onEntry={openEntry} />
        ) : (
          <MonthGrid
            days={days}
            month={first}
            today={today}
            compact={isPhone}
            onDay={openDay}
            onEntry={openEntry}
          />
        )}
      </Stack>
      {opened ? (
        <SportEntrySheet
          key={'entryId' in opened ? opened.entryId : `${opened.seriesId}:${opened.on}`}
          opened={opened}
          onClose={closeEntry}
          suspended={!focused}
        />
      ) : null}
    </Screen>
  );
}

/** The days with their sport Termine (in the calendar's order) and trainings (AC-014 to AC-016). */
function useSportDays(
  dates: readonly ISODate[],
  shown: readonly string[],
  filter: ReturnType<typeof useSportPeople>['filter'],
): Day[] {
  const workouts = useWorkouts();
  const entries = usePlanEntries();
  const series = useActivitySeries();
  const exceptions = useActivitySeriesExceptions();
  const activitiesById = useActivitiesById();
  const kindsById = useActivityKindsById();
  const household = useHousehold();
  const me = useCurrentMemberId();
  return useMemo(() => {
    const from = dates[0];
    const to = dates[dates.length - 1];
    if (from === undefined || to === undefined) return [];
    const slotOrder = household.mealSlots.map((slot) => slot.id);
    const context = { series, exceptions };
    const inRange = [
      ...entries.filter((entry) => entry.date !== null && entry.date >= from && entry.date <= to),
      ...seriesPlanEntries(series, exceptions, from, to),
    ].filter(
      (entry) =>
        isSportCalendarEntry(entry, activitiesById, kindsById) &&
        entryShownFor(
          entry,
          filter,
          filter === 'all' ? [] : workoutsAtEntry(entry, workouts, context),
        ),
    );
    const ordered = dates.flatMap((date) =>
      entriesForDay(
        inRange.filter((entry) => entry.date === date),
        date,
        slotOrder,
      ),
    );
    return sportCalendarDays(dates, workouts, ordered, shown).map((day) => ({
      ...day,
      rows: togetherRows(day.trainings, workouts, me, shown),
    }));
  }, [
    dates,
    shown,
    me,
    filter,
    workouts,
    entries,
    series,
    exceptions,
    activitiesById,
    kindsById,
    household,
  ]);
}

/** The symbol of a sport Termin's activity. */
function useEntryIcon(): (entry: MealPlanEntry) => ReturnType<typeof activityIconOf> {
  const activitiesById = useActivitiesById();
  const kindsById = useActivityKindsById();
  return (entry) => {
    const activity = entry.activityId ? activitiesById[entry.activityId] : undefined;
    return activity ? activityIconOf(activity, kindsById) : 'dumbbell';
  };
}

/**
 * „gemacht“, „heute“, „geplant“, „nicht gemacht“ or „eingetragen“ (spec 0155, REQ-001, REQ-003):
 * never „geplant“ for today's training or one entered afterwards.
 */
function stateLabel(workout: WorkoutListItem, today: ISODate): string {
  return workoutPhaseLabel(workoutPhase(workout, today));
}

/** The person line of a row: „Enrico“, „Enrico + Nadja“, „Nadja · mit Enrico“. */
function rowPeople(row: TogetherRow<WorkoutListItem>, names: Record<string, string>): string {
  return row.members.length > 1 || row.hidden.length > 0
    ? togetherPeopleLabel(row, names)
    : (names[row.lead.memberId ?? ''] ?? '');
}

/** Woche (REQ-006): every day with its head (a tap starts there) and what it holds. */
function WeekList(props: {
  days: Day[];
  today: ISODate;
  onDay: (date: ISODate) => void;
  onEntry: (entry: MealPlanEntry) => void;
}) {
  const theme = useTheme();
  const names = useMemberNames();
  const colors = useSportColors();
  const sportTypes = useSportTypes();
  const nameOf = useEntryName();
  const iconOf = useEntryIcon();
  const router = useRouter();
  return (
    <View testID="sport-calendar-week" style={{ gap: 12 }}>
      {props.days.map((day) => {
        const isToday = day.date === props.today;
        const action = startActionLabel(day.date, props.today, false);
        const startable = isStartDay(day.date, props.today);
        const empty = day.entries.length === 0 && day.trainings.length === 0;
        return (
          <View key={day.date} style={{ gap: 6 }} testID={`sport-calendar-day-${day.date}`}>
            <Pressable
              onPress={() => props.onDay(day.date)}
              disabled={!startable}
              accessibilityRole="button"
              accessibilityLabel={`${dayMonthLabel(day.date)}: Training ${action === 'Starten' ? 'starten' : action === 'Planen' ? 'planen' : 'eintragen'}`}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                minHeight: 44,
                gap: 8,
              }}
              testID={`sport-calendar-day-${day.date}-start`}
            >
              <Text variant={isToday ? 'bodyStrong' : 'body'} color={isToday ? 'accent' : 'text'}>
                {isToday ? `Heute · ${dayMonthLabel(day.date)}` : dayMonthLabel(day.date)}
              </Text>
              <View style={{ flex: 1 }} />
              {startable ? <Icon name="plus" size={18} color="muted" /> : null}
            </Pressable>
            {empty ? null : (
              <List>
                {day.entries.map((entry) => (
                  <ListRow
                    key={entry.series ? `${entry.series.seriesId}:${entry.series.on}` : entry.id}
                    title={withTime(nameOf(entry), entry.startsAt)}
                    subtitle="Termin in Zuhause"
                    leading={<Icon name={iconOf(entry)} size={18} color="muted" />}
                    onPress={() => props.onEntry(entry)}
                    testID={`sport-calendar-entry-${entry.id}`}
                  />
                ))}
                {day.rows.map((row) => {
                  const workout = row.lead;
                  return (
                    <ListRow
                      key={workout.id}
                      title={workoutTitle(workout, sportTypes)}
                      subtitle={`${rowPeople(row, names)} · ${stateLabel(workout, props.today)}`}
                      leading={
                        <Row gap={3} align="center">
                          {row.members.map((member) =>
                            member.memberId && colors[member.memberId] ? (
                              <PersonDot
                                key={member.id}
                                color={colors[member.memberId] ?? ''}
                                hollow={member.status === 'planned'}
                                size={10}
                                testID={`sport-calendar-dot-${member.id}`}
                              />
                            ) : null,
                          )}
                        </Row>
                      }
                      onPress={() => router.push(workoutHref(workout.id))}
                      testID={`sport-calendar-training-${workout.id}`}
                    />
                  );
                })}
              </List>
            )}
            <View style={{ height: 1, backgroundColor: theme.colors.border, opacity: 0.6 }} />
          </View>
        );
      })}
    </View>
  );
}

/**
 * Monat (REQ-006, REQ-007): a tap on a day opens „Training starten“ with it. Wider screens name up
 * to three things per day, each a tap away; phones show dots (Entscheidung 10).
 */
function MonthGrid(props: {
  days: Day[];
  month: ISODate;
  today: ISODate;
  compact: boolean;
  onDay: (date: ISODate) => void;
  onEntry: (entry: MealPlanEntry) => void;
}) {
  const theme = useTheme();
  const colors = useSportColors();
  const sportTypes = useSportTypes();
  const nameOf = useEntryName();
  const iconOf = useEntryIcon();
  const router = useRouter();
  const weeks: Day[][] = [];
  for (let index = 0; index < props.days.length; index += 7) {
    weeks.push(props.days.slice(index, index + 7));
  }
  const monthKey = props.month.slice(0, 7);
  return (
    <View testID="sport-calendar-month">
      <View style={{ flexDirection: 'row' }}>
        {weekdayHeads(false).map((head) => (
          <Text
            key={head}
            variant="small"
            color="muted"
            style={{ flex: 1, textAlign: 'center', paddingBottom: 6 }}
          >
            {head}
          </Text>
        ))}
      </View>
      {weeks.map((week) => (
        <View key={week[0]?.date} style={{ flexDirection: 'row' }}>
          {week.map((day) => {
            const inMonth = day.date.slice(0, 7) === monthKey;
            const isToday = day.date === props.today;
            const lines = [
              ...day.entries.map((entry) => ({ kind: 'entry' as const, entry })),
              ...day.rows.map((row) => ({ kind: 'training' as const, workout: row.lead, row })),
            ];
            const count = lines.length;
            const action = startActionLabel(day.date, props.today, false);
            const startable = isStartDay(day.date, props.today);
            return (
              <View
                key={day.date}
                style={{
                  flex: 1,
                  minWidth: 0,
                  minHeight: props.compact ? 56 : 104,
                  padding: props.compact ? 4 : 6,
                  gap: 4,
                  borderTopWidth: 1,
                  borderColor: theme.colors.border,
                  opacity: inMonth ? 1 : 0.45,
                }}
              >
                {/* The day's tap lies behind its lines: a button may not hold the lines' buttons. */}
                <Pressable
                  onPress={() => props.onDay(day.date)}
                  disabled={!startable}
                  accessibilityRole="button"
                  accessibilityLabel={`${dayMonthLabel(day.date)}${count > 0 ? `, ${count} Einträge` : ''}: Training ${action === 'Starten' ? 'starten' : action === 'Planen' ? 'planen' : 'eintragen'}`}
                  testID={`sport-calendar-cell-${day.date}`}
                  style={(state) => ({
                    ...StyleSheet.absoluteFill,
                    backgroundColor: (state as { hovered?: boolean }).hovered
                      ? theme.colors.surface
                      : 'transparent',
                  })}
                />
                <View
                  pointerEvents="none"
                  style={{
                    alignSelf: props.compact ? 'center' : 'flex-start',
                    minWidth: 24,
                    height: 24,
                    borderRadius: 12,
                    alignItems: 'center',
                    justifyContent: 'center',
                    backgroundColor: isToday ? theme.colors.accent : 'transparent',
                  }}
                >
                  <Text variant="small" color={isToday ? 'onAccent' : 'text'}>
                    {String(Number(day.date.slice(8, 10)))}
                  </Text>
                </View>
                {props.compact ? (
                  <View
                    pointerEvents="none"
                    style={{
                      flexDirection: 'row',
                      flexWrap: 'wrap',
                      justifyContent: 'center',
                      gap: 3,
                    }}
                  >
                    {day.entries.slice(0, 2).map((entry) => (
                      <Icon key={`${entry.id}`} name={iconOf(entry)} size={11} color="muted" />
                    ))}
                    {day.trainings
                      .slice(0, 4)
                      .map((workout) =>
                        workout.memberId && colors[workout.memberId] ? (
                          <PersonDot
                            key={workout.id}
                            color={colors[workout.memberId] ?? ''}
                            hollow={workout.status === 'planned'}
                            size={7}
                            testID={`sport-calendar-dot-${workout.id}`}
                          />
                        ) : null,
                      )}
                  </View>
                ) : (
                  <>
                    {lines.slice(0, MONTH_LINES).map((line) =>
                      line.kind === 'entry' ? (
                        <Pressable
                          key={`e-${line.entry.id}`}
                          onPress={() => props.onEntry(line.entry)}
                          accessibilityRole="button"
                          style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}
                          testID={`sport-calendar-entry-${line.entry.id}`}
                        >
                          <Icon name={iconOf(line.entry)} size={12} color="muted" />
                          <Text variant="small" color="muted" numberOfLines={1} style={{ flex: 1 }}>
                            {withTime(nameOf(line.entry), line.entry.startsAt)}
                          </Text>
                        </Pressable>
                      ) : (
                        <Pressable
                          key={`t-${line.workout.id}`}
                          onPress={() => router.push(workoutHref(line.workout.id))}
                          accessibilityRole="button"
                          style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}
                          testID={`sport-calendar-training-${line.workout.id}`}
                        >
                          {line.row.members.map((member) =>
                            member.memberId && colors[member.memberId] ? (
                              <PersonDot
                                key={member.id}
                                color={colors[member.memberId] ?? ''}
                                hollow={member.status === 'planned'}
                                size={8}
                                testID={`sport-calendar-dot-${member.id}`}
                              />
                            ) : null,
                          )}
                          <Text variant="small" numberOfLines={1} style={{ flex: 1 }}>
                            {workoutTitle(line.workout, sportTypes)}
                          </Text>
                        </Pressable>
                      ),
                    )}
                    {count > MONTH_LINES ? (
                      <View pointerEvents="none">
                        <Text variant="small" color="muted">{`+${count - MONTH_LINES}`}</Text>
                      </View>
                    ) : null}
                  </>
                )}
              </View>
            );
          })}
        </View>
      ))}
    </View>
  );
}
