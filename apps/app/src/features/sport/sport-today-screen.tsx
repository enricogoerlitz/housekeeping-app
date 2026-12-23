import {
  deleteWorkout,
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
  otherSharedTrainings,
  recentSportKeys,
  recentWorkouts,
  sportTypeOf,
  todayGoals,
  todayWorkouts,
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

import { useMemo, useState } from 'react';
import { View } from 'react-native';
import { useRouter } from 'expo-router';

import { confirmFirst } from '@/features/shell/confirm-dialog';

import { DuelCard, RecentBestsCard } from './duel-card';
import { TodayGoals } from './goals-screen';

import { sportIcon, useMemberNames } from './sport-labels';
import {
  PersonEmpty,
  SportPersonFilterControl,
  useSportPeople,
  type SportPeople,
} from './sport-person-filter';
import { SharedTwice } from './shared-twice';
import { useTogetherRows, WorkoutRow } from './workout-row';
import { TrainingWeeksCard } from './training-weeks-card';
import { workoutHref } from './sport-links';
import { useTrainingStart } from './training-start';
import { SportHeaderActions } from './sport-header-actions';
import { TerminSheet } from './workout-calendar';

/** How many trainings „Zuletzt“ shows (spec 0111, REQ-004). */
const RECENT_COUNT = 5;
/** „Trainingszeit · letzte 8 Wochen“ (spec 0137, REQ-005). */
const TODAY_WEEKS = 8;

/**
 * Sport's „Heute“ as a tool (spec 0150, REQ-010, S-07 „Werkzeug zuerst“; spec 0155, REQ-002):
 * „Training heute“ first, then „Nicht gemacht“, „Als Nächstes“ (from tomorrow), „Training starten“
 * with the Sportarten used last, then the Duell (and on wider screens the training time of 8
 * weeks) compact, and „Zuletzt“ (before today). „Neue Bestwerte“ and „Ziele“ only when there are
 * some; no timer. Phones: the avatar in the header, ⊕ in the tab bar; wider screens: „Training
 * starten“ top right. Everything follows the person filter (spec 0137); a training group is one
 * row (spec 0155, REQ-004).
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
  // Spec 0155, REQ-002: „Zuletzt“ is before today, without missed plans; a group counts once.
  const before = useMemo(
    () => recentWorkouts(workouts, people.shown, today, Number.POSITIVE_INFINITY),
    [workouts, people.shown, today],
  );
  const recent = useTogetherRows(before, people.shown).slice(0, RECENT_COUNT);
  const anyBefore = workouts.some((workout) => workout.date < today);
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
    recent.length === 0 && people.filter !== 'all' && anyBefore ? (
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
          {recent.map((row) => (
            <WorkoutRow key={row.lead.id} workout={row.lead} together={row} names={names} />
          ))}
        </List>
      </Section>
    );
  const plans = (
    <>
      <TodaySection workouts={workouts} people={people} names={names} today={today} />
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
 * „Training heute“ (spec 0155, REQ-002): today's trainings of the people shown at the top, done or
 * not; mine with „Los“ while nothing is ticked, else „Weiter“. Both open the page.
 */
function TodaySection(props: {
  workouts: readonly WorkoutListItem[];
  people: SportPeople;
  names: Record<string, string>;
  today: ISODate;
}) {
  const router = useRouter();
  const ofToday = useMemo(
    () => todayWorkouts(props.workouts, props.people.shown, props.people.me, props.today),
    [props.workouts, props.people.shown, props.people.me, props.today],
  );
  const rows = useTogetherRows(ofToday, props.people.shown);
  if (rows.length === 0) return null;
  // Spec 0230, REQ-002: once below the rows, though both of the pairs stand there.
  const twice = rows.find((row) => otherSharedTrainings(row.lead, props.workouts).length > 0)?.lead;
  return (
    <Section
      title={rows.length === 1 ? 'Training heute' : 'Trainings heute'}
      testID="sport-today-now"
    >
      <List>
        {rows.map((row) => {
          const workout = row.lead;
          const started = workout.status === 'done';
          return (
            <WorkoutRow
              key={workout.id}
              workout={workout}
              together={row}
              names={props.names}
              controls={
                workout.memberId === props.people.me ? (
                  <Button
                    label={started ? 'Weiter' : 'Los'}
                    icon={started ? 'arrow-right' : 'play'}
                    size="sm"
                    onPress={() => router.push(workoutHref(workout.id))}
                    testID={`sport-today-open-${workout.id}`}
                  />
                ) : undefined
              }
            />
          );
        })}
      </List>
      {twice ? <SharedTwice workout={twice} /> : null}
    </Section>
  );
}

/**
 * „Als Nächstes“ (spec 0140, REQ-010; spec 0150, REQ-010; spec 0155, REQ-002): the planned
 * trainings of the people shown from tomorrow on, earliest first, at most five.
 */
function UpcomingSection(props: {
  workouts: readonly WorkoutListItem[];
  people: SportPeople;
  names: Record<string, string>;
  today: ISODate;
}) {
  const upcoming = useMemo(
    () => upcomingWorkouts(props.workouts, props.people.shown, props.today),
    [props.workouts, props.people.shown, props.today],
  );
  const rows = useTogetherRows(upcoming, props.people.shown);
  if (rows.length === 0) return null;
  return (
    <Section title="Als Nächstes" testID="sport-upcoming">
      <List>
        {rows.map((row) => (
          <WorkoutRow key={row.lead.id} workout={row.lead} together={row} names={props.names} />
        ))}
      </List>
    </Section>
  );
}

/**
 * „Nicht gemacht“ (spec 0150, REQ-009): plans whose day passed without a tick, with „Auf heute
 * verschieben“ (spec 0158: through „Termin ändern“ with today) and „Löschen“ after a dialog.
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
  // Spec 0158, REQ-009: today needs a Termin of today too.
  const [moving, setMoving] = useState<WorkoutListItem>();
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
                onPress={() => setMoving(workout)}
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
      {moving ? (
        <TerminSheet workout={moving} date={props.today} onClose={() => setMoving(undefined)} />
      ) : null}
    </Section>
  );
}
