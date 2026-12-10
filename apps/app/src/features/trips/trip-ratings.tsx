import { rateTrip, useCurrentMember, useMembers, useToday } from '@housekeeping/api';
import {
  canRateTrip,
  countedTripRatings,
  formatAverage,
  memberRatingRows,
  TRIP_RATING_LATER,
  tripAverage,
  VISIT_COMMENT_MAX,
  type Trip,
} from '@housekeeping/core';
import { Button, Icon, IconButton, Row, Stack, Stars, Text, toast } from '@housekeeping/ui';
import { useState } from 'react';
import { View } from 'react-native';

import { CommentField, useOpenComment } from '@/features/comments/comment-field';
import { errorMessage } from '@/features/shell/error-message';
import { undoAction, useOnlineOnly } from '@/features/shell/offline';

/**
 * "Bewertung" in the trip window (spec 0099, REQ-001): the average and per person of the trip the
 * stars and the comment; the own stars and "Kommentar" from the trip's last day on, before it the
 * hint "Bewerten nach der Reise". Nothing on a draft (AC-004). Offline everything reads from the
 * cache; rating is grey with the hint.
 */
export function TripRatings(props: { trip: Trip }) {
  const { trip } = props;
  const me = useCurrentMember();
  const members = useMembers();
  const today = useToday();
  const online = useOnlineOnly();
  const [commenting, setCommenting] = useState(false);
  const { input: commentInput, openComment } = useOpenComment(() => setCommenting(true));
  if (trip.draft) return null;
  const people = members.filter((member) =>
    trip.members.some((person) => person.memberId === member.id),
  );
  const onTrip = people.some((member) => member.id === me.id);
  const ratable = canRateTrip(trip, me.id, today);
  const counted = Object.fromEntries(countedTripRatings(trip));
  const rows = memberRatingRows(counted, people, me.id).filter((row) =>
    row.editable ? ratable : row.stars !== undefined,
  );
  const average = tripAverage(trip);
  const own = counted[me.id];
  if (!onTrip && rows.length === 0) return null;
  const rate = (stars: number | null) => {
    try {
      const undo = rateTrip(trip.id, stars);
      // Spec 0119, REQ-004: × takes stars and comment; "Rückgängig" brings both back.
      if (stars === null) {
        toast.show({
          message: 'Bewertung gelöscht',
          actionLabel: 'Rückgängig',
          onAction: undoAction(undo),
        });
      }
    } catch (caught) {
      toast.show({ message: errorMessage(caught) });
    }
  };
  return (
    <View testID="trip-rating" style={{ gap: 8 }}>
      <Row gap={8}>
        <Text variant="bodyStrong">Bewertung</Text>
        {average === undefined ? null : (
          <Row gap={4}>
            <Icon name="star" size={16} color="star" filled />
            <Text variant="bodyStrong" testID="trip-rating-average">
              {formatAverage(average)}
            </Text>
          </Row>
        )}
      </Row>
      {onTrip && !ratable ? (
        <Text variant="small" color="muted" testID="trip-rating-later">
          {TRIP_RATING_LATER}
        </Text>
      ) : null}
      {rows.map((row) => {
        const comment = row.stars === undefined ? undefined : trip.comments?.[row.memberId];
        return (
          <Stack key={row.memberId} gap={2}>
            <Row gap={8} wrap style={{ minHeight: 32 }}>
              <Text variant="small" color="muted">
                {row.label}
              </Text>
              <Stars
                value={row.stars ?? 0}
                onChange={row.editable ? rate : undefined}
                label={row.editable ? 'Deine Bewertung der Reise' : undefined}
                disabled={row.editable && online.disabled}
                hint={row.editable ? online.hint : undefined}
                size={row.editable ? 24 : 16}
                testID={row.editable ? 'trip-rating-stars' : `trip-rating-member-${row.memberId}`}
              />
              {row.editable && own !== undefined ? (
                <IconButton
                  icon="x"
                  label="Bewertung der Reise löschen"
                  size={32}
                  touchFrame
                  disabled={online.disabled}
                  hint={online.hint}
                  onPress={() => rate(null)}
                  testID="trip-rating-clear"
                />
              ) : null}
              {row.editable && own !== undefined && !commenting ? (
                <Button
                  label="Kommentar"
                  icon="message-circle"
                  variant="link"
                  size="sm"
                  disabled={online.disabled}
                  hint={online.hint}
                  onPress={openComment}
                  testID="trip-rating-comment"
                />
              ) : null}
            </Row>
            {row.editable && commenting && own !== undefined ? (
              <CommentField
                label="Dein Kommentar zur Reise"
                initial={comment}
                max={VISIT_COMMENT_MAX}
                allowEmpty
                onSave={(text) => {
                  rateTrip(trip.id, own, text);
                  setCommenting(false);
                }}
                onCancel={() => setCommenting(false)}
                inputRef={commentInput}
                testID="trip-rating-comment-field"
              />
            ) : comment ? (
              <Text variant="small" testID={`trip-rating-comment-${row.memberId}`}>
                {comment}
              </Text>
            ) : null}
          </Stack>
        );
      })}
    </View>
  );
}
