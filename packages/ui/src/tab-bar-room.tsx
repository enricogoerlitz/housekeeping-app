import { createContext, useContext, useLayoutEffect, type ReactNode } from 'react';
import { Platform, View, type LayoutChangeEvent } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { tabBarGap } from './bottom-inset';
import { installedApp } from './dom-input';
import { useKeyboard } from './keyboard';
import { useTheme } from './theme-context';
import { useGlass } from './use-glass';

// Spec 0227: on phones the tab bar is a pane of glass floating over the pages, as wide as their
// content. A page reaches down to the bottom edge and keeps the bar's room at the end of what it
// scrolls (`BarEnd`), so its last row stands clear of the bar; anything fixed at a page's bottom
// stands above it (`useBarRoom`), and a field at the bottom shares one pane with it (`BarDock`).

/** The row of icons; it is as round as it is high. */
export const TAB_BAR_HEIGHT = 60;
export const TAB_BAR_RADIUS = TAB_BAR_HEIGHT / 2;

/**
 * On the web: gives its room to the open keyboard together with the page height (spec 0168,
 * AC-002; the rule lives in `keyboard.web.ts`).
 */
export const KEYBOARD_HIDES = (
  Platform.OS === 'web' ? { dataSet: { keyboardHides: '' } } : {}
) as object;

/**
 * Gives way to the keyboard like `KEYBOARD_HIDES`, and to Android's keyboard with the tab bar
 * (spec 0197, REQ-012, `use-layout-keyboard.ts`). `end`: the bar's room in what scrolls, which
 * `barRoomIn` reads.
 */
const barRoomMark = (part: 'end' | 'dock' | 'below') =>
  (Platform.OS === 'web' ? { dataSet: { keyboardHides: '', barRoom: part } } : {}) as object;

/** The room below the floating bar, down to the bottom edge of the screen. */
export function useTabBarGap(): number {
  const { bottom } = useSafeAreaInsets();
  return tabBarGap(bottom, Platform.OS === 'ios' || installedApp());
}

/** From the bottom edge of the screen to the top of the floating bar. */
export function useTabBarRoom(): number {
  return TAB_BAR_HEIGHT + useTabBarGap();
}

/** Set around each page: what the bar and what stands in it take of its bottom; 0 without a bar. */
export const BarRoomContext = createContext(0);

/** The room the tab bar takes over the bottom of this page; 0 without a bar. */
export function useBarRoom(): number {
  return useContext(BarRoomContext);
}

/** The bar's room, at the end of what a page scrolls or below what stands at its bottom. */
export function BarEnd() {
  const room = useBarRoom();
  return room === 0 ? null : <Room height={room} part="end" />;
}

/**
 * Spec 0168, AC-002: on the web the room goes and comes back with the page height, as the bar
 * does, by a rule; every page mounted would render with the tap into a field otherwise.
 */
function Room(props: { height: number; part: 'end' | 'dock' | 'below' }) {
  return Platform.OS === 'web' ? <RoomView {...props} /> : <NativeRoom {...props} />;
}

function RoomView(props: { height: number; part: 'end' | 'dock' | 'below' }) {
  return (
    <View pointerEvents="none" style={{ height: props.height }} {...barRoomMark(props.part)} />
  );
}

function NativeRoom(props: { height: number; part: 'end' | 'dock' | 'below' }) {
  const keyboard = useKeyboard();
  // Spec 0091: a keyboard only expected leaves the bar its room until it comes.
  return keyboard.open && !keyboard.expected ? null : <RoomView {...props} />;
}

/**
 * What stays below a pane of glass on the keyboard: at the very end of the page its shadow was cut
 * off in a line. Part of the room below it at rest (`useTabBarGap`, at least 12).
 */
export const GLASS_GAP = 8;

/** Told by a `BarDock` in the page that the bar shares its glass, so the bar draws none itself. */
export const DockHostContext = createContext<((docked: boolean) => void) | undefined>(undefined);

/**
 * One pane of glass for a page's field and the icons of the bar below it ("Was fehlt?"). The pane
 * lies in the page and moves with its field; the icons lie over it and stay. With the keyboard the
 * icons' part goes with the page height (spec 0168, AC-002), and the pane is the field alone.
 */
export function BarDock(props: {
  children: ReactNode;
  /** The field's part alone, which stays the same with and without the keyboard. */
  onLayout: (event: LayoutChangeEvent) => void;
}) {
  const theme = useTheme();
  const glass = useGlass(TAB_BAR_RADIUS);
  const host = useContext(DockHostContext);
  useLayoutEffect(() => {
    host?.(true);
    return () => host?.(false);
  }, [host]);
  return (
    <View
      style={{ marginHorizontal: theme.shape.gutter, marginBottom: GLASS_GAP }}
      testID="bar-dock"
    >
      <View style={[{ position: 'absolute', top: 0, right: 0, bottom: 0, left: 0 }, glass]} />
      <View onLayout={props.onLayout}>{props.children}</View>
      <Room height={TAB_BAR_HEIGHT} part="dock" />
    </View>
  );
}

/** Below a `BarDock`: what is left of the bar's room under the pane. */
export function BelowDock() {
  return <Room height={Math.max(0, useBarRoom() - TAB_BAR_HEIGHT - GLASS_GAP)} part="below" />;
}
