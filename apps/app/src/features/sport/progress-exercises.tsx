import {
  useSportColors,
  useSportGoals,
  useToday,
  useWeightEntries,
  useWorkouts,
} from '@housekeeping/api';
import {
  chartGoals,
  chartGoalText,
  daysBetween,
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
  sessionBestText,
  sessionSetsLabel,
  sessionSetsText,
  weekdayShort,
  weekLabel,
  weeklyExerciseVolume,
  type ExerciseSession,
  type Id,
  type ProgressExercise,
  type ProgressMetric,
  type Workout,
} from '@housekeeping/core';
import {
  Button,
  ChoiceChips,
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
import { Columns } from './progress-parts';
import { firstName } from './sport-labels';
import { workoutHref } from './sport-links';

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
 * „Übungen“ of a Sportart with exercises (spec 0137, REQ-007 to REQ-010; spec 0233, REQ-011): per
 * exercise its line per person (best weight, estimated 1RM, × body weight) or its volume per week,
 * and the trainings with it. Offered are the exercises trained in this Sportart; the chart counts
 * them in every training. Nothing without one in the range.
 */
export function ExercisesPart(props: {
  /** The trainings of the Sportart. */
  sportWorkouts: readonly Workout[];
  shown: Id[];
  names: Record<string, string>;
  weekStarts: string[];
}) {
  const { isPhone } = useBreakpoint();
  const router = useRouter();
  const workouts = useWorkouts();
  const entries = useWeightEntries();
  const [chosen, setChosen] = useState<string | undefined>();
  const { shown, sportWorkouts } = props;
  const from = props.weekStarts[0] ?? '';
  const exercises = useMemo(
    () => progressExercises(sportWorkouts, shown, from),
    [sportWorkouts, shown, from],
  );
  const exercise = exercises.find((each) => each.key === chosen) ?? exercises[0];
  const key = exercise?.key;
  const sessions = useMemo(
    () => (key ? exerciseSessions(workouts, key, shown, from) : []),
    [workouts, key, shown, from],
  );
  if (!exercise) return null;
  const catalogId = exercise.key.startsWith('id:') ? exercise.key.slice('id:'.length) : undefined;
  return (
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
      <Stack gap={14}>
        {/* Spec 0233, REQ-011: one line that scrolls, so the chart is not pushed off a phone. */}
        <ScrollRow>
          <ChoiceChips
            options={exercises.map((each) => ({ value: each.key, label: each.name }))}
            value={exercise.key}
            onChange={setChosen}
            label="Übung"
            testID="progress-exercise"
          />
        </ScrollRow>
        <Columns weights={[3, 2]}>
          <ExerciseChart
            exercise={exercise}
            sessions={sessions}
            shown={shown}
            names={props.names}
            weekStarts={props.weekStarts}
            hasWeights={shown.some((id) => entries.some((entry) => entry.memberId === id))}
          />
          <SessionsTable
            exercise={exercise}
            sessions={sessions}
            names={props.names}
            withPerson={shown.length > 1}
          />
        </Columns>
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
      </Stack>
    </Section>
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
          {head('Bestes', 2.4)}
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
            <Row gap={4} style={{ flex: 2.4 }}>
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
