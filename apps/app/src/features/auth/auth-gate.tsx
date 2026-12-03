import { onWriteRejected, startAuth, useAuth, useSyncState } from '@housekeeping/api';
import { Text, toast, useTheme } from '@housekeeping/ui';
import { useEffect, type ReactNode } from 'react';
import { View } from 'react-native';

import { clearRecentPlaces } from '@/features/ai-agent/device-place';
import { forgetAllUnsavedRecipes } from '@/features/recipes/ai-draft';
import { closeConfirm } from '@/features/shell/confirm-dialog';
import { closeKnownEntries } from '@/features/shell/known-entries';
import { ownAppVersion } from '@/lib/app-version';
import { authConfig } from '@/lib/auth-config';
import { clearPageDraftBackups } from '@/lib/page-draft-backup';
import { useSettings } from '@/lib/settings';

import { clearSearchIndex } from '@/features/ai-agent/search-index';

import { LoginScreen } from './login-screen';
import { NoHouseholdScreen } from './no-household-screen';

/**
 * What this device keeps besides the cache, also in memory only; gone with every sign-out, also a
 * forced one.
 */
function clearDeviceStores(): void {
  clearPageDraftBackups();
  clearRecentPlaces();
  forgetAllUnsavedRecipes();
  closeConfirm();
  closeKnownEntries();
  clearSearchIndex();
}

/**
 * Between the theme and the app: nothing of the app renders without a session and a household
 * (the tabs read the current member and the active household).
 */
export function AuthGate(props: { children: ReactNode }) {
  const auth = useAuth();
  const sync = useSyncState();
  const { update } = useSettings();

  useEffect(() => {
    startAuth(authConfig, {
      appVersion: ownAppVersion,
      clearDevice: () => {
        clearDeviceStores();
        // Names of ingredient groups are recipe text (spec 0077).
        update({ foldedGroups: {} });
      },
    });
  }, [update]);

  // A write the server refused (AC-019): one calm toast, app-wide.
  useEffect(() => onWriteRejected((message) => toast.show({ message })), []);

  if (auth.status === 'loading') return <Splash />;
  if (auth.status === 'signedOut') return <LoginScreen error={auth.error} />;
  if (!sync.ready) {
    // Never pulled yet (idle before the first pull starts): wait. Otherwise there is no
    // household on this device: none yet, offline without a cache, or the load failed.
    const firstPull =
      sync.lastSyncedAt === undefined && (sync.status === 'syncing' || sync.status === 'idle');
    return firstPull ? <Splash /> : <NoHouseholdScreen />;
  }
  return <>{props.children}</>;
}

function Splash() {
  const theme = useTheme();
  return (
    <View
      testID="auth-splash"
      accessibilityLabel="Wird geladen"
      style={{
        flex: 1,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: theme.colors.bg,
      }}
    >
      <Text variant="heading" color="muted">
        Housekeeping
      </Text>
    </View>
  );
}
