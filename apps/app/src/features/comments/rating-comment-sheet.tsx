import { checkComment, VISIT_COMMENT_MAX } from '@housekeeping/core';
import { Sheet, Stack, Stars, Text, TextField } from '@housekeeping/ui';
import { useState } from 'react';

import { discardFirst } from '@/features/shell/confirm-dialog';
import { errorMessage } from '@/features/shell/error-message';
import { useOnlineOnly } from '@/features/shell/offline';

/** Big enough that each half of a star is a comfortable target (as the card of "Wie war's?"). */
const STAR_SIZE = 36;

/**
 * The small window of "Wie war's?" (spec 0098, REQ-002; spec 0099, REQ-002): the stars and a
 * comment for one visit or trip; "Speichern" rates and comments in one go and stays grey without
 * stars (AC-007). Offline it is grey with the hint.
 */
export function RatingCommentSheet(props: {
  /** The name of what is rated, e.g. "Lasagne" or "Mallorca". */
  title: string;
  /** The line under it, e.g. "Rezept · gestern" or "Reise · bis vorgestern". */
  detail: string;
  stars?: number;
  comment?: string;
  /** Saves; throws with the message to show. */
  onSave: (stars: number, comment: string) => void;
  onClose: () => void;
  testID: string;
}) {
  const online = useOnlineOnly();
  const [stars, setStars] = useState(props.stars ?? 0);
  const [text, setText] = useState(props.comment ?? '');
  const [error, setError] = useState<string>();
  const check = checkComment(text, VISIT_COMMENT_MAX);
  const dirty = stars !== (props.stars ?? 0) || text.trim() !== (props.comment ?? '');
  const blocked = stars === 0 || !check.ok || online.disabled;
  const save = () => {
    if (blocked) return;
    try {
      props.onSave(stars, text);
    } catch (caught) {
      setError(errorMessage(caught));
    }
  };
  return (
    <Sheet
      visible
      size="s"
      title="Wie war’s?"
      onClose={() => discardFirst(dirty, props.onClose)}
      actions={{
        cancel: {
          label: 'Abbrechen',
          onPress: () => discardFirst(dirty, props.onClose),
          testID: `${props.testID}-cancel`,
        },
        primary: {
          label: 'Speichern',
          icon: 'check',
          disabled: blocked,
          hint: online.hint,
          onPress: save,
          testID: `${props.testID}-save`,
        },
      }}
      testID={props.testID}
    >
      <Stack gap={16}>
        <Stack gap={2}>
          <Text variant="bodyStrong" numberOfLines={2} testID={`${props.testID}-title`}>
            {props.title}
          </Text>
          <Text variant="small" color="muted">
            {props.detail}
          </Text>
        </Stack>
        <Stars
          value={stars}
          onChange={(value) => {
            setStars(value);
            setError(undefined);
          }}
          disabled={online.disabled}
          hint={online.hint}
          label={`Deine Bewertung für ${props.title}`}
          size={STAR_SIZE}
          testID={`${props.testID}-stars`}
        />
        <TextField
          label="Kommentar (optional)"
          value={text}
          onChangeText={(value) => {
            setText(value);
            setError(undefined);
          }}
          multiline
          grow
          growLines={8}
          error={error ?? (check.ok ? undefined : check.error)}
          testID={`${props.testID}-comment`}
        />
      </Stack>
    </Sheet>
  );
}
