import {
  deleteWorkout,
  moveTrainingToToday,
  useSportGoals,
  useSportTypes,
  useToday,
  useWorkouts,
  type WorkoutListItem,
} from '@housekeeping/api';
import {
  formatLongDate,
  missedLabel,
  missedPlans,
  recentSportKeys,
  sportTypeOf,
  todayGoals,
  upcomingWorkouts,
  workoutTitle,
  type ISODate,
} from '@housekeeping/core';
import {
  Button,
  Chip,
  EmptyState,
  List,
  Row,
  Screen,
  ScreenHeader,
  Section,
  Stack,
  toast,
  useBreakpoint,
  useTheme,
} from '@housekeeping/ui';

import { useMemo } from 'react';
import { View } from 'react-native';

import { confirmFirst } from '@/features/shell/confirm-dialog';

import { DuelCard, RecentBestsCard } from './duel-card';
import { TodayGoals } from './goals-screen';

import { sportIcon, useMemberNames } from './sport-labels';
import {
  PersonEmpty,
  SportPersonFilterControl,
  useShownWorkouts,
  useSportPeople,
  type SportPeople,
} from './sport-person-filter';
import { WorkoutRow } from './workout-row';
import { TrainingWeeksCard } from './training-weeks-card';
import { useStartPlanned, useTrainingStart } from './training-start';
import { SportHeaderActions } from './sport-header-actions';

/** How many trainings „Zuletzt“ shows (spec 0111, REQ-004). */
const RECENT_COUNT = 5;
/** „Trainingszeit · letzte 8 Wochen“ (spec 0137, REQ-005). */
const TODAY_WEEKS = 8;

/**
 * Sport's „Heute“ as a tool (spec 0150, REQ-010, S-07 „Werkzeug zuerst“): „Nicht gemacht“, „Als
 * Nächstes“ with „Los“, „Training starten“ with the Sportarten used last, then the Duell (and on
 * wider screens the training time of 8 weeks) compact, and „Zuletzt“. „Neue Bestwerte“ and „Ziele“
 * only when there are some; no timer. Phones: the avatar in the header, ⊕ in the tab bar; wider
 * screens: „Training starten“ top right. Everything follows the person filter (spec 0137).
 */
export function SportTodayScreen() {
  const { isPhone } = useBreakpoint();
  const today = useToday();
  const workouts = useWorkouts();
  const names = useMemberNames();
  const start = useTrainingStart();
  const sportTypes = useSportTypes();
  const people = useSportPeople();
  const goals = useSportGoals();
  const quickStarts = recentSportKeys(workouts);
  // Spec 0140, AC-032: planned trainings stand under „Als Nächstes“, not under „Zuletzt“.
  const held = useMemo(
    () => workouts.filter((workout) => workout.status !== 'planned'),
    [workouts],
  );
  const recent = useShownWorkouts(held, people).slice(0, RECENT_COUNT);
  const hasGoals = useMemo(
    () => todayGoals(goals, workouts, people.shown, today).length > 0,
    [goals, workouts, people.shown, today],
  );
  const duel = <DuelCard workouts={workouts} shown={people.shown} me={people.me} names={names} />;
  const bests = (
    <RecentBestsCard workouts={workouts} shown={people.shown} names={names} quietWhenEmpty />
  );
  const quick = (
    <Section title="Training starten" testID="sport-quick">
      <Row wrap gap={8}>
        {quickStarts.map((key) => {
          const sport = sportTypeOf(key, sportTypes);
          return (
            <Chip
              key={key}
              label={sport.name}
              icon={sportIcon(sport.icon)}
              accessibilityLabel={`${sport.name} starten`}
              onPress={() => start.open(key)}
              testID={`sport-quick-${key}`}
            />
          );
        })}
        <Chip
          label="Andere …"
          icon="plus"
          accessibilityLabel="Training starten, andere Sportart"
          onPress={() => start.open()}
          testID="sport-quick-other"
        />
      </Row>
    </Section>
  );
  const recentPart =
    recent.length === 0 && people.filter !== 'all' && held.length > 0 ? (
      <PersonEmpty people={people} testID="sport-today-mine-empty" />
    ) : recent.length === 0 ? (
      <EmptyState
        icon="dumbbell"
        title="Noch keine Trainings"
        text="Starte oben ein Training oder trag eins für einen anderen Tag ein – auch ohne Netz."
        testID="sport-today-empty"
      />
    ) : (
      <Section title="Zuletzt" testID="sport-recent">
        <List>
          {recent.map((workout) => (
            <WorkoutRow key={workout.id} workout={workout} names={names} />
          ))}
        </List>
      </Section>
    );
  const plans = (
    <>
      <MissedSection workouts={workouts} people={people} today={today} names={names} />
      <UpcomingSection workouts={workouts} people={people} names={names} today={today} />
    </>
  );
  return (
    <Screen
      testID="sport-today"
      header={
        <ScreenHeader
          title="Heute"
          subtitle={formatLongDate(today)}
          above={
            isPhone ? (
              <SportPersonFilterControl people={people} testID="sport-person-filter" />
            ) : undefined
          }
          right={
            isPhone ? (
              <SportHeaderActions />
            ) : (
              <Row gap={16}>
                <SportPersonFilterControl people={people} testID="sport-person-filter" />
                <Button
                  label="Training starten"
                  icon="play"
                  onPress={() => start.open()}
                  testID="sport-add"
                />
              </Row>
            )
          }
          testID="sport-today-header"
        />
      }
    >
      <Stack gap={24}>
        {plans}
        {quick}
        {isPhone ? (
          <>
            {duel}
            {bests}
            {hasGoals ? <TodayGoals people={people} /> : null}
            {recentPart}
          </>
        ) : (
          <>
            <View style={{ flexDirection: 'row', gap: 20, alignItems: 'stretch' }}>
              <View style={{ flex: 3, minWidth: 0 }}>{duel}</View>
              <View style={{ flex: 2, minWidth: 0 }}>
                <TrainingWeeksCard
                  workouts={workouts}
                  shown={people.shown}
                  names={names}
                  weeks={TODAY_WEEKS}
                  title={`Trainingszeit · letzte ${TODAY_WEEKS} Wochen`}
                  testID="sport-today-weeks"
                />
              </View>
            </View>
            {bests}
            {hasGoals ? <TodayGoals people={people} /> : null}
            {recentPart}
          </>
        )}
      </Stack>
    </Screen>
  );
}

