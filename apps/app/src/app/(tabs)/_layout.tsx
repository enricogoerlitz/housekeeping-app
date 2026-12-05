import { useAppView, useSyncState } from '@housekeeping/api';
import type { Origin } from '@housekeeping/core';
import {
  Fab,
  OfflineBanner,
  TAB_BAR_HEIGHT,
  TabBar,
  useBottomInset,
  useBreakpoint,
  useKeyboard,
  useTheme,
  type NavItem,
} from '@housekeeping/ui';
import { Tabs, useIsFocused, usePathname, useSegments } from 'expo-router';
import type { BottomTabBarProps } from 'expo-router/tabs';
import { createContext, useContext, useLayoutEffect, useRef, type ReactNode } from 'react';
import { Platform, View } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';
import { SafeAreaInsetsContext, useSafeAreaInsets } from 'react-native-safe-area-context';

import { useSearchIndexAtStart } from '@/features/ai-agent/search-index';
import { AppSidebar } from '@/features/shell/app-sidebar';
import { OFFLINE_BANNER_TEXT } from '@/features/shell/offline';
import { InstallHint, useInstallHintVisible } from '@/features/shell/install-hint';
import { navFor } from '@/features/shell/nav-items';
import {
  followTabs,
  phoneTabOptions,
  settlePageLeftBack,
  type TabMove,
} from '@/features/shell/stack-transition';
import { UpdateBanner, useUpdateBannerVisible } from '@/features/shell/update-banner';
import { useAssistant } from '@/lib/assistant';
import { features } from '@/lib/features';
import { useActiveSection, usePressSection } from '@/lib/url-state';

const SECTION_OF_KEY: Record<string, Origin> = {
  index: 'uebersicht',
  rezepte: 'essen',
  kalender: 'kalender',
  liste: 'liste',
  haushalt: 'haushalt',
  agent: 'agent',
};
const KEY_OF_SECTION = Object.fromEntries(
  Object.entries(SECTION_OF_KEY).map(([key, section]) => [section, key]),
) as Partial<Record<Origin, string>>;

/** Cooking and store mode cover the tab bar on phones; the sidebar stays (spec 0005, D5). */
const FULL_SCREEN_PAGES = new Set(['kochen', 'einkaufen', 'ki-agent']);

