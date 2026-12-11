import {
  useRunningWorkout,
  useSportTypes,
  useToday,
  useWorkouts,
  type WorkoutListItem,
} from '@housekeeping/api';
import {
  forgottenSuggestion,
  forgottenText,
  formatLongDate,
  recentSportKeys,
  sportTypeOf,
  upcomingWorkouts,
  type ISODate,
} from '@housekeeping/core';
import {
  Button,
  Chip,
  EmptyState,
  List,
  Notice,
  Row,
  Screen,
  ScreenHeader,
  Section,
  Stack,
  useBreakpoint,
} from '@housekeeping/ui';

import { useRouter } from 'expo-router';
import { useMemo } from 'react';
import { View } from 'react-native';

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
import { TimerSection } from './timer-section';
import { clockTime } from './training-screen';
import { WorkoutRow } from './workout-row';
import { useTimerNow } from './timer-context';
import { TrainingWeeksCard } from './training-weeks-card';
import { finishHref, useStartPlanned, useTrainingStart } from './training-start';
import { SportHeaderActions } from './sport-header-actions';

/** How many trainings „Zuletzt“ shows (spec 0111, REQ-004). */
const RECENT_COUNT = 5;
/** „Trainingszeit · letzte 8 Wochen“ (spec 0137, REQ-005). */
const TODAY_WEEKS = 8;

/**
 * Sport's „Heute“ (spec 0110, REQ-006; spec 0111, REQ-002, REQ-004): the date under the title,
 * quick starts with the three sports used last, „Zuletzt“ with the household's five newest
 * trainings; spec 0131, REQ-011: „Timer“ below the quick starts. Phones: the avatar in the header,
 * ⊕ in the tab bar. Wider screens: „Training starten“ top right (spec 0132, REQ-001), and the
 * suggestion for a forgotten training (REQ-011). Spec 0137: the Duell der Woche and „Neue
 * Bestwerte“ on top, the person filter, and on wider screens the training time of 8 weeks beside
 * „Zuletzt“ (REQ-005; designs desk-heute.png, phone-heute.png). Spec 0136, REQ-010: „Zuletzt“
 * follows the person filter too.
 */
export function SportTodayScreen() {
  const { isPhone } = useBreakpoint();
  const today = useToday();
  const workouts = useWorkouts();
  const names = useMemberNames();
  const start = useTrainingStart();
  const sportTypes = useSportTypes();
  const people = useSportPeople();
  const quickStarts = recentSportKeys(workouts);
  // Spec 0140, AC-032: planned trainings stand under „Als Nächstes“, not under „Zuletzt“.
  const held = useMemo(
    () => workouts.filter((workout) => workout.status !== 'planned'),
    [workouts],
  );
  const recent = useShownWorkouts(held, people).slice(0, RECENT_COUNT);
  const upcoming = (
    <UpcomingSection workouts={workouts} people={people} names={names} today={today} />
  );
  const duel = <DuelCard workouts={workouts} shown={people.shown} me={people.me} names={names} />;
  const bests = (
    <RecentBestsCard
      workouts={workouts}
      shown={people.shown}
      names={names}
      quietWhenEmpty={isPhone}
    />
  );
  const quick = (
    <Row wrap gap={8}>
      {quickStarts.map((key) => {
        const sport = sportTypeOf(key, sportTypes);
        return (
          <Chip
            key={key}
            label={sport.name}
            icon={sportIcon(sport.icon)}
            onPress={() => start.open(key)}
            testID={`sport-quick-${key}`}
          />
        );
      })}
    </Row>
  );
  const recentPart =
    recent.length === 0 && people.filter !== 'all' && held.length > 0 ? (
      <PersonEmpty people={people} testID="sport-today-mine-empty" />
    ) : recent.length === 0 ? (
      <EmptyState
        icon="dumbbell"
        title="Noch keine Trainings"
        text="Starte ein Training oder trag eins nachträglich ein – das geht auch ohne Netz."
        testID="sport-today-empty"
      >
        <Button
          label="Training starten"
          icon="play"
          variant="secondary"
          onPress={() => start.open()}
          testID="sport-today-empty-add"
        />
      </EmptyState>
    ) : (
      <Section title="Zuletzt" testID="sport-recent">
        <List>
          {recent.map((workout) => (
            <WorkoutRow key={workout.id} workout={workout} names={names} />
          ))}
        </List>
      </Section>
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
        <ForgottenNotice />
        {isPhone ? (
          <>
            {duel}
            {quick}
            {upcoming}
            <TimerSection />
            {bests}
            <TodayGoals people={people} />
            {recentPart}
          </>
        ) : (
          <>
            <View style={{ flexDirection: 'row', gap: 20, alignItems: 'stretch' }}>
              <View style={{ flex: 3, minWidth: 0 }}>{duel}</View>
              <View style={{ flex: 2, minWidth: 0 }}>{bests}</View>
            </View>
            <TodayGoals people={people} />
            {quick}
            {upcoming}
            <TimerSection />
            {recent.length === 0 ? (
              recentPart
            ) : (
              <View style={{ flexDirection: 'row', gap: 20, alignItems: 'flex-start' }}>
                <View style={{ flex: 3, minWidth: 0 }}>
                  <TrainingWeeksCard
                    workouts={workouts}
                    shown={people.shown}
                    names={names}
                    weeks={TODAY_WEEKS}
                    title={`Trainingszeit · letzte ${TODAY_WEEKS} Wochen`}
                    testID="sport-today-weeks"
                  />
                </View>
                <View style={{ flex: 2, minWidth: 0 }}>{recentPart}</View>
              </View>
            )}
          </>
        )}
      </Stack>
    </Screen>
  );
}

/**
 * „Als Nächstes“ (spec 0140, REQ-010): the planned trainings of the people shown, earliest first,
 * at most five; my own of today or earlier with „Starten“.
 */
function UpcomingSection(props: {
  workouts: readonly WorkoutListItem[];
  people: SportPeople;
  names: Record<string, string>;
  today: ISODate;
}) {
  const startPlanned = useStartPlanned();
  const upcoming = upcomingWorkouts(props.workouts, props.people.shown);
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
              workout.memberId === props.people.me && workout.date <= props.today ? (
                <Button
                  label="Starten"
                  icon="play"
                  size="sm"
                  variant="secondary"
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

/** „Läuft seit 7 h – fertig mit dem letzten Satz um 18:52?“ (spec 0132, REQ-011, AC-041). */
function ForgottenNotice() {
  const workout = useRunningWorkout();
  const router = useRouter();
  const now = useTimerNow(workout !== undefined);
  const suggestion = workout ? forgottenSuggestion(workout, now) : undefined;
  if (!workout || !suggestion) return null;
  const end = suggestion.endAt ? clockTime(suggestion.endAt) : undefined;
  return (
    <Notice
      icon="clock"
      text={forgottenText(suggestion, end)}
      action={
        <Button
          label={end ? `Fertig um ${end}` : 'Fertig'}
          variant="secondary"
          size="sm"
          onPress={() =>
            router.push(
              finishHref(
                workout.id,
                suggestion.durationS === undefined
                  ? undefined
                  : Math.round(suggestion.durationS / 60),
              ),
            )
          }
          testID="sport-forgotten-finish"
        />
      }
      testID="sport-forgotten"
    />
  );
}
