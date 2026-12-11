import {
  useEquipment,
  useExercises,
  useSportColors,
  useToday,
  useWeightEntries,
  useWorkouts,
} from '@housekeeping/api';
import {
  daysBetween,
  exerciseHistory,
  exerciseSubtitle,
  formatShortDate,
  metricsFor,
  rangeWeekStarts,
  setsSummary,
  weekdayShort,
  type Equipment,
} from '@housekeeping/core';
import {
  Button,
  EmptyState,
  IconButton,
  List,
  ListRow,
  PersonDot,
  Row,
  Screen,
  ScreenHeader,
  Section,
  Stack,
  Surface,
  Text,
  useBreakpoint,
} from '@housekeeping/ui';
import { useRouter, type Href } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { View } from 'react-native';

import { useOnlineOnly } from '@/features/shell/offline';
import { useOriginBack, usePageParams } from '@/lib/url-state';

import { ExerciseSheet } from './exercise-sheet';
import { ExerciseChart } from './progress-screen';
import { firstName, useMemberNames } from './sport-labels';
import { SportPersonFilterControl, useSportPeople } from './sport-person-filter';
import { workoutHref } from './training-start';

/** The chart needs at least this many weeks, as the shortest range of „Fortschritt“. */
const MIN_WEEKS = 4;

/**
 * One exercise (spec 0152, REQ-005, S-11): its Bestwert per person, the chart of „Fortschritt“ once
 * there are trainings, and „Letzte Male“ — the sets of each training, newest first, a tap opens it.
 * ✎ opens „Übung bearbeiten“ (online). Everything from the local cache, so it reads offline.
 */
export function ExerciseScreen() {
  const router = useRouter();
  const { isPhone } = useBreakpoint();
  const { params } = usePageParams('uebung');
  const exercises = useExercises();
  const equipment = useEquipment();
  const workouts = useWorkouts();
  const entries = useWeightEntries();
  const colors = useSportColors();
  const names = useMemberNames();
  const people = useSportPeople();
  const today = useToday();
  const online = useOnlineOnly();
  const origin = useOriginBack(params.von, 'katalog', {
    label: 'Übungen',
    href: '/sport/uebungen',
  });
  const [editing, setEditing] = useState(false);
  const exercise = exercises.find((entry) => entry.id === params.id);
  const history = useMemo(
    () =>
      exercise ? exerciseHistory(workouts, exercise.id, people.shown) : { sessions: [], bests: [] },
    [workouts, exercise, people.shown],
  );

  // Deleted in „Übung bearbeiten“: back to where it was opened from, not „nicht gefunden“.
  const shown = useRef(false);
  const { leave } = origin;
  useEffect(() => {
    if (exercise) shown.current = true;
    else if (shown.current) {
      shown.current = false;
      leave();
    }
  }, [exercise, leave]);

  if (!exercise) {
    return (
      <Screen
        testID="exercise-page"
        header={<ScreenHeader title="Übung" backLabel={origin.label} onBack={origin.back} />}
      >
        <EmptyState
          icon="person-standing"
          title="Übung nicht gefunden"
          text="Vielleicht wurde sie gelöscht."
          testID="exercise-not-found"
        >
          <Button
            label="Zu den Übungen"
            variant="secondary"
            onPress={() => router.replace('/sport/uebungen' as Href)}
            testID="exercise-not-found-back"
          />
        </EmptyState>
      </Screen>
    );
  }

  const equipmentById = Object.fromEntries(
    equipment.map((device) => [device.id, device]),
  ) as Record<string, Equipment | undefined>;
  const several = people.shown.length > 1;
  const filter = people.several ? (
    <SportPersonFilterControl people={people} testID="sport-person-filter" />
  ) : null;
  const edit = (
    <IconButton
      icon="pencil"
      label="Übung bearbeiten"
      disabled={online.disabled}
      hint={online.hint}
      onPress={() => setEditing(true)}
      testID="exercise-page-edit"
    />
  );
  const oldest = history.sessions[history.sessions.length - 1];
  const weeks = oldest
    ? Math.max(MIN_WEEKS, Math.ceil(daysBetween(oldest.date, today) / 7) + 1)
    : 0;
  const chartable = metricsFor(exercise.logType, false).length > 0;

  return (
    <Screen
      testID="exercise-page"
      header={
        <ScreenHeader
          title={exercise.name}
          subtitle={exerciseSubtitle(exercise, equipmentById) || undefined}
          backLabel={origin.label}
          onBack={origin.back}
          above={isPhone ? filter : undefined}
          right={
            isPhone ? (
              edit
            ) : (
              <Row gap={16} align="center">
                {filter}
                {edit}
              </Row>
            )
          }
          testID="exercise-page-header"
        />
      }
    >
      {history.sessions.length === 0 ? (
        <EmptyState
          icon="person-standing"
          title="Noch nicht trainiert"
          text="Sobald ein Satz dieser Übung abgehakt ist, stehen hier Bestwert und Verlauf."
          testID="exercise-history-empty"
        />
      ) : (
        <Stack gap={24}>
          <Section title="Bestwert" testID="exercise-bests">
            <Row wrap gap={24} align="flex-start">
              {history.bests.map((best) => (
                <View key={best.memberId} style={{ gap: 2 }}>
                  {several ? (
                    <Row gap={6} align="center">
                      <PersonDot color={colors[best.memberId] ?? ''} />
                      <Text variant="small">{names[best.memberId] ?? ''}</Text>
                    </Row>
                  ) : null}
                  <Text
                    variant="display"
                    style={{ fontVariant: ['tabular-nums'] }}
                    testID={`exercise-best-${best.memberId}`}
                  >
                    {best.text}
                  </Text>
                  <Text variant="small" color="muted">
                    {`${weekdayShort(best.date)} ${formatShortDate(best.date)}`}
                  </Text>
                </View>
              ))}
            </Row>
          </Section>
          {chartable && oldest ? (
            <ExerciseChart
              exercise={{
                key: `id:${exercise.id}`,
                name: exercise.name,
                logType: exercise.logType,
                trainings: history.sessions.length,
              }}
              sessions={[...history.sessions].reverse()}
              shown={people.shown}
              names={names}
              weekStarts={rangeWeekStarts(today, weeks)}
              hasWeights={people.shown.some((memberId) =>
                entries.some((entry) => entry.memberId === memberId),
              )}
            />
          ) : null}
          <Section title="Letzte Male" testID="exercise-sessions">
            <Surface padding={0}>
              <List>
                {history.sessions.map((session) => (
                  <ListRow
                    key={session.workout.id}
                    title={[
                      `${weekdayShort(session.date)} ${formatShortDate(session.date)}`,
                      several ? firstName(names[session.memberId] ?? '') : undefined,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                    subtitle={setsSummary(session.sets, exercise.logType)}
                    onPress={() => router.push(workoutHref(session.workout.id))}
                    testID={`exercise-session-${session.workout.id}`}
                  />
                ))}
              </List>
            </Surface>
          </Section>
        </Stack>
      )}
      {editing ? (
        <ExerciseSheet editing={{ id: exercise.id }} onClose={() => setEditing(false)} />
      ) : null}
    </Screen>
  );
}