export default function TabsLayout() {
  useSearchIndexAtStart();
  const { isPhone } = useBreakpoint();
  const theme = useTheme();
  // On phones in the browser the pages outside the tab bar slide like a page in an area's stack
  // (spec 0034, REQ-003); the tabs themselves switch at once.
  const reducedMotion = useReducedMotion();
  const slide = Platform.OS === 'web' && isPhone;
  const segments = useSegments() as string[];
  // How the tab shown now came (spec 0088): slid in, slid back to, or cut.
  const pathname = usePathname();
  const shown = followTabs(segments[1] ?? 'index', pathname);
  const settled = useRef<TabMove | undefined>(undefined);
  useLayoutEffect(() => {
    // A copy of the page left by a way back slides out over the tab it goes back to; on any other
    // change of the address it goes before it is drawn (decision 2).
    settlePageLeftBack(
      settled.current === shown ? { ...shown, kind: 'cut' } : shown,
      reducedMotion,
    );
    settled.current = shown;
  }, [shown, pathname, reducedMotion]);
  // No network: not the version lock, which disables editing too but has its own hint.
  // Review 03.12.: the agent says it above its own field; a second note on top moved its header.
  const onAgent = segments.includes('ki-agent');
  const offline = useSyncState().status === 'offline' && !onAgent;
  const insets = useSafeAreaInsets();
  const showInstallHint = useInstallHintVisible();
  const showUpdate = useUpdateBannerVisible();
  const banner = offline || showInstallHint || showUpdate;
  return (
    // In landscape the notch and the rounded corners sit left and right (spec 0019, REQ-008).
    <View
      style={{
        flex: 1,
        backgroundColor: theme.colors.bg,
        paddingLeft: insets.left,
        paddingRight: insets.right,
      }}
    >
      {banner ? (
        <View
          style={{
            paddingTop: insets.top + 6,
            paddingHorizontal: isPhone ? theme.shape.gutter : 36,
            paddingBottom: 2,
            gap: 6,
          }}
        >
          {offline ? <OfflineBanner text={OFFLINE_BANNER_TEXT} /> : null}
          <UpdateBanner />
          <InstallHint />
        </View>
      ) : null}
      {/* The banner already keeps the status bar clear; the pages below must not do it again. */}
      <SafeAreaInsetsContext.Provider
        value={{ ...insets, top: banner ? 0 : insets.top, left: 0, right: 0 }}
      >
        <BarLeavesWith.Provider
          value={
            shown.kind === 'push' && FULL_SCREEN_PAGES.has(segments[segments.length - 1] ?? '')
              ? shown.from
              : undefined
          }
        >
          <Tabs
            tabBar={(props) => <Navigation {...props} />}
            // Spec 0069 (Enrico 01.12.): on phones the bar lies over the pages and each page keeps its
            // room free itself, so a page opened without the bar (the agent) slides in over a page
            // that keeps its layout; before, the bar went at the tap and the page behind grew.
            screenLayout={
              isPhone ? (args) => <BarRoom route={args.route}>{args.children}</BarRoom> : undefined
            }
            // "Zurück" from a page under "Verwalten" or the settings returns to the tab it was opened
            // from (spec 0005, AC-054).
            backBehavior="history"
            screenOptions={({ route }) => ({
              headerShown: false,
              tabBarPosition: isPhone ? 'bottom' : 'left',
              sceneStyle: { backgroundColor: theme.colors.bg },
              ...(slide ? phoneTabOptions(reducedMotion, route.name, shown) : undefined),
            })}
          >
            <Tabs.Screen name="index" options={{ title: 'Übersicht' }} />
            <Tabs.Screen name="(essen)" options={{ title: 'Erleben' }} />
            <Tabs.Screen name="kalender" options={{ title: 'Kalender' }} />
            <Tabs.Screen name="(liste)" options={{ title: 'Liste' }} />
            <Tabs.Screen name="haushalt" options={{ title: 'Haushalt' }} />
            {/* Not in the tab bar: "Verwalten" with its pages, and the personal settings. */}
            <Tabs.Screen name="verwalten" options={{ title: 'Verwalten' }} />
            <Tabs.Screen name="(reisetaschen)" options={{ title: 'Reisetaschen' }} />
            <Tabs.Screen name="reisen" options={{ title: 'Urlaub & Reisen' }} />
            <Tabs.Screen name="(artikel)" options={{ title: 'Artikel' }} />
            <Tabs.Screen name="(maerkte)" options={{ title: 'Märkte & Bereiche' }} />
            <Tabs.Screen name="dauerposten" options={{ title: 'Dauerposten' }} />
            <Tabs.Screen name="ki-agent" options={{ title: 'AI Agent' }} />
            <Tabs.Screen name="mitglieder" options={{ title: 'Haushalt & Mitglieder' }} />
            <Tabs.Screen name="feedback" options={{ title: 'Feedback' }} />
            <Tabs.Screen name="einstellungen" options={{ title: 'Einstellungen' }} />
          </Tabs>
        </BarLeavesWith.Provider>
      </SafeAreaInsetsContext.Provider>
    </View>
  );
}

/**
 * The room of the tab bar under a page on phones; none under a page that covers the bar: the agent,
 * or cooking and store mode while their tab is the one shown.
 */
