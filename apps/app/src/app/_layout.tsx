import { variantRedirect } from '@housekeeping/core';
import {
  SPORT_THEME_ID,
  ThemeProvider,
  ToastHost,
  getTheme,
  installMarginWheel,
  installSpaceKey,
  useTheme,
  useThemeFonts,
} from '@housekeeping/ui';
import { Stack, usePathname, useRouter } from 'expo-router';
import * as SystemUI from 'expo-system-ui';
import { useEffect, useState, type ReactNode } from 'react';
import { Platform, View, type ViewStyle } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { AssistantSheet } from '@/features/assistant/assistant-sheet';
import { AuthGate } from '@/features/auth/auth-gate';
import { ReturnAfterSignIn } from '@/features/auth/return-path';
import { ConfirmHost } from '@/features/shell/confirm-dialog';
import { KnownEntriesHost } from '@/features/shell/known-entries';
import { PortraitHint } from '@/features/shell/portrait-hint';
import { APP_VARIANT, IS_SPORT, WEB_ORIGINS } from '@/lib/app-variant';
import { AssistantProvider } from '@/lib/assistant';
import { features } from '@/lib/features';
import { SettingsProvider, useSettings } from '@/lib/settings';
import { PlaceTracker } from '@/lib/url-state';

export default function RootLayout() {
  // Spec 0074, AC-006: the wheel beside a page's column scrolls the page (web).
  useEffect(() => (Platform.OS === 'web' ? installMarginWheel() : undefined), []);
  // Spec 0194, REQ-004 (Y11-04): the space bar ticks, chooses and switches like a real control.
  useEffect(() => (Platform.OS === 'web' ? installSpaceKey() : undefined), []);
  return (
    <SafeAreaProvider>
      <SettingsProvider>
        <Themed>
          <AuthGate>
            <AssistantProvider>
              <Screens />
              <PlaceTracker />
              <ReturnAfterSignIn />
              {/* Without the AI switch the assistant cannot open at all (spec 0005, AC-044). */}
              {features.ai ? <AssistantSheet /> : null}
            </AssistantProvider>
          </AuthGate>
          {/* "… löschen?" before every delete, over every window (spec 0036, REQ-012). */}
          <ConfirmHost />
          <KnownEntriesHost />
          <ToastHost />
          <PortraitHint />
        </Themed>
      </SettingsProvider>
    </SafeAreaProvider>
  );
}

/**
 * Applies the stored theme. At start only its fonts load (spec 0058, REQ-006); the app waits for
 * them once. A theme chosen later loads its fonts while the app stays (the picker's preview has
 * usually loaded them already), so switching never unmounts the app.
 */
function Themed(props: { children: ReactNode }) {
  const settings = useSettings();
  // Spec 0110, REQ-003: the Sport build is always Volt, following only light, dark or system; the
  // theme chosen in Housekeeping stays Housekeeping's.
  const themeId = IS_SPORT ? SPORT_THEME_ID : settings.themeId;
  const mode = settings.mode;
  const theme = getTheme(themeId, mode);
  const fontsReady = useThemeFonts(theme.fonts);
  const [started, setStarted] = useState(false);
  if (fontsReady && !started) setStarted(true);
  useEffect(() => {
    SystemUI.setBackgroundColorAsync(theme.colors.bg).catch(() => undefined);
    // The status bar and the area behind it follow the theme without a reload (AC-023).
    paintBrowserChrome(theme.colors.bg, mode);
  }, [theme.colors.bg, mode]);
  // A font that fails to load does not block the app either; the system font takes over.
  if (!started && !fontsReady) return null;
  return (
    <ThemeProvider themeId={themeId} mode={mode}>
      {props.children}
    </ThemeProvider>
  );
}

/** On the web: `theme-color` (the status bar) and the page behind the app in the header colour. */
function paintBrowserChrome(color: string, mode: 'light' | 'dark') {
  if (Platform.OS !== 'web' || typeof document === 'undefined') return;
  document.documentElement.style.backgroundColor = color;
  document.documentElement.style.colorScheme = mode;
  const metas = document.querySelectorAll('meta[name="theme-color"]');
  metas.forEach((meta) => {
    meta.setAttribute('content', color);
    meta.removeAttribute('media');
  });
}

const HOME_SCREEN_APP =
  Platform.OS === 'web' &&
  typeof window !== 'undefined' &&
  window.matchMedia?.('(display-mode: standalone)').matches === true;

/**
 * The home-screen app: iOS 26 and later blurs and fades the page below the status bar (its scroll
 * edge effect), so every header looked washed out, unless something fixed in one colour stands at
 * the very top: then it carries that colour up and leaves the page sharp. Measured: 5 pt are
 * enough, 4 are not; a header's content starts at 8. Keyed by the colour: iOS reads it only when the
 * strip appears.
 */
const TOP_EDGE = {
  position: 'fixed',
  top: 0,
  left: 0,
  right: 0,
  height: 6,
  zIndex: 1,
  pointerEvents: 'none',
} as unknown as ViewStyle;

function Screens() {
  const theme = useTheme();
  const pathname = usePathname();
  // Spec 0110, REQ-007 (AC-021, AC-022): Sport shows only /sport/**; Housekeeping sends /sport/** to
  // Sport's address. In the router, so it works offline from the service worker's store too.
  const leaving = variantRedirect(APP_VARIANT, pathname, '', WEB_ORIGINS).kind !== 'none';
  return (
    <View style={{ flex: 1, backgroundColor: theme.colors.bg }}>
      <Stack
        screenOptions={{ headerShown: false, contentStyle: { backgroundColor: theme.colors.bg } }}
      />
      {/* The page of the other build is never seen: an empty page in front until the router left. */}
      {leaving ? (
        <View
          testID="variant-redirect"
          style={{
            position: 'absolute',
            top: 0,
            right: 0,
            bottom: 0,
            left: 0,
            backgroundColor: theme.colors.bg,
          }}
        >
          <LeaveFor pathname={pathname} />
        </View>
      ) : null}
      {HOME_SCREEN_APP ? (
        <View
          key={theme.colors.bg}
          aria-hidden
          style={[TOP_EDGE, { backgroundColor: theme.colors.bg }]}
        />
      ) : null}
    </View>
  );
}

/** Sport outside /sport → /sport; Housekeeping on /sport/** → the same path on Sport's address. */
function LeaveFor(props: { pathname: string }) {
  const router = useRouter();
  useEffect(() => {
    const search = Platform.OS === 'web' ? (globalThis.location?.search ?? '') : '';
    const target = variantRedirect(APP_VARIANT, props.pathname, search, WEB_ORIGINS);
    if (target.kind === 'internal') router.replace(target.href as never);
    else if (target.kind === 'external' && Platform.OS === 'web')
      globalThis.location?.replace(target.url);
  }, [props.pathname, router]);
  return null;
}
