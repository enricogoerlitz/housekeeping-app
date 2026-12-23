import { useSyncState } from '@housekeeping/api';
import { highlightedTab, SECTION_START, type Origin } from '@housekeeping/core';
import {
  BarRoomContext,
  DockHostContext,
  NotesArea,
  OfflineBanner,
  SkipLink,
  TabBar,
  Text,
  useBreakpoint,
  useNotesPresence,
  useTabBarRoom,
  useTheme,
  type NavItem,
} from '@housekeeping/ui';
import { Tabs, useIsFocused, usePathname, useSegments } from 'expo-router';
import type { BottomTabBarProps } from 'expo-router/tabs';
import {
  createContext,
  useContext,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { Platform, View } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';
import { SafeAreaInsetsContext, useSafeAreaInsets } from 'react-native-safe-area-context';

import { OFFLINE_BANNER_TEXT, pendingText, useSentNotice } from '@/features/shell/offline';
import { InstallHint, useInstallHintVisible } from '@/features/shell/install-hint';
import {
  followTabs,
  phoneTabOptions,
  settleTabMove,
  type TabMove,
} from '@/features/shell/stack-transition';
import { useBarDocked, useBarState } from '@/features/shell/bar-state';
import {
  coversBar,
  FULL_SCREEN_PAGES,
  rememberBar,
  TabBarCopy,
} from '@/features/shell/tab-bar-copy';
import { UpdateBanner, useUpdateBannerVisible } from '@/features/shell/update-banner';
import { useActiveSection, usePressSection } from '@/lib/url-state';

// The frame of an experience (Zuhause, Sport; spec 0110, task 0): the notes above the pages
// (offline, update, install), the tab bar on phones or the sidebar on wider screens, and the moves
// between the tabs. Each experience passes its tabs, its bar and its sidebar.

/** The name of the tab bar and the sidebar (spec 0194, REQ-013). */
export const NAVIGATION_LABEL = 'Hauptnavigation';

/** What the sidebar of an experience gets. */
export interface ExperienceSidebarProps {
  items: NavItem[];
  activeKey: string;
  onSelect: (key: string) => void;
  /** The start page of an area, for its link (spec 0197, REQ-010). */
  itemHref: (key: string) => string | undefined;
  /** Tab route that is open, to highlight an entry outside the bar (none while a tab is). */
  activeRoute: string;
}

export interface ExperienceTabsProps {
  /** The tab key of the bar → the section it starts. */
  sectionOfKey: Record<string, Origin>;
  /** The entries of the tab bar and the sidebar. */
  nav: NavItem[];
  /** Every tab route of the experience with its title, in order. */
  screens: readonly { name: string; title: string }[];
  /** The sidebar on tablets and desktops. */
  renderSidebar: (props: ExperienceSidebarProps) => ReactNode;
  /** Over the tab bar on phones, e.g. the assistant button; gets the highlighted key. */
  renderAboveBar?: (activeKey: string) => ReactNode;
  /** In the bar's glass above its icons, on phones (spec 0227): Sport's running timer. */
  renderInBar?: () => ReactNode;
  /** True when the offline note must not show for the route segments (a page says it itself). */
  hideOfflineNote?: (segments: string[]) => boolean;
  /** A bar entry without a section (`NavItem.action`, spec 0111): what its tap does. */
  onAction?: (key: string) => void;
  /** The offline note of this experience; Zuhause's by default. */
  offlineText?: string;
  /**
   * Phones: a section without a tab of its own that keeps the tab marked before, else the one
   * named here (spec 0156, REQ-005: Sport's „Übungen“ under „Fortschritt“).
   */
  keepTab?: Partial<Record<Origin, string>>;
}

export function ExperienceTabs(props: ExperienceTabsProps) {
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
    settleTabMove(shown, settled.current !== shown, reducedMotion);
    settled.current = shown;
  }, [shown, pathname, reducedMotion]);
  const insets = useSafeAreaInsets();
  // Spec 0227: what stands in the bar above its icons takes room of the pages too.
  const [inBar, setInBar] = useState(0);
  useSentNotice();
  const notesVisible = useShellNotesVisible(props.hideOfflineNote?.(segments) ?? false);
  // Spec 0171, REQ-009 (BL-03): the notes glide in and out; going ones keep what they said.
  const presence = useNotesPresence(notesVisible !== undefined);
  const [lastNotes, setLastNotes] = useState(notesVisible);
  if (
    notesVisible &&
    (notesVisible.offline !== lastNotes?.offline || notesVisible.install !== lastNotes.install)
  ) {
    setLastNotes(notesVisible);
  }
  const notes = notesVisible ?? lastNotes;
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
      {/* Spec 0194, REQ-013 (Y11-11): the first stop of the keyboard, past the navigation. */}
      {Platform.OS === 'web' ? <SkipLink label="Zum Inhalt" /> : null}
      {presence.present && notes ? (
        // Closed it is as high as the status bar, the room the pages keep free without notes.
        <NotesArea open={presence.open} collapsedHeight={insets.top} testID="shell-notes">
          <ShellNotes
            offline={notes.offline}
            install={notes.install}
            offlineText={props.offlineText ?? OFFLINE_BANNER_TEXT}
          />
        </NotesArea>
      ) : null}
      {/* The notes already keep the status bar clear; the pages below must not do it again. */}
      <SafeAreaInsetsContext.Provider
        value={{ ...insets, top: presence.present ? 0 : insets.top, left: 0, right: 0 }}
      >
        <BarLeavesWith.Provider
          value={shown.kind === 'push' && coversBar(segments) ? shown.from : undefined}
        >
          <Tabs
            tabBar={(barProps) => <Navigation {...barProps} config={props} onInBar={setInBar} />}
            // Spec 0069 (Enrico 01.12.): on phones the bar lies over the pages and each page keeps its
            // room free itself, so a page opened without the bar (the agent) slides in over a page
            // that keeps its layout; before, the bar went at the tap and the page behind grew.
            // Spec 0215, REQ-002 (D14-02): on every width, so the page keeps its tree (and what is
            // typed in its window) when the window gets narrower than a phone or wider again.
            screenLayout={(args) => (
              <BarRoom route={args.route} phone={isPhone} inBar={inBar}>
                {args.children}
              </BarRoom>
            )}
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
            {props.screens.map((screen) => (
              <Tabs.Screen key={screen.name} name={screen.name} options={{ title: screen.title }} />
            ))}
          </Tabs>
        </BarLeavesWith.Provider>
      </SafeAreaInsetsContext.Provider>
    </View>
  );
}

