import { useState, type ReactNode } from 'react';
import { Platform, Pressable, View, type ViewStyle } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';

import { keyboardFocusRing } from './controls';
import { idleIcon, tabMark } from './glass';
import { icons, type IconName } from './icons';
import { useKeyboard } from './keyboard';
import { linkEnter } from './space-key';
import { TAB_BAR_HEIGHT, TAB_BAR_RADIUS, useTabBarGap } from './tab-bar-room';
import { useTheme } from './theme-context';
import type { Tone } from './themes';
import { useNameTooltip } from './tooltip';
import { useGlass } from './use-glass';
import { useLayoutKeyboard } from './use-layout-keyboard';

export interface NavItem {
  key: string;
  label: string;
  icon: IconName;
  tone?: Tone;
  /**
   * Spec 0067, decision 35: the agent's tab in "KI zuerst" has its own tone (`tone`): its icon, and
   * the mark behind it while it is chosen.
   */
  featured?: boolean;
  /**
   * Spec 0111, decision 4: an action in the middle of the bar („Training eintragen“) — a round
   * button in the FAB colours, never a selected tab. Sidebars leave it out.
   */
  action?: boolean;
}

export interface TabBarProps {
  items: NavItem[];
  activeKey: string;
  onSelect: (key: string) => void;
  /** Name of the navigation, e.g. "Hauptnavigation" (spec 0194, REQ-013). */
  label?: string;
  /** Phones: above the icons in the same glass, e.g. Sport's running timer. */
  inside?: ReactNode;
  /** Phones: the page draws the glass, for its field and the bar at once (`BarDock`). */
  docked?: boolean;
}

/**
 * The tab bar hides with the keyboard; a page leaving as a copy leaves it standing (spec 0186,
 * REQ-003, `holdPageCopy`), so the bar stays one and still.
 */
const TAB_BAR_MARK = (
  Platform.OS === 'web' ? { dataSet: { keyboardHides: '', tabBar: 'true' } } : {}
) as object;

/** Around the mark on every side, so its rounding runs in parallel with that of the glass. */
const BAR_INSET = 6;
const MARK_RADIUS = TAB_BAR_RADIUS - BAR_INSET;
/** The round action button in the tab bar (spec 0111), a little lower than the mark. */
const ACTION_SIZE = 44;

/** A held finger shows the tab's name; it selects no text and opens no menu of the browser. */
const HOLDABLE = {
  userSelect: 'none',
  WebkitTouchCallout: 'none',
} as unknown as ViewStyle;
// CSS transitions: they run while the new page renders, and a second tap turns the mark round from
// where it stands.
const MARK_MOVES = {
  transitionDuration: '300ms',
  transitionTimingFunction: 'cubic-bezier(0.32, 0.72, 0, 1)',
} as unknown as ViewStyle;
const GLASS_FADES = {
  transitionProperty: 'opacity',
  transitionDuration: '200ms',
} as unknown as ViewStyle;
const ICON_CHANGES = {
  transitionProperty: 'transform, color',
  transitionDuration: '120ms, 200ms',
  transitionTimingFunction: 'ease-out',
} as unknown as ViewStyle;

/** The agent's tab has a tone of its own, also while another one is chosen. */
const toneOf = (item: NavItem | undefined): Tone | undefined =>
  item?.featured ? (item.tone ?? 'ki') : undefined;

/**
 * Bottom navigation for phones (spec 0227): a pane of glass as wide as the content, floating over
 * the page, icons only. A mark behind the chosen icon glides from tab to tab.
 */
