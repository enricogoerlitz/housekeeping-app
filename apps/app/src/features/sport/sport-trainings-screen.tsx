import { useWorkouts } from '@housekeeping/api';
import { workoutMonthGroups } from '@housekeeping/core';
import {
  Button,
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

import { useMemberNames } from './sport-labels';
import {
  PersonEmpty,
  SportPersonFilterControl,
  useShownWorkouts,
  useSportPeople,
} from './sport-person-filter';
import { WorkoutRow } from './workout-row';
import { useTrainingStart } from './training-start';

/**
 * „Trainings“ (spec 0111, REQ-004): every training of the household, newest first, under month
 * headings. Read from the local cache, so it works offline. Spec 0136, REQ-010: the person filter of spec 0137.
 */
export function SportTrainingsScreen() {
  const { isPhone } = useBreakpoint();
  const all = useWorkouts();
  const people = useSportPeople();
  const workouts = useShownWorkouts(all, people);
  const names = useMemberNames();
  const start = useTrainingStart();
  const groups = workoutMonthGroups(workouts);
  return (
    <Screen
      testID="sport-trainings"
      header={
        <ScreenHeader
          title="Trainings"
          above={
            isPhone ? (
              <SportPersonFilterControl people={people} testID="sport-person-filter" />
            ) : undefined
          }
          right={
            isPhone ? (
              <ProfileButton href="/sport/einstellungen" />
            ) : (
              <Row gap={16}>
                <SportPersonFilterControl people={people} testID="sport-person-filter" />
                <Button
                  label="Training starten"
                  icon="play"
                  onPress={() => start.open()}
                  testID="sport-trainings-add"
                />
              </Row>
            )
          }
          testID="sport-trainings-header"
        />
      }
    >
      <Stack gap={24}>
        {groups.length === 0 && people.filter !== 'all' && all.length > 0 ? (
          <PersonEmpty people={people} testID="sport-trainings-mine-empty" />
        ) : groups.length === 0 ? (
          <EmptyState
            icon="dumbbell"
            title="Noch keine Trainings"
            text="Starte ein Training oder trag eins nachträglich ein – das geht auch ohne Netz."
            testID="sport-trainings-empty"
          >
            <Button
              label="Training starten"
              icon="play"
              variant="secondary"
              onPress={() => start.open()}
              testID="sport-trainings-empty-add"
            />
          </EmptyState>
        ) : (
          <Stack gap={24}>
            {groups.map((group) => (
              <Section key={group.title} title={group.title} testID={`sport-month-${group.title}`}>
                <List>
                  {group.workouts.map((workout) => (
                    <WorkoutRow key={workout.id} workout={workout} names={names} />
                  ))}
                </List>
              </Section>
            ))}
          </Stack>
        )}
      </Stack>
    </Screen>
  );
}
