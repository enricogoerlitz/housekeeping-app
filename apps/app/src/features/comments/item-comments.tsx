import {
  addItemComment,
  deleteItemComment,
  updateItemComment,
  useCurrentMember,
  useHousehold,
  useItemComments,
  useMembersById,
  usePlanEntries,
  useRatingAverages,
  useToday,
} from '@housekeeping/api';
import {
  canChangeComment,
  canDeleteComment,
  checkComment,
  commentLostMessage,
  formatStars,
  ITEM_COMMENT_MAX,
  itemCommentLines,
  type CommentLine,
  type Id,
  type RatableKind,
  type RatedItem,
} from '@housekeeping/core';
import {
  Button,
  Icon,
  Menu,
  Row,
  Section,
  Stack,
  Text,
  TextField,
  Unfold,
  afterSheetLeaves,
  takeKeptDraft,
  toast,
  useKeptDraft,
  useTheme,
} from '@housekeeping/ui';
import { useEffect, useState, type ComponentRef, type Ref } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { confirmFirst } from '@/features/shell/confirm-dialog';
import { HouseholdRating } from '@/features/shell/household-rating';
import { errorMessage } from '@/features/shell/error-message';
import { useOnlineOnly } from '@/features/shell/offline';

import { CommentField, useOpenComment } from './comment-field';

/** The key of "Kommentar schreiben" under one recipe, restaurant or activity (spec 0178). */
const newCommentKey = (kind: RatableKind, itemId: Id) => `${kind}:${itemId}`;

/**
 * Spec 0220 (Z15-02): deleted elsewhere while a comment was typed under it, the page says it is
 * gone and a hint names the typed text, so it can be typed again (like items, spec 0207, REQ-014,
 * and chores, spec 0213, REQ-002). `id` and `title` of the page's object while it exists; `skip`
 * while the page deletes it itself. Spec 0225, REQ-004: beside the list the page stays while the
 * person changes the household; there the object is only out of sight, the typed text waits.
 */
export function useCommentLostWhenGone(
  kind: RatableKind,
  id: Id | undefined,
  title: string | undefined,
  skip = false,
): void {
  const householdId = useHousehold().id;
  const [last, setLast] = useState<{ id: Id; title: string; householdId: Id }>();
  if (id !== undefined && title !== undefined && (last?.id !== id || last.title !== title))
    setLast({ id, title, householdId });
  const gone = id === undefined && last?.householdId === householdId && !skip;
  useEffect(() => {
    if (!gone || !last) return;
    const message = commentLostMessage(last.title, takeKeptDraft(newCommentKey(kind, last.id)));
    if (message) toast.show({ message });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, when the object goes
  }, [gone]);
}

/** Forgets what was typed under an object this device deletes itself (spec 0220, Z15-02). */
export function forgetNewComment(kind: RatableKind, itemId: Id): void {
  takeKeptDraft(newCommentKey(kind, itemId));
}

/** The comments of one recipe, restaurant or activity, newest first (spec 0098, REQ-004). */
function useItemCommentLines(kind: RatableKind, itemId: Id): CommentLine[] {
  const comments = useItemComments();
  const entries = usePlanEntries();
  const today = useToday();
  const { timeZone } = useHousehold();
  return itemCommentLines({ kind, itemId, comments, entries, today, timeZone });
}

/**
 * "💬 3" beside the stars at the top of a page (spec 0098, REQ-005): muted; a tap brings
 * "Kommentare" into view. Nothing without comments.
 */
