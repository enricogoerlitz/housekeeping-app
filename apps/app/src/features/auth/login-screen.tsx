import {
  signInWithGoogle,
  signInWithTestAccount,
  TEST_ACCOUNTS,
  type TestAccountKey,
} from '@housekeeping/api';
import {
  announce,
  Button,
  Notice,
  OfflineBanner,
  Screen,
  Stack,
  Surface,
  Text,
  useBreakpoint,
} from '@housekeeping/ui';
import { useEffect, useState, type ReactNode } from 'react';
import { Platform, View } from 'react-native';

import { useDeviceOnline } from '@/features/shell/offline';
import { IS_SPORT } from '@/lib/app-variant';
import { authConfig } from '@/lib/auth-config';

import { rememberReturnPath } from './return-path';

const GOOGLE_SIGN_IN_AVAILABLE = Platform.OS === 'web';
const NATIVE_HINT =
  'In der iPhone- und Android-App kommt die Google-Anmeldung später. Öffne die App bis dahin im Browser.';

// Spec 0110, REQ-011: Sport is its own address, so one signs in there once more (decision 3).
const INTRO = IS_SPORT
  ? {
      title: 'Sport',
      text: 'Trainings eures Haushalts – dieselben Daten wie in Housekeeping.',
      note: 'Sport hat eine eigene Adresse: Du meldest dich hier einmal extra an, auch wenn du in Housekeeping schon angemeldet bist.',
    }
  : {
      title: 'Housekeeping',
      text: 'Rezepte, Wochenplan und Einkaufsliste – für euren Haushalt.',
      note: undefined,
    };

const OFFLINE_SIGN_IN = 'Keine Verbindung – zum Anmelden brauchst du Netz';

const DEV_LABELS: Record<TestAccountKey, string> = {
  enrico: 'Als Test-Enrico anmelden',
  nadja: 'Als Test-Nadja anmelden',
};

/** The only screen without a session: Google sign-in (and test accounts in local builds). */
export function LoginScreen(props: { error?: string; notice?: string }) {
  const { isPhone } = useBreakpoint();
  const [busy, setBusy] = useState(false);
  // Spec 0192, REQ-011 (O11-08): signing in needs the network; say so instead of failing.
  const offline = !useDeviceOnline();

  useEffect(() => {
    if (props.notice) announce(props.notice);
  }, [props.notice]);

  const run = (action: () => Promise<void>) => {
    setBusy(true);
    // Google leaves the page; a test account switches the gate. Either way the button may unlock.
    action().finally(() => setBusy(false));
  };

  const content = (
    <Stack gap={24}>
      <Stack gap={8}>
        <Text variant="display" heading>
          {INTRO.title}
        </Text>
        <Text color="muted">{INTRO.text}</Text>
      </Stack>
      {offline ? <OfflineBanner text={OFFLINE_SIGN_IN} testID="login-offline" /> : null}
      {/* Spec 0219, REQ-004 (O15-01): also offline, e.g. "Abgemeldet. Die Daten … ließen sich
          nicht ganz löschen": it says what happened, not that signing in needs the network. */}
      {props.error ? <Notice text={props.error} testID="login-error" /> : null}
      {/* Spec 0222, AC-020: "Dein Konto ist gelöscht." */}
      {props.notice ? <Notice text={props.notice} icon="check" testID="login-notice" /> : null}
      <Stack gap={10}>
        <Button
          label="Mit Google anmelden"
          full
          // Spec 0003 covers the web app only; native Google sign-in comes with the native app.
          disabled={busy || offline || !GOOGLE_SIGN_IN_AVAILABLE}
          hint={GOOGLE_SIGN_IN_AVAILABLE ? (offline ? OFFLINE_SIGN_IN : undefined) : NATIVE_HINT}
          onPress={() => {
            rememberReturnPath();
            run(signInWithGoogle);
          }}
          testID="login-google"
        />
        {GOOGLE_SIGN_IN_AVAILABLE ? null : <Notice text={NATIVE_HINT} testID="login-native-hint" />}
        <Text variant="small" color="muted">
          Anmelden kann sich, wer von jemandem aus dem Haushalt eingeladen wurde.
        </Text>
        {INTRO.note ? (
          <Text variant="small" color="muted" testID="login-sport-note">
            {INTRO.note}
          </Text>
        ) : null}
      </Stack>
      {authConfig.devLogin ? (
        <DevLogin>
          {TEST_ACCOUNTS.map((account) => (
            <Button
              key={account.key}
              label={DEV_LABELS[account.key]}
              variant="secondary"
              full
              disabled={busy || offline}
              hint={offline ? OFFLINE_SIGN_IN : undefined}
              onPress={() => run(() => signInWithTestAccount(account.key))}
              testID={`login-dev-${account.key}`}
            />
          ))}
        </DevLogin>
      ) : null}
    </Stack>
  );

  return (
    <Screen
      testID="login-screen"
      maxWidth={isPhone ? undefined : 480}
      clearFab={false}
      scroll={false}
      style={{ flex: 1, justifyContent: 'center' }}
    >
      {isPhone ? content : <Surface padding={36}>{content}</Surface>}
    </Screen>
  );
}

function DevLogin(props: { children: ReactNode }) {
  return (
    <View style={{ gap: 10 }}>
      <Text variant="sectionLabel" color="muted">
        Nur lokal: Testkonten
      </Text>
      {props.children}
    </View>
  );
}
