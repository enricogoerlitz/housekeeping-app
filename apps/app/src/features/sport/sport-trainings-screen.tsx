import { useWorkouts } from '@housekeeping/api';
import { workoutMonthGroups } from '@housekeeping/core';
import {
  Button,
  EmptyState,
  List,
  Screen,
  ScreenHeader,
  Section,
  Stack,
  useBreakpoint,
} from '@housekeeping/ui';

import { ProfileButton } from '@/features/shell/profile-button';

import {
  MineEmpty,
  PersonFilterControl,
  useFilteredWorkouts,
  usePersonFilter,
} from './person-filter';
import { useMemberNames } from './sport-labels';
import { WorkoutRow } from './workout-row';
import { useTrainingStart } from './training-start';

/**
 * „Trainings“ (spec 0111, REQ-004): every training of the household, newest first, under month
 * headings. Read from the local cache, so it works offline. Spec 0136, REQ-010: „Alle · Nur ich“.
 */
export function SportTrainingsScreen() {
  const { isPhone } = useBreakpoint();
  const all = useWorkouts();
  const person = usePersonFilter();
  const workouts = useFilteredWorkouts(all, person);
  const names = useMemberNames();
  const start = useTrainingStart();
  const groups = workoutMonthGroups(workouts);
  return (
    <Screen
      testID="sport-trainings"
      header={
        <ScreenHeader
          title="Trainings"
          right={
            isPhone ? (
              <ProfileButton href="/sport/einstellungen" />
            ) : (
              <Button
                label="Training starten"
                icon="play"
                onPress={() => start.open()}
                testID="sport-trainings-add"
              />
            )
          }
          testID="sport-trainings-header"
        />
      }
    >
      <Stack gap={24}>
        <PersonFilterControl state={person} />
        {groups.length === 0 && person.filter === 'me' && all.length > 0 ? (
          <MineEmpty
            onShowAll={() => person.setFilter('all')}
            testID="sport-trainings-mine-empty"
          />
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