function BarRoom(props: { route: { name: string }; children: ReactNode }) {
  const bottom = useBottomInset();
  const keyboard = useKeyboard();
  const focused = useIsFocused();
  const segments = useSegments();
  const covers =
    FULL_SCREEN_PAGES.has(props.route.name) ||
    (focused && FULL_SCREEN_PAGES.has(segments[segments.length - 1] ?? ''));
  // Spec 0088, REQ-002 (AC-005): a page without the tab bar slides in over this one; the bar goes
  // with this page under it instead of vanishing at the tap.
  const barLeaves = useContext(BarLeavesWith) === props.route.name;
  return (
    // The scene's name, for the copy of the page left (spec 0088) and for tests.
    <View style={{ flex: 1 }} testID={`scene-${props.route.name}`}>
      <View style={{ flex: 1 }}>{props.children}</View>
      {/* Spec 0091: a keyboard only expected leaves the bar its room until it comes. */}
      {(!keyboard.open || keyboard.expected) && !covers ? (
        <View style={{ height: TAB_BAR_HEIGHT + bottom }} />
      ) : null}
      {barLeaves && shownBar ? (
        <View
          pointerEvents="none"
          aria-hidden
          style={{ position: 'absolute', left: 0, right: 0, bottom: 0 }}
        >
          <TabBar
            items={shownBar.items}
            activeKey={shownBar.activeKey}
            onSelect={() => undefined}
          />
        </View>
      ) : null}
    </View>
  );
}

/** The tab under a page without the tab bar sliding in: the bar leaves with it (spec 0088). */
const BarLeavesWith = createContext<string | undefined>(undefined);

/** The tab bar as last shown, for the page it leaves with (spec 0088, AC-005). */
let shownBar: { items: NavItem[]; activeKey: string } | undefined;
const rememberBar = (bar: { items: NavItem[]; activeKey: string }) => {
  shownBar = bar;
};

function Navigation(props: BottomTabBarProps) {
  const { isPhone } = useBreakpoint();
  const assistant = useAssistant();
  const bottom = useBottomInset();
  // While typing neither the tab bar nor the assistant button take room (spec 0032, AC-001).
  const keyboard = useKeyboard();
  const segments = useSegments();
  const view = useAppView();
  const nav = navFor(view);
  const activeRoute = props.state.routes[props.state.index]?.name ?? 'index';
  // A page opened from another section highlights that one while "Zurück" leads there (spec
  // 0057, REQ-003). A page under "Verwalten" opened from there highlights no tab (spec 0005,
  // AC-054).
  const section = useActiveSection();
  const sectionKey = (section && KEY_OF_SECTION[section]) ?? '';
  // A section outside this view's bar (the agent in "Normal") highlights no tab.
  const activeKey = nav.some((item) => item.key === sectionKey) ? sectionKey : '';
  const pressSection = usePressSection();
  // A section always shows its start page as last left, without detail or window (REQ-005); on
  // that start page a second tap scrolls it to the top (spec 0057, REQ-002).
  const select = (key: string) => {
    const target = SECTION_OF_KEY[key];
    if (target) pressSection(target);
  };

  const page = segments[segments.length - 1] ?? '';
  const fullScreen = FULL_SCREEN_PAGES.has(page);
  // The bar as shown, for the page it leaves with under a page without it (spec 0088, AC-005).
  useLayoutEffect(() => {
    if (isPhone && !fullScreen) rememberBar({ items: nav, activeKey });
  });

  if (!isPhone) {
    return (
      <AppSidebar
        items={nav}
        activeKey={activeKey}
        onSelect={select}
        // One mark only: an entry under "Verwalten" only while no tab is highlighted (spec 0057,
        // AC-017; spec 0035, K-04).
        activeRoute={activeKey ? '' : activeRoute}
      />
    );
  }
  // Spec 0069, REQ-001: the agent is a focus view on phones, also where it is a tab (AC-002).
  if (fullScreen) return null;
  return (
    // Over the pages: each keeps the room under it itself (BarRoom).
    <View style={{ position: 'absolute', left: 0, right: 0, bottom: 0 }}>
      {/* On the list the assistant entry sits in the input bar, so the thumb zone stays free. */}
      {/* A panel at the bottom (the day window) hides it, so it covers none of its controls. */}
      {features.ai &&
      activeKey !== 'liste' &&
      !assistant.buttonHidden &&
      (!keyboard.open || keyboard.expected) ? (
        <Fab
          icon="sparkles"
          label="Assistent"
          onPress={() => assistant.open()}
          bottom={TAB_BAR_HEIGHT + bottom + 14}
        />
      ) : null}
      <TabBar items={nav} activeKey={activeKey} onSelect={select} />
    </View>
  );
}
