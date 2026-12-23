import { rateVisit, setVisitComment, useCurrentMember, useMembers } from '@housekeeping/api';
import {
  canRateVisit,
  countedVisitRatings,
  formatLongDate,
  memberRatingRows,
  VISIT_COMMENT_MAX,
  type ISODate,
  type MealPlanEntry,
} from '@housekeeping/core';
import { Button, Row, Stack, Stars, Text, toast } from '@housekeeping/ui';
import { useState } from 'react';
import type { StyleProp, ViewStyle } from 'react-native';

import { CommentField, useOpenComment } from '@/features/comments/comment-field';
import { errorMessage } from '@/features/shell/error-message';

import { useOnlineOnly } from './offline';

// A module of its own (spec 0125, Umsetzung): "Besuche" in `visits.tsx` and the windows of the
// calendar (`EntrySheet`, `SeriesOccurrenceSheet`) both show these stars, and `visits.tsx` opens
// those windows; with the stars inside `visits.tsx` the modules required each other.

/**
 * Everyone's stars of one time: "Du" to set, the others' only when they rated. The same stars in
 * "Besuche" and in the windows of the calendar (spec 0079, REQ-007); `onRated` hears each own
 * rating. After the own stars "Kommentar" opens a field right below; the
 * comments of everyone stand under the stars (spec 0098, REQ-001).
 */
export function VisitStars(props: {
  entry: MealPlanEntry;
  today: ISODate;
  testID: string;
  style?: StyleProp<ViewStyle>;
  /**
   * Spec 0215, REQ-019 (L14-11): on the page of the recipe, restaurant or activity the comments of
   * the time stand once, under "Kommentare" ("Gekocht am …"); here only the stars and the button.
   */
  hideComments?: boolean;
  onRated?: (stars: number) => void;
  /**
   * The comment typed and not yet saved, undefined once saved or put away: the window saves it
   * when it closes (spec 0119, REQ-003).
   */
  onCommentDraft?: (text: string | undefined) => void;
  /**
   * Spec 0178, REQ-001 (F7-02): typed text of the window the stars must not lose (the Notiz of a
   * Termin of a series): saved first, the stars follow; refused, no stars and the window stays.
   */
  saveFirst?: () => Promise<void> | undefined;
}) {
  const { entry, testID } = props;
  const me = useCurrentMember();
  const members = useMembers();
  const online = useOnlineOnly();
  const [commenting, setCommenting] = useState(false);
  const { input: commentInput, openComment } = useOpenComment(() => setCommenting(true));
  const counted = Object.fromEntries(countedVisitRatings(entry, props.today));
  const rows = memberRatingRows(counted, members, me.id).filter((row) =>
    row.editable ? canRateVisit(entry, me.id, props.today) : row.stars !== undefined,
  );
  if (rows.length === 0) return null;
  const day = formatLongDate(entry.date ?? props.today);
  // Spec 0146, REQ-001: the stars change, a set rating is never taken back here (no ×).
  const rate = (stars: number) => {
    const saving = props.saveFirst?.();
    if (!saving) {
      rateVisit(entry, stars);
      props.onRated?.(stars);
      return;
    }
    saving.then(
      () => {
        try {
          rateVisit(entry, stars);
        } catch (caught) {
          toast.show({ message: errorMessage(caught) });
          return;
        }
        props.onRated?.(stars);
      },
      () => undefined,
    );
  };
  const putAway = () => {
    setCommenting(false);
    props.onCommentDraft?.(undefined);
  };
  const ownStars = rows.some((row) => row.editable && row.stars !== undefined);
  const comments = rows.flatMap((row) => {
    const text =
      row.stars === undefined || props.hideComments ? undefined : entry.comments?.[row.memberId];
    return text === undefined ? [] : [{ row, text }];
  });
  return (
    <Stack gap={4} style={props.style}>
      <Row gap={20} wrap style={{ rowGap: 0 }}>
        {rows.map((row) => (
          <Row key={row.memberId} gap={8} style={{ minHeight: 32 }}>
            <Text variant="small" color="muted">
              {row.label}
            </Text>
            <Stars
              value={row.stars ?? 0}
              onChange={row.editable ? rate : undefined}
              label={row.editable ? `Deine Bewertung am ${day}` : undefined}
              disabled={row.editable && online.disabled}
              hint={row.editable ? online.hint : undefined}
              size={row.editable ? 24 : 16}
              testID={row.editable ? `${testID}-stars` : `${testID}-member-${row.memberId}`}
            />
            {row.editable && row.stars !== undefined && !commenting ? (
              <Button
                // Spec 0208, REQ-005 (L13-05): apart from "Kommentar schreiben" of the recipe.
                label="Kommentar zum Tag"
                icon="message-circle"
                variant="link"
                size="sm"
                disabled={online.disabled}
                hint={online.hint}
                onPress={openComment}
                testID={`${testID}-comment`}
              />
            ) : null}
          </Row>
        ))}
      </Row>
      {comments.map(({ row, text }) =>
        row.editable && commenting ? null : (
          <Text key={row.memberId} variant="small" testID={`${testID}-comment-${row.memberId}`}>
            <Text variant="small" color="muted">
              {`${row.label} · `}
            </Text>
            {text}
          </Text>
        ),
      )}
      {commenting && ownStars ? (
        <CommentField
          label={`Dein Kommentar zum ${day}`}
          initial={entry.comments?.[me.id]}
          max={VISIT_COMMENT_MAX}
          allowEmpty
          onSave={(text) => {
            setVisitComment(entry, text);
            putAway();
          }}
          onCancel={putAway}
          onChangeText={props.onCommentDraft}
          inputRef={commentInput}
          testID={`${testID}-comment-field`}
        />
      ) : null}
    </Stack>
  );
}
