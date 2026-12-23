import { shareTrack, trackBrief, type Workout } from '@housekeeping/core';
import { Button, PersonDot, Row, Surface, Text } from '@housekeeping/ui';
import { useRouter } from 'expo-router';
import { Fragment } from 'react';

import { useShareTrack } from './share-track';
import { workoutHref } from './sport-links';
import type { GroupPerson } from './training-group';

/**
 * Who comes along on a shared run, ride or hike (spec 0232, REQ-008), a line each: „Auch für Nadja“
 * while she lacks what I entered, else her own values with the way to her training. The line has
 * the same height either way.
 */
export function TrackPartners(props: { workout: Workout; people: readonly GroupPerson[] }) {
  const router = useRouter();
  const { label, share } = useShareTrack();
  if (props.people.length === 0) return null;
  return (
    <Surface padding={14} testID="track-partners">
      {props.people.map((person) => {
        const brief = trackBrief(person.workout);
        return (
          <Row key={person.memberId} gap={10} align="center" style={{ minHeight: 44 }}>
            {person.color ? <PersonDot color={person.color} /> : <Fragment />}
            <Text style={{ flex: 1 }} testID={`track-partner-${person.memberId}`}>
              {`${person.name} · ${brief ?? 'noch nichts'}`}
            </Text>
            {shareTrack(props.workout, person.workout) ? (
              <Button
                label={label([person.workout])}
                variant="secondary"
                size="sm"
                onPress={() => share(props.workout.id, [person.workout])}
                testID={`track-share-${person.memberId}`}
              />
            ) : (
              <Button
                label="Öffnen"
                accessibilityLabel={`Training von ${person.name} öffnen`}
                variant="ghost"
                size="sm"
                onPress={() => router.push(workoutHref(person.workout.id))}
                testID={`track-partner-open-${person.memberId}`}
              />
            )}
          </Row>
        );
      })}
    </Surface>
  );
}
