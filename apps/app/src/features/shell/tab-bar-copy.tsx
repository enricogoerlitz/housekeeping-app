import {
  KEYBOARD_HIDES,
  TAB_BAR_HEIGHT,
  TabBar,
  useBottomInset,
  useKeyboard,
  type NavItem,
} from '@housekeeping/ui';
import { useSegments } from 'expo-router';
import type { ReactNode } from 'react';
import { Platform, View } from 'react-native';

/** Cooking and store mode cover the tab bar on phones; the sidebar stays (spec 0005, D5). */
export const FULL_SCREEN_PAGES = new Set(['kochen', 'einkaufen', 'ki-agent', 'timer', 'studio']);
/**
 * Pages named by their last two segments that cover the tab bar on phones: the page of a training,
 * with the Mitschrift at its bottom like the agent (spec 0154, REQ-005, R-07).
 */
const FULL_SCREEN_ROUTES = new Set(['trainings/[id]']);

/** Whether the page shown (`segments` of the router) covers the tab bar on phones. */
export function coversBar(segments: readonly string[]): boolean {
  const last = segments[segments.length - 1] ?? '';
  return FULL_SCREEN_PAGES.has(last) || FULL_SCREEN_ROUTES.has(segments.slice(-2).join('/'));
}

/** Whether the route `name` (a stack's route, e.g. "rezept/[id]/kochen") covers the tab bar. */
function coversTabBar(name: string): boolean {
  return FULL_SCREEN_PAGES.has(name.split('/').pop() ?? '');
}

/** The tab bar as last shown, for the page it leaves with (spec 0088, AC-005). */
let shownBar: { items: NavItem[]; activeKey: string } | undefined;

export function rememberBar(bar: { items: NavItem[]; activeKey: string }): void {
  shownBar = bar;
}

/** A still copy of the tab bar as last shown, at the bottom of the page it lies in. */
export function TabBarCopy() {
  if (!shownBar) return null;
  return (
    <View
      pointerEvents="none"
      aria-hidden
      style={{ position: 'absolute', left: 0, right: 0, bottom: 0 }}
    >
      <TabBar items={shownBar.items} activeKey={shownBar.activeKey} onSelect={() => undefined} />
    </View>
  );
}

/**
 * A page in a tab's stack on phones (spec 0118, REQ-006, V-14): while a page that covers the tab
 * bar ("Einkaufen", "Kochen") lies on it, it keeps the bar's room and a copy of the bar itself, so
 * the bar leaves with it under the page sliding in, as on iOS, instead of going at the tap and
 * letting the page below grow.
 */
export function StackCardRoom(props: { route: { name: string }; children: ReactNode }) {
  const segments = useSegments() as string[];
  const bottom = useBottomInset();
  const keyboard = useKeyboard();
  // Only under a page of a stack ("Einkaufen", "Kochen"): the agent as a tab of its own slides in
  // over the whole tab, whose bar already leaves with it (spec 0088, AC-005); a second copy here
  // stood above that one and shrank the page by its height (spec 0069, AC-002).
  // The page of a training is the page itself by its name „[id]“ (spec 0154, REQ-005).
  const itself = props.route.name === segments[segments.length - 1];
  const under =
    !coversTabBar(props.route.name) &&
    !itself &&
    coversBar(segments) &&
    segments[segments.length - 2] !== '(tabs)';
  // One tree whatever `under` is: the page must not mount anew.
  return (
    <View style={{ flex: 1 }}>
      <View style={{ flex: 1 }}>{props.children}</View>
      {under && (Platform.OS === 'web' || !keyboard.open || keyboard.expected) ? (
        <View style={{ height: TAB_BAR_HEIGHT + bottom }} {...KEYBOARD_HIDES} />
      ) : null}
      {under ? <TabBarCopy /> : null}
    </View>
  );
}
