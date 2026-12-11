import { useWorkoutsAtActivity } from '@housekeeping/api';
import { isSportActivity, type Activity } from '@housekeeping/core';
import { Button, List, Row, Section, Stack, Text } from '@housekeeping/ui';

import { openOtherApp } from '@/lib/open-link';

import { useMemberNames } from './sport-labels';
import { sportUrl } from './sport-links';
import { workoutHref } from './training-start';
import { WorkoutRow } from './workout-row';

/** AC-030: the newest ten, then „Alle n“ on Sport's page of the activity. */
const SHOWN = 10;

/**
 * „Trainings hier“ on Zuhause's page of an activity with a Sportart (spec 0136, REQ-009): the
 * trainings at its entries and Termine, newest first; every tap opens Sport (Entscheidung 3).
 * Without a Sportart nothing (AC-031).
 */
export function HomeActivityTrainings(props: { activity: Activity }) {
  const { activity } = props;
  const workouts = useWorkoutsAtActivity(activity.id);
  const names = useMemberNames();
  if (!isSportActivity(activity)) return null;
  const shown = workouts.slice(0, SHOWN);
  return (
    <Section title="Trainings hier" testID="activity-trainings">
      {workouts.length === 0 ? (
        <Text color="muted" testID="activity-trainings-empty">
          Noch keine Trainings hier
        </Text>
      ) : (
        <Stack gap={8}>
          <List>
            {shown.map((workout) => (
              <WorkoutRow
                key={workout.id}
                workout={workout}
                names={names}
                onPress={() => openOtherApp(sportUrl(String(workoutHref(workout.id))))}
              />
            ))}
          </List>
          {workouts.length > SHOWN ? (
            <Row>
              <Button
                label={`Alle ${workouts.length}`}
                variant="link"
                size="sm"
                onPress={() => openOtherApp(sportUrl(`/sport/kalender/aktivitaet/${activity.id}`))}
                testID="activity-trainings-all"
              />
            </Row>
          ) : null}
        </Stack>
      )}
    </Section>
  );
}
