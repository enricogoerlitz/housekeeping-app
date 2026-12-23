import { onWriteRejected, signOut, startAuth, useAuth, useSyncState } from '@housekeeping/api';
import { Button, forgetKeptDrafts, Stack, Text, toast, useTheme } from '@housekeeping/ui';
import { useEffect, type ReactNode } from 'react';
import { View } from 'react-native';

import { clearRecentPlaces } from '@/features/ai-agent/device-place';
import { DuplicatePlanHint } from '@/features/calendar/duplicate-plan-hint';
import { forgetAllUnsavedRecipes } from '@/features/recipes/ai-draft';
import { closeDeleteAccount, DeleteAccountHost } from '@/features/settings/delete-account';
import { closeConfirm, confirmFirst } from '@/features/shell/confirm-dialog';
import { closeKnownEntries } from '@/features/shell/known-entries';
import { clearOpenField } from '@/features/sport/open-field';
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
  clearOpenField();
  forgetAllUnsavedRecipes();
  closeConfirm();
  closeDeleteAccount();
  closeKnownEntries();
  clearSearchIndex();
  // Spec 0187, REQ-001: what was typed and not sent ("Was fehlt?", comments).
  forgetKeptDrafts();
  // Spec 0221, REQ-003: a hint names dishes and people; last, so nothing keeps the rest.
  toast.hide();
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
        // Names of ingredient groups are recipe text (spec 0077). A running Zirkel knows its training
        // and would enter itself there as the next person (spec 0234).
        update({ foldedGroups: {}, timerRun: undefined, circuitUses: {} });
      },
    });
  }, [update]);

  // A write the server refused (AC-019): one calm toast, app-wide.
  useEffect(() => onWriteRejected((message) => toast.show({ message })), []);

  // Spec 0118, REQ-009 (R-16): the static splash of index.html stays until the login, the overview
  // or the hint without a household can show, and fades out over it.
  // Spec 0203, REQ-003: a stalled load shows its hint and "Neu laden" instead.
  const starting =
    !auth.stalled &&
    (auth.status === 'loading' || (auth.status !== 'signedOut' && !sync.ready && sync.loading));
  useEffect(() => {
    if (!starting) removeBootSplash();
  }, [starting]);

  if (auth.status === 'loading') return <Splash stalled={auth.stalled} />;
  if (auth.status === 'signedOut') return <LoginScreen error={auth.error} notice={auth.notice} />;
  let content = (
    <>
      <DuplicatePlanHint />
      {props.children}
    </>
  );
  if (!sync.ready) {
    // The first pull of this start still runs: the memberships may be there, the households not
    // yet (spec 0092, REQ-001). Once it ended there is no household on this device: none yet,
    // offline without a cache, or the load failed.
    content = sync.loading ? <Splash /> : <NoHouseholdScreen />;
  }
  return (
    <>
      {content}
      {/* Spec 0222: stays while the last household goes away under it. */}
      <DeleteAccountHost />
    </>
  );
}

/**
 * Spec 0203, REQ-003 (L12-04): the cache of this device loads slowly or not at all. The session
 * stays; a reload tries again.
 */
const STALLED_TEXT = {
  slow: 'Lädt noch … Die Daten auf diesem Gerät brauchen gerade länger als sonst.',
  // Spec 0212, REQ-008 (T14-08): a reload met the same hang; closing the browser or the app helped.
  // Spec 0219, REQ-003 (A15-05): "den Browser", not "Safari": Nadja's phone runs Chrome.
  stuck:
    'Lädt immer noch … Hilft „Neu laden“ nicht, schließe den Browser bzw. die App ganz und öffne sie neu.',
  failed: 'Die Daten auf diesem Gerät ließen sich nicht laden. Du bleibst angemeldet.',
} as const;

/**
 * Spec 0209, REQ-006 (C13-02): the sign-out of the app, with the warning of "Abmelden" – what is
 * on this device and not sent yet cannot be counted, so it is named without a number.
 */
function askSignOut(): void {
  confirmFirst({
    title: 'Abmelden?',
    message:
      'Die Daten auf diesem Gerät werden gelöscht. Was hier noch nicht gesendet wurde, geht dabei verloren.',
    confirmLabel: 'Abmelden',
    destructive: true,
    needsNetwork: false,
    onConfirm: () => {
      void signOut();
    },
    testID: 'auth-splash-sign-out-dialog',
  });
}

/** The app's own "Wird geladen" (e.g. after a sign-out); under the static splash only its colour. */
function Splash(props: { stalled?: 'slow' | 'stuck' | 'failed' }) {
  const theme = useTheme();
  const bare = bootSplashShown() && !props.stalled;
  return (
    <View
      testID="auth-splash"
      accessibilityLabel={props.stalled ? undefined : 'Wird geladen'}
      style={{
        flex: 1,
        alignItems: 'center',
        justifyContent: 'center',
        padding: 24,
        backgroundColor: theme.colors.bg,
      }}
    >
      {bare ? null : (
        <Stack gap={16} style={{ alignItems: 'center', maxWidth: 360 }}>
          <Text variant="heading" color="muted" heading>
            Housekeeping
          </Text>
          {props.stalled ? (
            <>
              {/* Spec 0219, REQ-003 (Y15-04): a screen reader hears that loading takes longer and
                  that there is a way out now. */}
              <View role="status" aria-live="polite">
                <Text color="muted" align="center" testID="auth-splash-stalled">
                  {STALLED_TEXT[props.stalled]}
                </Text>
              </View>
              <View style={{ alignSelf: 'center' }}>
                <Button
                  label="Neu laden"
                  variant="secondary"
                  onPress={() => globalThis.location?.reload()}
                  testID="auth-splash-reload"
                />
              </View>
              {props.stalled !== 'slow' ? (
                // Spec 0209, REQ-006 (C13-02): when the data cannot be loaded at all, "Neu laden"
                // fails again and "Abmelden" in the app is out of reach: the way out is here.
                // Spec 0212, REQ-008 (T14-08): also when the load hangs for good.
                <View style={{ alignSelf: 'center' }}>
                  <Button
                    label="Abmelden und Gerätedaten löschen"
                    variant="ghost"
                    onPress={askSignOut}
                    testID="auth-splash-sign-out"
                  />
                </View>
              ) : null}
            </>
          ) : null}
        </Stack>
      )}
    </View>
  );
}
