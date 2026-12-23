import { useWorkouts, type WorkoutListItem } from '@housekeeping/api';
import { otherSharedTrainings, sharedTwiceText } from '@housekeeping/core';
import { Icon, Row, Text } from '@housekeeping/ui';
import { useRouter } from 'expo-router';
import { Pressable } from 'react-native';

import { workoutHref } from './sport-links';

/**
 * Spec 0230, REQ-002: both started „Gemeinsam“ without knowing of each other, so there are two
 * shared trainings at one Termin. A quiet line says so and opens the other one; the people take over
 * what is missing and delete one. Nothing changes by itself.
 */
export function SharedTwice(props: { workout: WorkoutListItem }) {
  const router = useRouter();
  const others = otherSharedTrainings(props.workout, useWorkouts());
  const [other] = others;
  if (!other) return null;
  const text = sharedTwiceText(others.length);
  return (
    <Pressable
      accessibilityRole="link"
      accessibilityLabel={`${text}, das andere öffnen`}
      onPress={() => router.push(workoutHref(other.id))}
      style={({ pressed }) => ({
        minHeight: 44,
        justifyContent: 'center',
        opacity: pressed ? 0.6 : 1,
      })}
      testID={`shared-twice-${props.workout.id}`}
    >
      <Row gap={8}>
        <Icon name="users" size={18} color="muted" />
        <Text variant="small" color="muted" style={{ flex: 1 }}>
          {text} ·{' '}
          <Text variant="smallStrong" color="accent">
            das andere öffnen
          </Text>
        </Text>
      </Row>
    </Pressable>
  );
}
