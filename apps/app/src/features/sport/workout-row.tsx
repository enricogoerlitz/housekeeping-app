import { useToday, type WorkoutListItem } from '@housekeeping/api';
import { sportType, workoutPerson, workoutSubtitle, workoutTitle } from '@housekeeping/core';
import { Icon, ListRow, Text } from '@housekeeping/ui';

import { sportIcon } from './sport-labels';
import { useWorkoutSheet } from './workout-sheet';

/**
 * One training (spec 0111, REQ-004): symbol of the sport, name or sport, „Person · Tag · Dauer ·
 * „Notiz““; a quiet „Wird gesendet“ while it waits, „Nicht gespeichert“ when the server refused it
 * (REQ-007).
 */
export function WorkoutRow(props: { workout: WorkoutListItem; names: Record<string, string> }) {
  const { workout } = props;
  const today = useToday();
  const sheet = useWorkoutSheet();
  const sport = sportType(workout.sportKey);
  const subtitle = workoutSubtitle(workout, workoutPerson(workout, props.names), today);
  return (
    <ListRow
      title={workoutTitle(workout)}
      subtitle={subtitle}
      leading={<Icon name={sportIcon(sport.icon)} size={22} />}
      trailing={
        workout.sync === 'saved' ? undefined : (
          <Text
            variant="small"
            color={workout.sync === 'rejected' ? 'warn' : 'muted'}
            testID={`workout-sync-${workout.id}`}
          >
            {workout.sync === 'rejected' ? 'Nicht gespeichert' : 'Wird gesendet'}
          </Text>
        )
      }
      onPress={() => sheet.open({ workoutId: workout.id })}
      testID={`workout-${workout.id}`}
    />
  );
}
