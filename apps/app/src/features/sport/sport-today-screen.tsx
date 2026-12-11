import { useSportTypes, useToday, useWorkouts } from '@housekeeping/api';
import { formatLongDate, recentSportKeys, sportTypeOf } from '@housekeeping/core';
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
  useBreakpoint,
} from '@housekeeping/ui';

import { ProfileButton } from '@/features/shell/profile-button';

import { sportIcon, useMemberNames } from './sport-labels';
import { TimerSection } from './timer-section';
import { WorkoutRow } from './workout-row';
import { useWorkoutSheet } from './workout-sheet';

/** How many trainings „Zuletzt“ shows (spec 0111, REQ-004). */
const RECENT_COUNT = 5;

/**
 * Sport's „Heute“ (spec 0110, REQ-006; spec 0111, REQ-002, REQ-004): the date under the title,
 * quick starts with the three sports used last, „Zuletzt“ with the household's five newest
 * trainings; spec 0131, REQ-011: „Timer“ below the quick starts. Phones: the avatar in the header, ⊕ in the tab bar. Wider screens: „Training
 * eintragen“ top right.
 */
export function SportTodayScreen() {
  const { isPhone } = useBreakpoint();
  const today = useToday();
  const workouts = useWorkouts();
  const names = useMemberNames();
  const sheet = useWorkoutSheet();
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
                label="Training eintragen"
                icon="plus"
                onPress={() => sheet.open({})}
                testID="sport-add"
              />
            )
          }
          testID="sport-today-header"
        />
      }
    >
      <Stack gap={24}>
        <Row wrap gap={8}>
          {quickStarts.map((key) => {
            const sport = sportTypeOf(key, sportTypes);
            return (
              <Chip
                key={key}
                label={sport.name}
                icon={sportIcon(sport.icon)}
                onPress={() => sheet.open({ sportKey: key })}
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
            text="Trag ein, was ihr gemacht habt – das geht auch ohne Netz."
            testID="sport-today-empty"
          >
            <Button
              label="Training eintragen"
              icon="plus"
              variant="secondary"
              onPress={() => sheet.open({})}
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