/**
 * Which notes stand above the pages: offline (not where `hideOffline`), update, install; undefined
 * when none. Offline the install tip waits, so two notes do not stack (spec 0171, REQ-009, BL-18).
 */
function useShellNotesVisible(
  hideOffline: boolean,
): { offline: boolean; install: boolean } | undefined {
  // No network: not the version lock, which disables editing too but has its own hint.
  const offline = useSyncState().status === 'offline' && !hideOffline;
  const install = useInstallHintVisible() && !offline;
  const showUpdate = useUpdateBannerVisible();
  return offline || install || showUpdate ? { offline, install } : undefined;
}

/** The notes above the pages of an experience: offline, update, install (spec 0019, REQ-010). */
function ShellNotes(props: { offline: boolean; install: boolean; offlineText: string }) {
  const { isPhone } = useBreakpoint();
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <View
      style={{
        paddingTop: insets.top + 6,
        paddingHorizontal: isPhone ? theme.shape.gutter : 36,
        paddingBottom: 2,
        gap: 6,
      }}
    >
      {props.offline ? <OfflineBanner text={props.offlineText} /> : null}
      {props.offline ? <PendingLine /> : null}
      <UpdateBanner />
      {props.install ? <InstallHint /> : null}
    </View>
  );
}

/**
 * Spec 0192, REQ-010 (O11-07): what waits for the network, with the same dot as the items on
 * "Liste", so the dot explains itself; on every page, store mode included.
 */
function PendingLine() {
  const theme = useTheme();
  const { unsent } = useSyncState();
  if (unsent === 0) return null;
  return (
    <View
      testID="pending-note"
      style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12 }}
    >
      <View
        style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: theme.colors.accent }}
      />
      <Text variant="small" color="muted">
        {pendingText(unsent)}
      </Text>
    </View>
  );
}

/**
 * Tells a page on phones how much of its bottom the floating tab bar takes (spec 0227): the page
 * reaches down to the edge and keeps that room at the end of what it scrolls. None for a page that
 * covers the bar: the agent, or cooking and store mode while their tab is the one shown.
 */