function CommentsBadge(props: {
  kind: RatableKind;
  itemId: Id;
  onPress: () => void;
  testID: string;
}) {
  const theme = useTheme();
  const count = useItemCommentLines(props.kind, props.itemId).length;
  if (count === 0) return null;
  const label = count === 1 ? '1 Kommentar' : `${count} Kommentare`;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${label} – zu den Kommentaren`}
      onPress={props.onPress}
      testID={props.testID}
      hitSlop={8}
      style={(state) => ({
        alignSelf: 'flex-start',
        minHeight: 32,
        justifyContent: 'center',
        opacity: state.pressed ? 0.7 : 1,
        borderRadius: theme.shape.radius.control,
      })}
    >
      <Row gap={4}>
        <Icon name="message-circle" size={16} color="muted" />
        <Text variant="small" color="muted" testID={`${props.testID}-count`}>
          {String(count)}
        </Text>
      </Row>
    </Pressable>
  );
}

/**
 * The household's average and "💬 3" in one line at the top of a page (spec 0098, REQ-005);
 * nothing while there is neither.
 */
export function RatingWithComments(props: {
  item: RatedItem;
  kind: RatableKind;
  onComments: () => void;
  /** Vorschau-Feedback 07.12.: a tap on the average brings the visits with their stars into view. */
  onRatings?: () => void;
  /** The average's, as before; the badge is `${testID}-comments`. */
  testID: string;
}) {
  const theme = useTheme();
  const average = useRatingAverages().get(props.item.id);
  const count = useItemCommentLines(props.kind, props.item.id).length;
  if (average === undefined && count === 0) return null;
  return (
    <Row gap={16} wrap>
      {props.onRatings && average !== undefined ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Zu den Bewertungen"
          onPress={props.onRatings}
          testID={`${props.testID}-jump`}
          hitSlop={8}
          style={(state) => ({
            minHeight: 32,
            justifyContent: 'center',
            opacity: state.pressed ? 0.7 : 1,
            borderRadius: theme.shape.radius.control,
          })}
        >
          <HouseholdRating item={props.item} testID={props.testID} />
        </Pressable>
      ) : (
        <HouseholdRating item={props.item} testID={props.testID} />
      )}
      <CommentsBadge
        kind={props.kind}
        itemId={props.item.id}
        onPress={props.onComments}
        testID={`${props.testID}-comments`}
      />
    </Row>
  );
}

/**
 * "Kommentare" at the bottom of a recipe, restaurant or activity (spec 0098, REQ-003, REQ-004):
 * "Kommentar schreiben", then every comment of the household, its own and those of its visits,
 * newest first. Own comments have ⋯ with "Bearbeiten" and "Löschen" (with a question), those of a
 * member who left only "Löschen" (spec 0109). Offline
 * everything reads from the cache; writing is grey with the hint.
 */
export function ItemComments({
  ref,
  ...props
}: {
  ref?: Ref<ComponentRef<typeof View>>;
  kind: RatableKind;
  itemId: Id;
  testID: string;
}) {
  const live = useItemCommentLines(props.kind, props.itemId);
  const theme = useTheme();
  // Spec 0116, REQ-013 (V-37): a deleted comment stays where it stood while its question leaves,
  // then folds away, so the page behind the question keeps still and then glides, never jumps.
  const [kept, setKept] = useState<{ lines: CommentLine[]; going?: string }>();
  const lines = kept?.lines ?? live;
  const deleting = (key: string) => {
    setKept({ lines });
    afterSheetLeaves(() => setKept({ lines, going: key }));
  };
  return (
    <View ref={ref}>
      <Section title="Kommentare" testID={props.testID}>
        <Stack gap={20}>
          <NewComment kind={props.kind} itemId={props.itemId} testID={`${props.testID}-new`} />
          {/* Vorschau-Feedback 07.12.: room and a hairline between the comments. The last one
              folding away makes room for "Noch keine Kommentare." in the same move. */}
          <View>
            <Unfold open={live.length === 0 && (!kept || kept.going !== undefined)}>
              <Text color="muted" testID={`${props.testID}-empty`}>
                Noch keine Kommentare.
              </Text>
            </Unfold>
            {lines.map((line, index) => (
              <Unfold
                key={line.key}
                open={kept?.going !== line.key}
                onClosed={() => setKept(undefined)}
              >
                <View
                  style={{
                    paddingVertical: 14,
                    borderTopWidth: index === 0 ? 0 : StyleSheet.hairlineWidth,
                    borderTopColor: theme.colors.border,
                  }}
                >
                  <CommentRow
                    line={line}
                    onDeleting={() => deleting(line.key)}
                    onKept={() => setKept(undefined)}
                    testID={`${props.testID}-${index}`}
                  />
                </View>
              </Unfold>
            ))}
          </View>
        </Stack>
      </Section>
    </View>
  );
}

function NewComment(props: { kind: RatableKind; itemId: Id; testID: string }) {
  const online = useOnlineOnly();
  // Spec 0178, REQ-003 (S7-05): typed and not sent, it is there again when the page reopens.
  const [text, setText] = useKeptDraft(newCommentKey(props.kind, props.itemId));
  const [error, setError] = useState<string>();
  const check = checkComment(text, ITEM_COMMENT_MAX);
  const empty = check.ok && check.value === undefined;
  const send = () => {
    if (!check.ok || empty || online.disabled) return;
    try {
      addItemComment({ kind: props.kind, id: props.itemId }, text);
      setText('');
    } catch (caught) {
      setError(errorMessage(caught));
    }
  };
  return (
    <Stack gap={8}>
      <TextField
        accessibilityLabel="Kommentar schreiben"
        placeholder="Kommentar schreiben"
        value={text}
        onChangeText={(value) => {
          setText(value);
          setError(undefined);
        }}
        multiline
        grow
        growLines={8}
        editable={!online.disabled}
        hint={online.hint}
        error={error ?? (check.ok ? undefined : check.error)}
        testID={`${props.testID}-input`}
      />
      {empty ? null : (
        <Row justify="flex-end">
          <Button
            label="Senden"
            icon="send"
            size="sm"
            disabled={online.disabled || !check.ok}
            hint={online.hint}
            onPress={send}
            testID={`${props.testID}-send`}
          />
        </Row>
      )}
    </Stack>
  );
}

type RowAction = 'edit' | 'delete';

function CommentRow(props: {
  line: CommentLine;
  /** The comment is about to be deleted: it stays until its question has left. */
  onDeleting: () => void;
  /** Deleting it failed: it stays as it is. */
  onKept: () => void;
  testID: string;
}) {
  const { line } = props;
  const me = useCurrentMember();
  const membersById = useMembersById();
  const online = useOnlineOnly();
  const [editing, setEditing] = useState(false);
  // Spec 0168, AC-005 (TS-05): "Bearbeiten" gives the field the cursor within the tap, at the end
  // of the text, so the keyboard comes at once and the page reveals the field once.
  const { input, openComment } = useOpenComment(() => setEditing(true));
  const own = line.comment !== undefined && canChangeComment(line.comment, me.id);
  // Spec 0109: one of a member who left every member may delete, nobody edit.
  const deletable = line.comment !== undefined && canDeleteComment(line.comment, me.id);
  const actions: { value: RowAction; label: string }[] = [
    ...(own ? [{ value: 'edit' as const, label: 'Bearbeiten' }] : []),
    ...(deletable ? [{ value: 'delete' as const, label: 'Löschen' }] : []),
  ];
  // Spec 0191, AC-025: "Du" as beside the own stars.
  const author =
    line.authorId === me.id ? 'Du' : (membersById[line.authorId]?.name ?? 'Ehemaliges Mitglied');
  const meta = [
    line.when,
    line.stars === undefined ? undefined : `★ ${formatStars(line.stars)}`,
    line.edited ? 'bearbeitet' : undefined,
  ]
    .filter(Boolean)
    .join(' · ');
  const onAction = (action: RowAction) => {
    const comment = line.comment;
    if (!comment) return;
    if (action === 'edit') {
      openComment();
      return;
    }
    confirmFirst({
      title: 'Kommentar löschen?',
      message: comment.text,
      confirmLabel: 'Löschen',
      testID: 'confirm-delete-comment',
      onConfirm: () => {
        props.onDeleting();
        try {
          deleteItemComment(comment.id);
        } catch (caught) {
          props.onKept();
          return errorMessage(caught);
        }
        return undefined;
      },
    });
  };
  return (
    <View testID={props.testID} style={{ gap: 6 }}>
      <Row gap={8} align="center">
        <Text variant="smallStrong" testID={`${props.testID}-author`}>
          {author}
        </Text>
        <Text variant="small" color="muted" style={{ flex: 1 }} testID={`${props.testID}-meta`}>
          {meta}
        </Text>
        {actions.length > 0 && !editing ? (
          <Menu<RowAction>
            trigger="icon"
            icon="ellipsis"
            label="Mehr"
            accessibilityLabel={own ? 'Mehr zu deinem Kommentar' : 'Mehr zum Kommentar'}
            disabled={online.disabled}
            hint={online.hint}
            options={actions}
            onChange={onAction}
            testID={`${props.testID}-more`}
          />
        ) : null}
      </Row>
      {editing && line.comment ? (
        <CommentField
          label="Dein Kommentar"
          initial={line.comment.text}
          max={ITEM_COMMENT_MAX}
          onSave={(text) => {
            updateItemComment(line.comment?.id ?? '', text);
            setEditing(false);
          }}
          onCancel={() => setEditing(false)}
          inputRef={input}
          autoFocus={false}
          testID={`${props.testID}-edit`}
        />
      ) : (
        <Text selectable testID={`${props.testID}-text`}>
          {line.text}
        </Text>
      )}
    </View>
  );
}
