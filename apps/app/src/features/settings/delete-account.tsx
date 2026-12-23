import {
  currentAccountDeletionPlan,
  deleteAccount,
  unsentStoreChangeCount,
  useAuth,
} from '@housekeeping/api';
import {
  ACCOUNT_DELETION_WORD,
  accountDeletionConfirmed,
  accountDeletionPrompt,
  sameAccountDeletionPlan,
} from '@housekeeping/core';
import { Button, createRequestSlot, Sheet, Stack, Text, TextField, toast } from '@housekeeping/ui';
import { useState, useSyncExternalStore } from 'react';

import { errorMessage } from '@/features/shell/error-message';
import { useOnlineOnly } from '@/features/shell/offline';

// Spec 0222 "Konto löschen": the button in the settings and on "Willkommen", and its window.

/** The user whose deletion is being asked. */
const slot = createRequestSlot<string>();

/** Sign-out: the window belongs to the account that is gone. */
export function closeDeleteAccount(): void {
  slot.close();
}

/** AC-001, AC-002: greyed out with the usual hint while offline. */
export function DeleteAccountButton() {
  const userId = useAuth().user?.id;
  const online = useOnlineOnly();
  if (!userId) return null;
  return (
    <Button
      label="Konto löschen"
      icon="trash"
      variant="ghost"
      size="sm"
      disabled={online.disabled}
      hint={online.hint}
      onPress={() => {
        // Like every question: a toast must not lie over it.
        toast.hide();
        slot.open(userId);
      }}
      testID="delete-account"
    />
  );
}

/**
 * Mounted beside the app, not in the settings: with the last household they go away while the
 * deletion still runs, and its progress and errors must stay visible (Entscheidung 7).
 */
export function DeleteAccountHost() {
  const userId = useSyncExternalStore(slot.subscribe, slot.current, slot.current);
  return userId ? <DeleteAccountSheet key={userId} userId={userId} /> : null;
}

function DeleteAccountSheet(props: { userId: string }) {
  const online = useOnlineOnly();
  // What the window names stays as it was read: it must not change under the finger. Before the
  // deletion the newest state is compared with it (AC-006).
  const read = () => ({
    plan: currentAccountDeletionPlan(props.userId),
    unsent: unsentStoreChangeCount(),
  });
  const [{ plan, unsent }, setNamed] = useState(read);
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const ready = accountDeletionConfirmed(typed);

  const close = () => {
    if (!busy) slot.close(props.userId);
  };
  const confirm = async () => {
    if (!ready || busy || online.disabled) return;
    setBusy(true);
    setError(undefined);
    try {
      // Done: the login page takes over and closes this window (closeDeleteAccount).
      await deleteAccount(plan);
    } catch (caught) {
      const named = read();
      setNamed(named);
      // Something else would go now than what the word was typed for (AC-006).
      if (!sameAccountDeletionPlan(named.plan, plan)) setTyped('');
      setError(errorMessage(caught));
      setBusy(false);
    }
  };

  return (
    <Sheet
      visible
      size="m"
      title="Konto löschen?"
      onClose={close}
      testID="delete-account-sheet"
      actions={{
        cancel: {
          label: 'Abbrechen',
          disabled: busy,
          onPress: close,
          testID: 'delete-account-cancel',
        },
        primary: {
          label: busy ? 'Wird gelöscht …' : 'Konto löschen',
          destructive: true,
          disabled: !ready || busy || online.disabled,
          hint: online.hint,
          onPress: () => void confirm(),
          testID: 'delete-account-confirm',
        },
      }}
    >
      <Stack gap={14}>
        {accountDeletionPrompt(plan, unsent).map((paragraph) => (
          <Text key={paragraph} testID="delete-account-text">
            {paragraph}
          </Text>
        ))}
        <TextField
          label={`Zum Bestätigen „${ACCOUNT_DELETION_WORD}“ eingeben`}
          placeholder={ACCOUNT_DELETION_WORD}
          value={typed}
          onChangeText={setTyped}
          onSubmitEditing={() => void confirm()}
          returnKeyType="done"
          autoCorrect={false}
          editable={!busy && !online.disabled}
          error={error}
          hint={online.hint}
          testID="delete-account-word"
        />
      </Stack>
    </Sheet>
  );
}