function BarRoom(props: {
  route: { name: string };
  phone: boolean;
  /** The height of what stands in the bar above its icons. */
  inBar: number;
  children: ReactNode;
}) {
  const room = useTabBarRoom() + props.inBar;
  const focused = useIsFocused();
  const segments = useSegments();
  const covers = FULL_SCREEN_PAGES.has(props.route.name) || (focused && coversBar(segments));
  // Spec 0088, REQ-002 (AC-005): a page without the tab bar slides in over this one; the bar goes
  // with this page under it instead of vanishing at the tap.
  const barLeaves = useContext(BarLeavesWith) === props.route.name;
  // Spec 0227: a field of this page shares its glass with the bar while the page is the one shown.
  const [docks, setDocks] = useState(false);
  useBarDocked(props.phone && docks && focused && !covers);
  return (
    // The scene's name, for the copy of the page left (spec 0088) and for tests.
    <View style={{ flex: 1 }} testID={`scene-${props.route.name}`}>
      <BarRoomContext.Provider value={props.phone && !covers ? room : 0}>
        <DockHostContext.Provider value={setDocks}>
          <View style={{ flex: 1 }}>{props.children}</View>
        </DockHostContext.Provider>
      </BarRoomContext.Provider>
      {props.phone && barLeaves ? <TabBarCopy docked={docks} /> : null}
    </View>
  );
}

/** The tab under a page without the tab bar sliding in: the bar leaves with it (spec 0088). */
const BarLeavesWith = createContext<string | undefined>(undefined);

function Navigation(
  props: BottomTabBarProps & {
    config: ExperienceTabsProps;
    /** The height of `renderInBar`. */
    onInBar: (height: number) => void;
  },
) {
  const { config, onInBar } = props;
  const { isPhone } = useBreakpoint();
  const segments = useSegments();
  const nav = config.nav;
  const activeRoute = props.state.routes[props.state.index]?.name ?? 'index';
  // A page opened from another section highlights that one while "Zurück" leads there (spec
  // 0057, REQ-003). A page under "Verwalten" opened from there highlights no tab (spec 0005,
  // AC-054).
  const section = useActiveSection();
  // A section outside this view's bar (the agent in "Normal") highlights no tab; on phones one
  // in `keepTab` keeps the tab marked before (spec 0156, REQ-005).
  const [lastKey, setLastKey] = useState('');
  const activeKey = highlightedTab({
    section,
    keyOf: config.sectionOfKey,
    tabs: nav.map((item) => item.key),
    keep: isPhone ? config.keepTab : undefined,
    last: lastKey,
  });
  // The tab marked last, kept from render to render (React: state from the previous render).
  if (activeKey !== lastKey) setLastKey(activeKey);
  const pressSection = usePressSection();
  // A section always shows its start page as last left, without detail or window (REQ-005); on
  // that start page a second tap scrolls it to the top (spec 0057, REQ-002).
  const select = (key: string) => {
    const target = config.sectionOfKey[key];
    if (target) pressSection(target);
    else config.onAction?.(key);
  };

  const bar = useBarState();
  const page = segments[segments.length - 1] ?? '';
  const fullScreen = coversBar(segments);
  // The bar as shown, for the page it leaves with under a page without it (spec 0088, AC-005).
  useLayoutEffect(() => {
    if (isPhone && !fullScreen) rememberBar({ items: nav, activeKey });
  });

  // Spec 0154, REQ-010 (R-15): „Im Studio“ is dark and whole, also without the sidebar.
  if (!isPhone && page === 'studio') return null;
  if (!isPhone) {
    return config.renderSidebar({
      items: nav,
      activeKey,
      onSelect: select,
      itemHref: (key) => {
        const section = config.sectionOfKey[key];
        return section ? SECTION_START[section] : undefined;
      },
      // One mark only: an entry under "Verwalten" only while no tab is highlighted (spec 0057,
      // AC-017; spec 0035, K-04).
      activeRoute: activeKey ? '' : activeRoute,
    });
  }
  // Spec 0069, REQ-001: the agent is a focus view on phones, also where it is a tab (AC-002).
  if (fullScreen || bar.away) return null;
  return (
    // Floats over the pages: each keeps its room at the end of what it scrolls (BarRoom).
    <View pointerEvents="box-none" style={{ position: 'absolute', left: 0, right: 0, bottom: 0 }}>
      {config.renderAboveBar?.(activeKey)}
      <TabBar
        label={NAVIGATION_LABEL}
        items={nav}
        activeKey={activeKey}
        onSelect={select}
        docked={bar.docked}
        inside={
          config.renderInBar ? (
            <View onLayout={(event) => onInBar(Math.round(event.nativeEvent.layout.height))}>
              {config.renderInBar()}
            </View>
          ) : undefined
        }
      />
    </View>
  );
}
