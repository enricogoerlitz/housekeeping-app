import { useChoreEvents } from '@housekeeping/api';
import {
  choreTurnLabel,
  choreTurnPlace,
  type Chore,
  type ChoreAway,
  type ISODate,
  type Member,
} from '@housekeeping/core';
import { AvatarStack, Row, Text } from '@housekeeping/ui';
import { View } from 'react-native';

/**
 * Who is up, as avatars; with several Durchgänge „1 von 2×“ beside them, read as one image
 * "dran: Enrico (1 von 2)" (spec 0206, REQ-004).
 */
export function TurnAvatars(props: {
  chore: Chore;
  today: ISODate;
  away: ChoreAway;
  members: Member[];
  testID?: string;
}) {
  const { chore, today, away } = props;
  const events = useChoreEvents();
  const place = choreTurnPlace(chore, today, away, events);
  const stack = (
    <AvatarStack
      members={props.members}
      accessibilityLabel={choreTurnLabel(chore, today, away, events)}
    />
  );
  if (!place) return stack;
  return (
    <Row gap={6}>
      {/* The avatars' label says it already. */}
      <View aria-hidden>
        {/* Spec 0213, REQ-005 (L14-13): „1 von 2×“ reads as a Durchgang, not as „1 of 2 chores“. */}
        <Text variant="caption" color="muted" testID={props.testID}>
          {`${place}×`}
        </Text>
      </View>
      {stack}
    </Row>
  );
}
