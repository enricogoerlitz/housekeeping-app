import { onWriteRejected, startAuth, useAuth, useSyncState } from '@housekeeping/api';
import { forgetKeptDrafts, Text, toast, useTheme } from '@housekeeping/ui';
import { useEffect, type ReactNode } from 'react';
import { View } from 'react-native';

import { clearRecentPlaces } from '@/features/ai-agent/device-place';
import { DuplicatePlanHint } from '@/features/calendar/duplicate-plan-hint';
import { forgetAllUnsavedRecipes } from '@/features/recipes/ai-draft';
import { closeConfirm } from '@/features/shell/confirm-dialog';
import { closeKnownEntries } from '@/features/shell/known-entries';
import { ownAppVersion } from '@/lib/app-version';
import { authConfig } from '@/lib/auth-config';
import { bootSplashShown, removeBootSplash } from '@/lib/boot-splash';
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
  // Spec 0187, REQ-001: what was typed and not sent ("Was fehlt?", comments).
  forgetKeptDrafts();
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

  // Spec 0118, REQ-009 (R-16): the static splash of index.html stays until the login, the overview
  // or the hint without a household can show, and fades out over it.
  const starting =
    auth.status === 'loading' || (auth.status !== 'signedOut' && !sync.ready && sync.loading);
  useEffect(() => {
    if (!starting) removeBootSplash();
  }, [starting]);

  if (auth.status === 'loading') return <Splash />;
  if (auth.status === 'signedOut') return <LoginScreen error={auth.error} />;
  if (!sync.ready) {
    // The first pull of this start still runs: the memberships may be there, the households not
    // yet (spec 0092, REQ-001). Once it ended there is no household on this device: none yet,
    // offline without a cache, or the load failed.
    return sync.loading ? <Splash /> : <NoHouseholdScreen />;
  }
  return (
    <>
      <DuplicatePlanHint />
      {props.children}
    </>
  );
}

/** The app's own "Wird geladen" (e.g. after a sign-out); under the static splash only its colour. */
function Splash() {
  const theme = useTheme();
  const bare = bootSplashShown();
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
      {bare ? null : (
        <Text variant="heading" color="muted">
          Housekeeping
        </Text>
      )}
    </View>
  );
}
