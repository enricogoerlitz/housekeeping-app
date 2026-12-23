import { syncNow, useMyInvitations, useSyncState } from '@housekeeping/api';
import {
  Button,
  Notice,
  OfflineBanner,
  Screen,
  ScreenHeader,
  Section,
  Stack,
  Text,
} from '@housekeeping/ui';
import { useState } from 'react';
import { View } from 'react-native';

import {
  CreateHouseholdForm,
  MyInvitations,
  useSignedInEmail,
} from '@/features/household/household-forms';
import { DeleteAccountButton } from '@/features/settings/delete-account';
import { useSignOut } from '@/features/settings/sign-out';
import { errorMessage } from '@/features/shell/error-message';
import { useDeviceOnline } from '@/features/shell/offline';

/**
 * Spec 0192, REQ-006 (O11-02): this device never finished a pull, so nothing is known about the
 * memberships yet: no "Du gehörst noch zu keinem Haushalt", but a way to load again at once.
 */
function NotLoaded(props: { offline: boolean; syncing: boolean }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | undefined>();
  const retry = async () => {
    setBusy(true);
    setError(undefined);
    try {
      await syncNow();
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Stack gap={12}>
      {props.offline ? (
        <OfflineBanner text="Keine Verbindung – deine Haushalte laden, sobald du Netz hast" />
      ) : props.syncing || busy ? (
        <Text color="muted" testID="no-household-loading">
          Deine Haushalte werden geladen …
        </Text>
      ) : (
        <Notice text="Laden hat nicht geklappt." testID="no-household-load-failed" />
      )}
      <Button
        label="Erneut versuchen"
        icon="refresh-cw"
        variant="secondary"
        disabled={busy || props.syncing || props.offline}
        hint={props.offline ? 'Ohne Netz kann nichts geladen werden' : undefined}
        onPress={() => void retry()}
        testID="no-household-retry"
      />
      {error ? (
        <Text variant="small" color="warn" testID="no-household-retry-error">
          {error}
        </Text>
      ) : null}
    </Stack>
  );
}

/** Signed in, but in no household yet: accept an invitation or create one. */
export function NoHouseholdScreen() {
  const sync = useSyncState();
  const signOut = useSignOut();
  const invitations = useMyInvitations();
  const email = useSignedInEmail();
  const deviceOnline = useDeviceOnline();
  if (sync.lastSyncedAt === undefined) {
    return (
      <Screen testID="no-household" maxWidth={560} clearFab={false}>
        <ScreenHeader title="Willkommen" subtitle={email || undefined} />
        <Stack gap={20}>
          <NotLoaded offline={!deviceOnline} syncing={sync.status === 'syncing'} />
          <Button
            label="Abmelden"
            icon="log-out"
            variant="ghost"
            size="sm"
            onPress={signOut.request}
            testID="no-household-sign-out"
          />
        </Stack>
        {signOut.dialog}
      </Screen>
    );
  }
  return (
    <Screen testID="no-household" maxWidth={560} clearFab={false}>
      <ScreenHeader title="Willkommen" subtitle={email || undefined} />
      <Stack gap={20}>
        {sync.status === 'offline' ? (
          <OfflineBanner text="Offline – deine Haushalte laden, sobald du Netz hast" />
        ) : null}
        {sync.status === 'error' ? (
          <Notice text="Laden hat nicht geklappt – bitte später noch einmal versuchen." />
        ) : null}
        <Text color="muted">
          {invitations.length > 0
            ? 'Du bist eingeladen. Nimm die Einladung an oder leg einen eigenen Haushalt an.'
            : 'Du gehörst noch zu keinem Haushalt. Leg einen an oder lass dich einladen.'}
        </Text>
        <MyInvitations />
        <Section title="Haushalt anlegen">
          <CreateHouseholdForm />
        </Section>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 12 }}>
          <Button
            label="Abmelden"
            icon="log-out"
            variant="ghost"
            size="sm"
            onPress={signOut.request}
            testID="no-household-sign-out"
          />
          {/* Spec 0222: whoever left every household still has an account. */}
          <DeleteAccountButton />
        </View>
      </Stack>
      {signOut.dialog}
    </Screen>
  );
}
