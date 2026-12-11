import { createChore, useCurrentMember, useMembers, useToday } from '@housekeeping/api';
import {
  choreDraftErrors,
  choreFieldsOf,
  newChoreDraft,
  type ChoreDraft,
  type ChoreDraftErrors,
  type TimeOfDay,
} from '@housekeeping/core';
import { Sheet, Text, toast } from '@housekeeping/ui';
import { useState } from 'react';

import { DraftProblems } from '@/features/ai-agent/draft-problems';
import { discardFirst } from '@/features/shell/confirm-dialog';
import { useOnlineOnly } from '@/features/shell/offline';

import { ChoreFormFields, useChoreDraft, useChoreTime } from './chore-form';
import { errorMessage, FAILED_MESSAGE } from '@/features/shell/error-message';

/** "Neue Aufgabe": only the title is required; everything else has a sensible default. */
export function NewChoreSheet(props: {
  visible: boolean;
  onClose: () => void;
  /** Spec 0127, REQ-005: an agent's draft, "Vorschlag prüfen", with what is still to fix. */
  seed?: { draft: ChoreDraft; time?: TimeOfDay; problems: readonly string[] };
  /** After "Anlegen" created the chore. */
  onSaved?: () => void;
}) {
  const members = useMembers();
  const me = useCurrentMember();
  const today = useToday();
  const online = useOnlineOnly();
  const [draft, update, reset] = useChoreDraft(
    () => props.seed?.draft ?? newChoreDraft(today, me.id),
  );
  const [errors, setErrors] = useState<ChoreDraftErrors>({});
  const time = useChoreTime(props.seed?.time);

  const close = () => {
    reset();
    time.reset();
    setErrors({});
    props.onClose();
  };

  const save = () => {
    const found = choreDraftErrors(draft);
    setErrors(found);
    if (found.title || found.weekdays) return;
    try {
      createChore({
        ...choreFieldsOf(draft, members),
        dueTime: time.value,
        remindAtDueTime: time.remind,
        noticeDaysBefore: time.notice,
      });
    } catch (error) {
      setErrors({ title: errorMessage(error, FAILED_MESSAGE) });
      return;
    }
    toast.show({ message: `„${draft.title.trim()}“ angelegt` });
    props.onSaved?.();
    close();
  };

  return (
    <Sheet
      visible={props.visible}
      // A typed title asks before it goes (I-07, like "Neu").
      // The agent's draft stays on its card: closing loses nothing.
      onClose={() => (props.seed ? close() : discardFirst(draft.title.trim() !== '', close))}
      title={props.seed ? 'Vorschlag prüfen' : 'Aufgabe anlegen'}
      testID="chore-new-sheet"
      size="m"
      footer={
        online.hint ? (
          <Text variant="small" color="warn">
            {online.hint}
          </Text>
        ) : undefined
      }
      actions={{
        primary: {
          label: 'Anlegen',
          icon: 'check',
          onPress: save,
          disabled: online.disabled,
          hint: online.hint,
          testID: 'chore-save',
        },
      }}
    >
      {props.seed ? (
        <DraftProblems lines={props.seed.problems} testID="chore-draft-problems" />
      ) : null}
      <ChoreFormFields
        draft={draft}
        update={update}
        errors={errors}
        onClearError={(field) => setErrors((current) => ({ ...current, [field]: undefined }))}
        onSubmit={save}
        today={today}
        members={members}
        time={time}
        offlineHint={online.hint}
        autoFocus={!props.seed}
        isNew
      />
    </Sheet>
  );
}