/**
 * „Als Nächstes“ (spec 0140, REQ-010; spec 0150, REQ-010): the planned trainings of the people
 * shown from today on, earliest first, at most five; my own of today with „Los“.
 */
function UpcomingSection(props: {
  workouts: readonly WorkoutListItem[];
  people: SportPeople;
  names: Record<string, string>;
  today: ISODate;
}) {
  const startPlanned = useStartPlanned();
  const upcoming = upcomingWorkouts(props.workouts, props.people.shown, props.today);
  if (upcoming.length === 0) return null;
  return (
    <Section title="Als Nächstes" testID="sport-upcoming">
      <List>
        {upcoming.map((workout) => (
          <WorkoutRow
            key={workout.id}
            workout={workout}
            names={props.names}
            controls={
              workout.memberId === props.people.me && workout.date === props.today ? (
                <Button
                  label="Los"
                  icon="play"
                  size="sm"
                  onPress={() => startPlanned(workout.id)}
                  testID={`sport-upcoming-start-${workout.id}`}
                />
              ) : undefined
            }
          />
        ))}
      </List>
    </Section>
  );
}

/**
 * „Nicht gemacht“ (spec 0150, REQ-009): plans whose day passed without a tick, with „Auf heute
 * verschieben“ and „Löschen“ after a dialog.
 */
function MissedSection(props: {
  workouts: readonly WorkoutListItem[];
  people: SportPeople;
  names: Record<string, string>;
  today: ISODate;
}) {
  const sportTypes = useSportTypes();
  const theme = useTheme();
  const inset = theme.shape.list === 'hairline' ? 0 : 14;
  const missed = missedPlans(props.workouts, props.people.shown, props.today);
  if (missed.length === 0) return null;
  const remove = (workout: WorkoutListItem) => {
    const title = workoutTitle(workout, sportTypes);
    confirmFirst({
      title: `„${title}“ löschen?`,
      message: 'Der Plan mit allen Übungen und Sätzen.',
      confirmLabel: 'Löschen',
      needsNetwork: false,
      onConfirm: () => {
        deleteWorkout(workout.id);
        toast.show({ message: `„${title}“ gelöscht` });
      },
      testID: `sport-missed-delete-${workout.id}`,
    });
  };
  return (
    <Section title="Nicht gemacht" testID="sport-missed">
      <List>
        {missed.flatMap((workout) => [
          <WorkoutRow
            key={workout.id}
            workout={workout}
            names={props.names}
            title={missedLabel(workoutTitle(workout, sportTypes), workout.date, props.today)}
          />,
          <View
            key={`${workout.id}-actions`}
            style={{ paddingHorizontal: inset, paddingBottom: 10 }}
          >
            <Row wrap gap={8}>
              <Button
                label="Auf heute verschieben"
                icon="calendar-days"
                size="sm"
                variant="secondary"
                onPress={() => moveTrainingToToday(workout.id)}
                testID={`sport-missed-move-${workout.id}`}
              />
              <Button
                label="Löschen"
                icon="trash"
                size="sm"
                variant="ghost"
                onPress={() => remove(workout)}
                testID={`sport-missed-remove-${workout.id}`}
              />
            </Row>
          </View>,
        ])}
      </List>
    </Section>
  );
}
