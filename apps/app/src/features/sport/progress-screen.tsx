import {
  useSportColors,
  useSportGoals,
  useSportTypes,
  useToday,
  useWeightEntries,
  useWorkouts,
} from '@housekeeping/api';
import {
  chartGoals,
  chartGoalText,
  daysBetween,
  DEFAULT_PROGRESS_WEEKS,
  exerciseSessions,
  formatGoalValue,
  formatKg,
  formatMetric,
  formatShortDate,
  METRIC_LABELS,
  metricSeries,
  metricsFor,
  progressExercises,
  progressHeadline,
  PROGRESS_RANGES,
  rangeWeekStarts,
  routeProgress,
  routeProgressText,
  routeSessions,
  runComparison,
  runRanges,
  sessionBestText,
  sessionSetsLabel,
  sessionSetsText,
  sportTypeOf,
  weekdayShort,
  weekLabel,
  weeklyExerciseVolume,
  weightHistory,
  weightText,
  type DistanceRangeKey,
  type ExerciseSession,
  type Id,
  type ProgressExercise,
  type ProgressMetric,
  type RunRow,
} from '@housekeeping/core';
import {
  Button,
  ChoiceChips,
  EmptyState,
  Icon,
  LineChart,
  PersonDot,
  Row,
  ScrollRow,
  Section,
  Stack,
  Surface,
  Text,
  useBreakpoint,
  useTheme,
  WeekBars,
} from '@housekeeping/ui';
import { useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';

import { exerciseHref, exercisesHref } from './exercise-links';
import { ProgressFrame, useProgressTab } from './progress-frame';
import { firstName, useMemberNames } from './sport-labels';
import { SportPersonFilterControl, useSportPeople } from './sport-person-filter';
import { workoutHref } from './sport-links';
import { TrainingWeeksCard } from './training-weeks-card';

/** What each chart says on top (REQ-007). */
const METRIC_TITLES: Record<ProgressMetric, string> = {
  weight: 'Bestes Gewicht je Training',
  oneRm: '1RM je Training · geschätzt nach Epley',
  volume: 'Volumen je Woche',
  relative: '1RM je Körpergewicht · geschätzt nach Epley',
  reps: 'Meiste Wiederholungen je Training',
  time: 'Längste Zeit je Training',
  distance: 'Längste Strecke je Training',
};

/** The table shows the newest trainings; the chart all of the range. */
const TABLE_ROWS = 12;

/**
 * „Fortschritt › Übungen“ (spec 0137, REQ-007 to REQ-010; design desk-fortschritt.png; spec 0152,
 * REQ-002): per exercise its line per person (best weight, estimated 1RM, × body weight) or its
 * volume per week, the trainings with it, trainings and minutes per week per person, and the way to
 * „Körper“. „Alle Übungen“ and „Verlauf öffnen“ lead to „Übungen“ and an exercise's page (REQ-003,
 * REQ-005). Everything from the local cache, so it reads the same offline.
 */
export function ProgressScreen() {
  const { isPhone } = useBreakpoint();
  const router = useRouter();
  const today = useToday();
  const workouts = useWorkouts();
  const entries = useWeightEntries();
  const names = useMemberNames();
  const people = useSportPeople();
  const [weeks, setWeeks] = useState<number>(DEFAULT_PROGRESS_WEEKS);
  const [chosen, setChosen] = useState<string | undefined>();
  const weekStarts = rangeWeekStarts(today, weeks);
  const from = weekStarts[0] ?? today;
  const exercises = useMemo(
    () => progressExercises(workouts, people.shown, from),
    [workouts, people.shown, from],
  );
  const exercise = exercises.find((each) => each.key === chosen) ?? exercises[0];
  const filter = <SportPersonFilterControl people={people} testID="sport-person-filter" />;

  const catalogId = exercise?.key.startsWith('id:') ? exercise.key.slice('id:'.length) : undefined;

  return (
    <ProgressFrame testID="sport-progress" filter={filter}>
      <Stack gap={24}>
        {/* Spec 0156, REQ-004 (R-23): one line that scrolls sideways, „1 Jahr“ never alone below. */}
        <ScrollRow>
          <ChoiceChips
            options={PROGRESS_RANGES.map((range) => ({
              value: String(range.weeks),
              label: range.label,
            }))}
            value={String(weeks)}
            onChange={(value) => setWeeks(Number(value))}
            label="Zeitraum"
            testID="progress-range"
          />
        </ScrollRow>
        <Section
          title="Übungen"
          action={
            <Button
              label="Alle Übungen"
              variant="link"
              size="sm"
              onPress={() => router.push(exercisesHref(isPhone))}
              testID="progress-all-exercises"
            />
          }
          testID="progress-exercises"
        >
          {exercise ? (
            <Stack gap={14}>
              <ChoiceChips
                options={exercises.map((each) => ({ value: each.key, label: each.name }))}
                value={exercise.key}
                onChange={setChosen}
                label="Übung"
                testID="progress-exercise"
              />
              {catalogId ? (
                <Row>
                  <Button
                    label={`Verlauf von ${exercise.name}`}
                    icon="chevron-right"
                    variant="link"
                    size="sm"
                    onPress={() => router.push(exerciseHref(catalogId))}
                    testID="progress-exercise-open"
                  />
                </Row>
              ) : null}
              <ExercisePart
                exercise={exercise}
                sessions={exerciseSessions(workouts, exercise.key, people.shown, from)}
                shown={people.shown}
                names={names}
                weekStarts={weekStarts}
                hasWeights={people.shown.some((memberId) =>
                  entries.some((entry) => entry.memberId === memberId),
                )}
              />
            </Stack>
          ) : (
            <EmptyState
              icon="chart-line"
              title="Noch keine Übungen in diesem Zeitraum"
              text="Hake im Training Sätze ab – dann siehst du hier, wie sich deine Übungen entwickeln."
              testID="progress-exercises-empty"
            />
          )}
        </Section>
        <RoutesPart shown={people.shown} names={names} from={from} />
        <RunsPart shown={people.shown} names={names} from={from} />
        <View
          style={{
            flexDirection: isPhone ? 'column' : 'row',
            gap: 20,
            alignItems: isPhone ? 'stretch' : 'flex-start',
          }}
        >
          <View style={{ flex: isPhone ? undefined : 3, minWidth: 0 }}>
            <TrainingWeeksCard
              workouts={workouts}
              shown={people.shown}
              names={names}
              weeks={weeks}
              title="Trainings je Woche"
              withSums
              testID="progress-weeks"
            />
          </View>
          <View style={{ flex: isPhone ? undefined : 2, minWidth: 0 }}>
            <BodyCard shown={people.shown} names={names} />
          </View>
        </View>
      </Stack>
    </ProgressFrame>
  );
}

/** The chart of the exercise and the table of its trainings, side by side on wide screens. */
function ExercisePart(props: {
  exercise: ProgressExercise;
  sessions: ExerciseSession[];
  shown: Id[];
  names: Record<string, string>;
  weekStarts: string[];
  hasWeights: boolean;
}) {
  const { isPhone } = useBreakpoint();
  return (
    <View
      style={{
        flexDirection: isPhone ? 'column' : 'row',
        gap: 20,
        alignItems: isPhone ? 'stretch' : 'flex-start',
      }}
    >
      <View style={{ flex: isPhone ? undefined : 3, minWidth: 0 }}>
        <ExerciseChart {...props} />
      </View>
      <View style={{ flex: isPhone ? undefined : 2, minWidth: 0 }}>
        <SessionsTable
          exercise={props.exercise}
          sessions={props.sessions}
          names={props.names}
          withPerson={props.shown.length > 1}
        />
      </View>
    </View>
  );
}

/**
 * The chart of an exercise with the choice of its value: „Fortschritt“ and the exercise's page
 * (spec 0152, REQ-005).
 */
export function ExerciseChart(props: {
  exercise: ProgressExercise;
  sessions: ExerciseSession[];
  shown: Id[];
  names: Record<string, string>;
  weekStarts: string[];
  hasWeights: boolean;
}) {
  const metrics = metricsFor(props.exercise.logType, props.hasWeights);
  const [picked, setPicked] = useState<ProgressMetric | undefined>();
  const metric = picked && metrics.includes(picked) ? picked : (metrics[0] ?? 'weight');
  return <ChartCard {...props} metric={metric} metrics={metrics} onMetric={setPicked} />;
}

function ChartCard(props: {
  exercise: ProgressExercise;
  sessions: ExerciseSession[];
  shown: Id[];
  names: Record<string, string>;
  weekStarts: string[];
  metric: ProgressMetric;
  metrics: ProgressMetric[];
  onMetric: (metric: ProgressMetric) => void;
}) {
  const today = useToday();
  const colors = useSportColors();
  const entries = useWeightEntries();
  const { metric } = props;
  const first = props.weekStarts[0] ?? today;
  return (
    <Surface padding={18} testID="progress-chart-card">
      <Stack gap={14}>
        <View
          style={{
            flexDirection: 'row',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 10,
          }}
        >
          <Text variant="sectionLabel" color="muted" heading testID="progress-chart-title">
            {METRIC_TITLES[metric]}
          </Text>
          {props.metrics.length > 1 ? (
            <View style={{ maxWidth: '100%' }}>
              <ChoiceChips
                options={props.metrics.map((value) => ({ value, label: METRIC_LABELS[value] }))}
                value={metric}
                onChange={props.onMetric}
                label="Wert"
                testID="progress-metric"
              />
            </View>
          ) : null}
        </View>
        {metric === 'volume' ? (
          <VolumeChart {...props} />
        ) : (
          <LinesChart {...props} entries={entries} colors={colors} first={first} today={today} />
        )}
      </Stack>
    </Surface>
  );
}

/**
 * One line per person, the newest value big with its change in the range (AC-025, AC-030); spec
 * 0138, REQ-013: a dashed line per running Leistungsziel and its line with the trend below.
 */
function LinesChart(props: {
  exercise: ProgressExercise;
  today: string;
  sessions: ExerciseSession[];
  shown: Id[];
  names: Record<string, string>;
  metric: ProgressMetric;
  entries: ReturnType<typeof useWeightEntries>;
  colors: Record<string, string>;
  first: string;
}) {
  const lines = props.shown
    .map((memberId) => ({
      memberId,
      points: metricSeries(props.sessions, memberId, props.metric, props.entries),
    }))
    .filter((line) => line.points.length > 0);
  const allWorkouts = useWorkouts();
  const allGoals = useSportGoals();
  const goals = chartGoals(
    allGoals,
    allWorkouts,
    props.exercise,
    props.metric,
    props.shown,
    props.today,
  );
  const values = [
    ...lines.flatMap((line) => line.points.map((point) => point.value)),
    ...goals.map((goal) => goal.target),
  ];
  const dates = lines.flatMap((line) => line.points.map((point) => point.date)).sort();
  const short = (value: number) =>
    props.metric === 'relative'
      ? (Math.round(value * 100) / 100).toFixed(2).replace('.', ',')
      : props.metric === 'weight' || props.metric === 'oneRm'
        ? formatKg(value)
        : formatMetric(value, props.metric);
  if (lines.length === 0) {
    return (
      <Text variant="small" color="muted" testID="progress-chart-empty">
        {props.metric === 'relative'
          ? 'Für diesen Wert braucht es einen Gewichtseintrag unter „Körper“.'
          : 'Für diesen Wert gibt es in diesem Zeitraum keine passenden Sätze.'}
      </Text>
    );
  }
  return (
    <Stack gap={14}>
      <Row wrap gap={24} align="flex-start">
        {lines.map((line) => {
          const headline = progressHeadline(line.points, props.metric);
          return (
            <View key={line.memberId} style={{ gap: 2 }}>
              {props.shown.length > 1 ? (
                <Row gap={6} align="center">
                  <PersonDot color={props.colors[line.memberId] ?? ''} />
                  <Text variant="small">{props.names[line.memberId] ?? ''}</Text>
                </Row>
              ) : null}
              <Text
                variant="display"
                style={{ fontVariant: ['tabular-nums'] }}
                testID={`progress-value-${line.memberId}`}
              >
                {headline?.value ?? ''}
              </Text>
              {headline?.change ? (
                <Text variant="small" color="muted" testID={`progress-change-${line.memberId}`}>
                  {headline.change}
                </Text>
              ) : null}
            </View>
          );
        })}
      </Row>
      <LineChart
        goals={goals.map((goal) => ({
          key: goal.id,
          value: goal.target,
          color: goal.memberId ? props.colors[goal.memberId] : undefined,
          label: `Ziel ${formatGoalValue(goal.target, goal.metric)}`,
        }))}
        series={lines.map((line) => ({
          key: line.memberId,
          color: props.colors[line.memberId],
          points: line.points.map((point) => ({
            x: daysBetween(props.first, point.date),
            y: point.value,
          })),
        }))}
        labels={{
          min: short(Math.min(...values)),
          max: short(Math.max(...values)),
          start: formatShortDate(dates[0] ?? props.first),
          end: formatShortDate(dates[dates.length - 1] ?? props.first),
        }}
        label={`${METRIC_LABELS[props.metric]}: ${lines
          .map((line) => {
            const firstValue = line.points[0]?.value ?? 0;
            const lastValue = line.points[line.points.length - 1]?.value ?? 0;
            return `${props.names[line.memberId] ?? ''} von ${formatMetric(firstValue, props.metric)} auf ${formatMetric(lastValue, props.metric)}`;
          })
          .join('; ')}${goals
          .map((goal) => `; Ziel ${formatGoalValue(goal.target, goal.metric)}`)
          .join('')}`}
        testID="progress-chart"
      />
      {goals.map((goal) => (
        <Row key={goal.id} gap={6} align="center">
          {props.shown.length > 1 && goal.memberId ? (
            <PersonDot color={props.colors[goal.memberId] ?? ''} />
          ) : null}
          <Text variant="small" color="muted" testID={`progress-goal-${goal.id}`}>
            {chartGoalText(goal, allWorkouts, props.today)}
          </Text>
        </Row>
      ))}
    </Stack>
  );
}

/** AC-028: the exercise's volume per week, a bar per person. */
function VolumeChart(props: {
  sessions: ExerciseSession[];
  shown: Id[];
  names: Record<string, string>;
  weekStarts: string[];
}) {
  const today = useToday();
  const colors = useSportColors();
  const series = props.shown.map((memberId) => ({
    key: memberId,
    color: colors[memberId],
    values: weeklyExerciseVolume(props.sessions, memberId, props.weekStarts),
  }));
  const sums = series.map((each) => ({
    memberId: each.key,
    total: each.values.reduce((sum, value) => sum + value, 0),
  }));
  return (
    <Stack gap={14}>
      <Row wrap gap={24} align="flex-start">
        {sums.map((sum) => (
          <View key={sum.memberId} style={{ gap: 2 }}>
            {props.shown.length > 1 ? (
              <Row gap={6} align="center">
                <PersonDot color={colors[sum.memberId] ?? ''} />
                <Text variant="small">{props.names[sum.memberId] ?? ''}</Text>
              </Row>
            ) : null}
            <Text
              variant="display"
              style={{ fontVariant: ['tabular-nums'] }}
              testID={`progress-value-${sum.memberId}`}
            >
              {formatMetric(sum.total, 'volume')}
            </Text>
            <Text variant="small" color="muted">
              {`in ${props.weekStarts.length} Wochen`}
            </Text>
          </View>
        ))}
      </Row>
      <WeekBars
        series={series}
        weeks={props.weekStarts.map((weekStart) => weekLabel(weekStart, today))}
        format={(value) => formatMetric(value, 'volume')}
        label={`Volumen je Woche: ${sums
          .map((sum) => `${props.names[sum.memberId] ?? ''} ${formatMetric(sum.total, 'volume')}`)
          .join(', ')} in ${props.weekStarts.length} Wochen`}
        currentLast
        testID="progress-volume"
      />
    </Stack>
  );
}

/** „Trainings mit Bankdrücken“: date, sets, best (★ for a Bestwert), person (AC-025, AC-030). */
function SessionsTable(props: {
  exercise: ProgressExercise;
  sessions: ExerciseSession[];
  names: Record<string, string>;
  withPerson: boolean;
}) {
  const router = useRouter();
  const theme = useTheme();
  const rows = [...props.sessions].reverse().slice(0, TABLE_ROWS);
  const head = (label: string, flex: number) => (
    <Text variant="small" color="muted" style={{ flex }}>
      {label}
    </Text>
  );
  return (
    <Surface padding={18} testID="progress-table">
      <Stack gap={10}>
        <Text variant="sectionLabel" color="muted" heading>
          {`Trainings mit ${props.exercise.name}`}
        </Text>
        {/* Spec 0156, REQ-004 (R-23): „Wdh. je Satz“ gets the room and wraps instead of „…“. */}
        <Row gap={8}>
          {head('Datum', 3)}
          {head(sessionSetsLabel(props.exercise.logType), 4)}
          {head('Bestes', 2)}
          {props.withPerson ? head('Person', 2) : null}
        </Row>
        {rows.map((session) => (
          <Pressable
            key={session.workout.id}
            accessibilityRole="button"
            accessibilityLabel={`${weekdayShort(session.date)} ${formatShortDate(session.date)}, ${sessionSetsText(session)}, bestes ${sessionBestText(session)}${session.record ? ', Bestwert' : ''}${props.withPerson ? `, ${props.names[session.memberId] ?? ''}` : ''}`}
            onPress={() => router.push(workoutHref(session.workout.id))}
            style={{
              flexDirection: 'row',
              gap: 8,
              minHeight: 44,
              alignItems: 'center',
              borderTopWidth: 1,
              borderTopColor: theme.colors.border,
            }}
            testID={`progress-session-${session.workout.id}`}
          >
            <Text style={{ flex: 3 }}>
              {`${weekdayShort(session.date)} ${formatShortDate(session.date)}`}
            </Text>
            <Text
              style={{ flex: 4, fontVariant: ['tabular-nums'] }}
              testID={`progress-session-${session.workout.id}-sets`}
            >
              {sessionSetsText(session)}
            </Text>
            <Row gap={4} style={{ flex: 2 }}>
              <Text variant="bodyStrong" style={{ fontVariant: ['tabular-nums'] }}>
                {sessionBestText(session)}
              </Text>
              {session.record ? <Icon name="star" size={14} color="star" /> : null}
            </Row>
            {props.withPerson ? (
              <Text style={{ flex: 2 }} numberOfLines={1}>
                {firstName(props.names[session.memberId] ?? '')}
              </Text>
            ) : null}
          </Pressable>
        ))}
      </Stack>
    </Surface>
  );
}

/**
 * Spec 0144, REQ-007: „Routen“ when the shown people have some in the range: per person and
 * Sportart Tops, Flash and the hardest grade, then the trainings newest first. None without Routen.
 */
function RoutesPart(props: { shown: Id[]; names: Record<string, string>; from: string }) {
  const router = useRouter();
  const theme = useTheme();
  const { isPhone } = useBreakpoint();
  const workouts = useWorkouts();
  const sportTypes = useSportTypes();
  const colors = useSportColors();
  const rows = useMemo(
    () => routeProgress(workouts, props.shown, props.from),
    [workouts, props.shown, props.from],
  );
  const sessions = useMemo(
    () => routeSessions(workouts, props.shown, props.from).slice(0, TABLE_ROWS),
    [workouts, props.shown, props.from],
  );
  if (rows.length === 0) return null;
  const person = (memberId: string) => firstName(props.names[memberId] ?? '');
  return (
    <Section title="Routen" testID="progress-routes">
      <View
        style={{
          flexDirection: isPhone ? 'column' : 'row',
          gap: 20,
          alignItems: isPhone ? 'stretch' : 'flex-start',
        }}
      >
        <View style={{ flex: isPhone ? undefined : 2, minWidth: 0 }}>
          <Surface padding={18}>
            <Stack gap={14}>
              {rows.map((row) => (
                <View
                  key={`${row.memberId}:${row.sportKey}`}
                  style={{ gap: 2 }}
                  testID={`progress-routes-${row.memberId}-${row.sportKey}`}
                >
                  <Row gap={6} align="center">
                    <PersonDot color={colors[row.memberId] ?? ''} />
                    <Text variant="small">
                      {`${person(row.memberId)} · ${sportTypeOf(row.sportKey, sportTypes).name}`}
                    </Text>
                  </Row>
                  <Text variant="bodyStrong" style={{ fontVariant: ['tabular-nums'] }}>
                    {routeProgressText(row)}
                  </Text>
                </View>
              ))}
            </Stack>
          </Surface>
        </View>
        <View style={{ flex: isPhone ? undefined : 3, minWidth: 0 }}>
          <Surface padding={18} testID="progress-route-sessions">
            <Stack gap={10}>
              <Text variant="sectionLabel" color="muted" heading>
                Trainings mit Routen
              </Text>
              {sessions.map((session) => {
                const date = `${weekdayShort(session.workout.date)} ${formatShortDate(session.workout.date)}`;
                const text = `${date} · ${person(session.memberId)} · ${session.text}`;
                return (
                  <Pressable
                    key={session.workout.id}
                    accessibilityRole="button"
                    accessibilityLabel={text}
                    onPress={() => router.push(workoutHref(session.workout.id))}
                    style={{
                      minHeight: 44,
                      justifyContent: 'center',
                      borderTopWidth: 1,
                      borderTopColor: theme.colors.border,
                    }}
                    testID={`progress-route-session-${session.workout.id}`}
                  >
                    <Text numberOfLines={2}>{text}</Text>
                  </Pressable>
                );
              })}
            </Stack>
          </Surface>
        </View>
      </View>
    </Section>
  );
}

/** Spec 0161, Entscheidung 11: the newest runs in the list. */
const RUN_ROWS = 30;

/**
 * Spec 0161, REQ-008: „Läufe“ when the shown people ran in the range: newest first, each with day,
 * Zeit, Strecke, Pace, Puls Ø, Schritte/min and kcal, filtered by Distanzbereich. Two lines per
 * run on a phone, columns on wide screens. None without runs.
 */
function RunsPart(props: { shown: Id[]; names: Record<string, string>; from: string }) {
  const router = useRouter();
  const theme = useTheme();
  const { isPhone } = useBreakpoint();
  const workouts = useWorkouts();
  const colors = useSportColors();
  const [chosen, setChosen] = useState<'all' | DistanceRangeKey>('all');
  const rows = useMemo(
    () => runComparison(workouts, props.shown, props.from),
    [workouts, props.shown, props.from],
  );
  if (rows.length === 0) return null;
  const ranges = runRanges(rows);
  const filter = ranges.some((range) => range.key === chosen) ? chosen : 'all';
  const shown = rows.filter((row) => filter === 'all' || row.range === filter).slice(0, RUN_ROWS);
  const many = props.shown.length > 1;
  const values = (row: RunRow) =>
    [
      row.time,
      row.distance,
      row.pace,
      row.avgHr ? `${row.avgHr} bpm` : undefined,
      row.cadence ? `${row.cadence} spm` : undefined,
      row.kcal ? `${row.kcal} kcal` : undefined,
    ].filter(Boolean) as string[];
  return (
    <Section title="Läufe" testID="progress-runs">
      <Stack gap={12}>
        <ScrollRow>
          <ChoiceChips
            options={[
              { value: 'all', label: 'Alle' },
              ...ranges.map((range) => ({ value: range.key, label: range.label })),
            ]}
            value={filter}
            onChange={(value) => setChosen(value as 'all' | DistanceRangeKey)}
            label="Distanzbereich"
            testID="progress-runs-range"
          />
        </ScrollRow>
        <Surface padding={isPhone ? 14 : 18}>
          {isPhone ? null : (
            <View style={{ flexDirection: 'row', gap: 12, paddingBottom: 8 }}>
              {['Tag', 'Zeit', 'Strecke', 'Pace', 'Puls Ø', 'Schritte/min', 'kcal'].map(
                (label, index) => (
                  <Text
                    key={label}
                    variant="small"
                    color="muted"
                    style={{
                      flex: index === 0 ? 1.6 : 1,
                      textAlign: index === 0 ? 'left' : 'right',
                    }}
                  >
                    {label}
                  </Text>
                ),
              )}
            </View>
          )}
          {shown.map((row) => {
            const date = `${weekdayShort(row.workout.date)} ${formatShortDate(row.workout.date)}`;
            const person = many ? ` · ${firstName(props.names[row.memberId] ?? '')}` : '';
            const text = `${date}${person}: ${values(row).join(', ')}`;
            return (
              <Pressable
                key={row.workout.id}
                accessibilityRole="button"
                accessibilityLabel={text}
                onPress={() => router.push(workoutHref(row.workout.id))}
                style={(state) => ({
                  minHeight: 44,
                  justifyContent: 'center',
                  paddingVertical: 6,
                  borderTopWidth: 1,
                  borderTopColor: theme.colors.border,
                  opacity: state.pressed ? 0.7 : 1,
                })}
                testID={`progress-run-${row.workout.id}`}
              >
                {isPhone ? (
                  // Two lines: day and Strecke · Zeit, then Pace, pulse, steps and kcal.
                  <Stack gap={2}>
                    <Row gap={8} justify="space-between" align="center">
                      <Row gap={6} align="center" style={{ flexShrink: 1 }}>
                        {many ? <PersonDot color={colors[row.memberId] ?? ''} /> : null}
                        <Text variant="small" color="muted" numberOfLines={1}>
                          {`${date}${person}`}
                        </Text>
                      </Row>
                      <Text variant="bodyStrong" style={{ fontVariant: ['tabular-nums'] }}>
                        {[row.distance, row.time].filter(Boolean).join(' · ')}
                      </Text>
                    </Row>
                    <Text variant="small" style={{ fontVariant: ['tabular-nums'] }}>
                      {values(row)
                        .slice(row.time ? 2 : 1)
                        .join(' · ')}
                    </Text>
                  </Stack>
                ) : (
                  <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
                    <Row gap={6} align="center" style={{ flex: 1.6 }}>
                      {many ? <PersonDot color={colors[row.memberId] ?? ''} /> : null}
                      <Text>{`${date}${person}`}</Text>
                    </Row>
                    {[row.time, row.distance, row.pace, row.avgHr, row.cadence, row.kcal].map(
                      (value, index) => (
                        <Text
                          key={index}
                          variant={index === 2 ? 'bodyStrong' : 'body'}
                          style={{ flex: 1, textAlign: 'right', fontVariant: ['tabular-nums'] }}
                        >
                          {value ?? '–'}
                        </Text>
                      ),
                    )}
                  </View>
                )}
              </Pressable>
            );
          })}
        </Surface>
      </Stack>
    </Section>
  );
}

/** REQ-010: the newest weight per person and the way to the tab „Körper“ (spec 0152). */
function BodyCard(props: { shown: Id[]; names: Record<string, string> }) {
  const show = useProgressTab();
  const entries = useWeightEntries();
  const colors = useSportColors();
  return (
    <Surface padding={18} testID="progress-body">
      <Stack gap={12}>
        <Text variant="sectionLabel" color="muted" heading>
          Körper
        </Text>
        {props.shown.map((memberId) => {
          const last = weightHistory(entries, memberId).at(-1);
          return (
            <Row key={memberId} gap={8} align="center">
              <PersonDot color={colors[memberId] ?? ''} />
              <Text testID={`progress-body-${memberId}`}>
                {`${props.names[memberId] ?? ''} ${
                  last
                    ? `${weightText(last.weightKg)} · ${formatShortDate(last.date)}`
                    : '· noch kein Gewicht'
                }`}
              </Text>
            </Row>
          );
        })}
        <Button
          label="Körper öffnen"
          icon="chevron-right"
          variant="secondary"
          onPress={() => show('koerper')}
          testID="progress-body-open"
        />
      </Stack>
    </Surface>
  );
}