export function TabBar(props: TabBarProps) {
  const theme = useTheme();
  const glass = useGlass(TAB_BAR_RADIUS);
  const gap = useTabBarGap();
  const reduced = useReducedMotion();
  // While typing the tab bar gives its room to the page (spec 0032, AC-001), on Android too
  // (spec 0197, REQ-012).
  const keyboard = useKeyboard();
  useLayoutKeyboard();
  const index = props.items.findIndex((item) => item.key === props.activeKey && !item.action);
  // The mark stays where it was while no tab is chosen (a page under "Verwalten") and fades; it
  // comes back at its new place without travelling there.
  const [mark, setMark] = useState({
    index: Math.max(0, index),
    shown: index >= 0,
    travels: false,
  });
  if (index < 0 ? mark.shown : !mark.shown || mark.index !== index) {
    setMark(
      index < 0
        ? { ...mark, shown: false, travels: false }
        : { index, shown: true, travels: mark.shown },
    );
  }
  // Spec 0091, AC-004: a keyboard only expected leaves it, until the keyboard comes (U-09).
  // Spec 0168, AC-002: on the web it stays mounted and goes and comes back with the page height
  // (`data-keyboard-hides`), not 200 ms later with the render.
  if (Platform.OS !== 'web' && keyboard.open && !keyboard.expected) return null;
  const colors = tabMark(theme, toneOf(props.items[mark.index]));
  const share = 100 / props.items.length;
  const iconColor = (item: NavItem, active: boolean): string => {
    if (item.action) return theme.colors.fabText;
    if (active) return colors.icon;
    return idleIcon(theme, toneOf(item));
  };
  return (
    <View
      pointerEvents="box-none"
      style={{ paddingHorizontal: theme.shape.gutter, paddingBottom: gap }}
    >
      {/* Spec 0194, REQ-013 (Y11-11): the bar leads to pages: a navigation of links, not tabs. */}
      <View
        role="navigation"
        aria-label={props.label}
        {...TAB_BAR_MARK}
        style={[{ borderRadius: TAB_BAR_RADIUS }, HOLDABLE]}
      >
        <View
          pointerEvents="none"
          testID="bar-glass"
          style={[
            { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0 },
            glass,
            { opacity: props.docked ? 0 : 1 },
            // Into the page's glass it fades; back it is there at once, the page's glass is gone.
            props.docked && !reduced ? GLASS_FADES : null,
          ]}
        />
        {props.inside}
        <View style={{ height: TAB_BAR_HEIGHT, padding: BAR_INSET }}>
          <View style={{ flex: 1, flexDirection: 'row' }}>
            <View
              pointerEvents="none"
              testID="bar-mark"
              style={[
                {
                  position: 'absolute',
                  top: 0,
                  bottom: 0,
                  left: 0,
                  width: `${share}%`,
                  borderRadius: MARK_RADIUS,
                  backgroundColor: colors.ground,
                  opacity: mark.shown ? 1 : 0,
                  // Of its own width: one tab per step.
                  transform: [{ translateX: `${mark.index * 100}%` }],
                },
                reduced ? null : MARK_MOVES,
                reduced
                  ? null
                  : ({
                      transitionProperty: mark.travels
                        ? 'transform, opacity, background-color'
                        : 'opacity',
                    } as ViewStyle),
              ]}
            />
            {props.items.map((item) => {
              const active = item.key === props.activeKey && !item.action;
              return (
                <Tab
                  key={item.key}
                  item={item}
                  active={active}
                  color={iconColor(item, active)}
                  still={reduced}
                  onSelect={props.onSelect}
                />
              );
            })}
          </View>
        </View>
      </View>
    </View>
  );
}

function Tab(props: {
  item: NavItem;
  active: boolean;
  color: string;
  /** Reduced motion: colours change at once and the icon keeps its size. */
  still: boolean;
  onSelect: (key: string) => void;
}) {
  const { item, active } = props;
  const theme = useTheme();
  const { onTarget, show, release, hoverProps, tooltip } = useNameTooltip(
    item.label,
    `tab-${item.key}`,
  );
  const Glyph = icons[item.icon];
  const select = () => props.onSelect(item.key);
  return (
    <Pressable
      ref={onTarget}
      testID={`tab-${item.key}`}
      accessibilityRole={item.action ? 'button' : 'link'}
      accessibilityLabel={item.label}
      aria-current={active ? 'page' : undefined}
      onPress={select}
      onLongPress={show}
      onPressOut={release}
      {...hoverProps}
      {...(item.action ? {} : linkEnter(select))}
      style={(state) => [
        {
          flex: 1,
          alignItems: 'center',
          justifyContent: 'center',
          borderRadius: MARK_RADIUS,
        },
        keyboardFocusRing(theme, (state as { focused?: boolean }).focused),
      ]}
    >
      {({ pressed }) => (
        <>
          <View
            style={[
              { alignItems: 'center', justifyContent: 'center' },
              item.action
                ? {
                    width: ACTION_SIZE,
                    height: ACTION_SIZE,
                    borderRadius: ACTION_SIZE / 2,
                    backgroundColor: theme.colors.fabBg,
                  }
                : null,
              { opacity: pressed && props.still ? 0.6 : 1 },
              { transform: [{ scale: pressed && !props.still ? 0.88 : 1 }] },
              // The icon takes the colour from here, so it changes along with the mark.
              { color: props.color } as ViewStyle,
              props.still ? null : ICON_CHANGES,
            ]}
          >
            <Glyph
              aria-hidden
              size={24}
              color={Platform.OS === 'web' ? 'currentColor' : props.color}
              strokeWidth={theme.shape.stroke + (item.action ? 0.5 : 0)}
            />
          </View>
          {tooltip}
        </>
      )}
    </Pressable>
  );
}
