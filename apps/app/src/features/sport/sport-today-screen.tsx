import { useRunningWorkout, useSportTypes, useToday, useWorkouts } from '@housekeeping/api';
import {
  forgottenSuggestion,
  forgottenText,
  formatLongDate,
  recentSportKeys,
  sportTypeOf,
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

import { ProfileButton } from '@/features/shell/profile-button';
import { useRouter } from 'expo-router';

import { sportIcon, useMemberNames } from './sport-labels';
import { TimerSection } from './timer-section';
import { clockTime } from './training-screen';
import { WorkoutRow } from './workout-row';
import { useTimerNow } from './timer-context';
import { finishHref, useTrainingStart } from './training-start';

/** How many trainings „Zuletzt“ shows (spec 0111, REQ-004). */
const RECENT_COUNT = 5;

/**
 * Sport's „Heute“ (spec 0110, REQ-006; spec 0111, REQ-002, REQ-004): the date under the title,
 * quick starts with the three sports used last, „Zuletzt“ with the household's five newest
 * trainings; spec 0131, REQ-011: „Timer“ below the quick starts. Phones: the avatar in the header, ⊕ in the tab bar. Wider screens: „Training
 * starten“ top right (spec 0132, REQ-001), and the suggestion for a forgotten training (REQ-011).
 */
export function SportTodayScreen() {
  const { isPhone } = useBreakpoint();
  const today = useToday();
  const workouts = useWorkouts();
  const names = useMemberNames();
  const start = useTrainingStart();
  const sportTypes = useSportTypes();
  const quickStarts = recentSportKeys(workouts);
  const recent = workouts.slice(0, RECENT_COUNT);
  return (
    <Screen
      testID="sport-today"
      header={
        <ScreenHeader
          title="Heute"
          subtitle={formatLongDate(today)}
          right={
            isPhone ? (
              <ProfileButton href="/sport/einstellungen" />
            ) : (
              <Button
                label="Training starten"
                icon="play"
                onPress={() => start.open()}
                testID="sport-add"
              />
            )
          }
          testID="sport-today-header"
        />
      }
    >
      <Stack gap={24}>
        <ForgottenNotice />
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
        <TimerSection />
        {recent.length === 0 ? (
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
        )}
      </Stack>
    </Screen>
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
