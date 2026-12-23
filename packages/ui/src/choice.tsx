import {
  Fragment,
  useCallback,
  useContext,
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import {
  Modal,
  Platform,
  Pressable,
  ScrollView,
  View,
  useWindowDimensions,
  type HostInstance,
  type LayoutChangeEvent,
  type ScrollViewInstance,
  type ViewStyle,
} from 'react-native';

import {
  ChipView,
  FOCUS_RING_ROOM,
  KEEPS_FIELD,
  keyboardFocused,
  keyboardFocusRing,
} from './controls';
import { useBackLayer } from './back-layer';
import { afterKeyboardGone } from './keyboard';
import { expandableA11y } from './expandable';
import { HitArea } from './hit-area';
import { type IconName } from './icons';
import { menuKey } from './menu-keys';
import { scrollFade, scrollFadeMask } from './scroll-fade';
import { useHover } from './pointer';
import { Icon, Text } from './primitives';
import { ToneContext, bubbleCorners, useAreaColors, useTheme } from './theme-context';
import { chipRowStyle } from './chip-layout';
import { ariaRef, mergeRefs, useSoftDisabled } from './hint';
import { TabArrivalContext, TabSwipeMotionContext } from './tab-arrival';
import { webElement, type GlidePart } from './swipe-glide';
import { arrivingBySwipe } from './tab-swipe-area';
import { useRadioKeys } from './radio-keys';
import { useTooltip } from './tooltip';
import { tabLine, type TabSpot } from './tab-line';
import type { Theme } from './themes';

// One pattern per task (spec 0005, D1): view tabs switch views, choice chips pick one value in a
// form, a menu picks an order. They replace the segment bar.

type PressState = { pressed: boolean; hovered?: boolean; focused?: boolean };
// react-native-web passes `onKeyDown` through to the DOM; native has no such prop and ignores it.
type KeyEvent = { key: string; preventDefault: () => void };

type Anchor = { x: number; y: number; width: number; height: number };

/**
 * Escape on the web closes only this menu or popover, never a window below it. A modal of
 * react-native-web closes on the keyup of Escape once it is the top one: while the menu still
 * fades in (or out) that is the window below. So the menu takes the keyup first (capture on
 * `window`) and stops it there.
 */
export function useEscapeCloses(
  isOpen: boolean,
  hide: () => void,
  trigger: { current: HostInstance | null },
): void {
  // Before the paint: a key pressed as soon as the menu shows must not be missed.
  useLayoutEffect(() => {
    if (!isOpen || Platform.OS !== 'web' || typeof window === 'undefined') return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.stopPropagation();
      hide();
      trigger.current?.focus();
    };
    window.addEventListener('keyup', onKey, true);
    return () => window.removeEventListener('keyup', onKey, true);
  }, [isOpen, hide, trigger]);
}

/**
 * Open state of a menu or popover at its trigger (spec 0019, REQ-004). The position stays while
 * the modal fades out, so it closes where it was instead of jumping to the top left; `keyboard`
 * says whether it was opened with the keyboard, which alone moves the focus into it.
 */
export function useAnchoredPanel(trigger: { current: HostInstance | null }) {
  const [panel, setPanel] = useState<{ open: boolean; keyboard: boolean; anchor?: Anchor }>({
    open: false,
    keyboard: false,
  });
  const open = () => {
    const keyboard = Platform.OS === 'web' && keyboardFocused(true);
    // Spec 0217, REQ-003 (T15-03): with the iPhone keyboard up, measured once it has gone and the
    // window sank with it, where the button stays.
    afterKeyboardGone(() =>
      trigger.current?.measureInWindow((x, y, width, height) =>
        setPanel({ open: true, keyboard, anchor: { x, y, width, height } }),
      ),
    );
  };
  const hide = useCallback(() => setPanel((current) => ({ ...current, open: false })), []);
  // Spec 0178, REQ-011 (E7-09): the button moves while the menu is open (its window sinks with the
  // keyboard the tap sent away): the menu goes along, frame by frame, instead of jumping after.
  const isOpen = panel.open;
  useEffect(() => {
    if (!isOpen || Platform.OS !== 'web' || typeof requestAnimationFrame === 'undefined')
      return undefined;
    let alive = true;
    let frame = requestAnimationFrame(function look() {
      trigger.current?.measureInWindow((x, y, width, height) => {
        if (!alive) return;
        setPanel((current) =>
          current.open &&
          current.anchor &&
          (current.anchor.x !== x || current.anchor.y !== y || current.anchor.width !== width)
            ? { ...current, anchor: { x, y, width, height } }
            : current,
        );
      });
      frame = requestAnimationFrame(look);
    });
    return () => {
      alive = false;
      cancelAnimationFrame(frame);
    };
  }, [isOpen, trigger]);
  return { anchor: panel.anchor, keyboard: panel.keyboard, isOpen, open, hide };
}

/**
 * The height a menu may use (spec 0178, REQ-011, E7-09). A tap on its button sends the keyboard
 * away (no field keeps the focus): the menu has the whole window, not the part above the leaving
 * keyboard, so it does not open above its button and jump below once the keyboard is gone.
 */
function roomBelowKeyboard(shown: number, open: boolean): number {
  if (!open || Platform.OS !== 'web' || typeof document === 'undefined') return shown;
  const active = document.activeElement;
  const typing =
    active instanceof HTMLInputElement ||
    active instanceof HTMLTextAreaElement ||
    (active instanceof HTMLElement && active.isContentEditable);
  return typing
    ? shown
    : Math.max(shown, document.documentElement.clientHeight || window.innerHeight);
}

export interface ChoiceOption<T extends string> {
  value: T;
  label: string;
  /** ChoiceChips only: a second line under the label ("25.11." under "Mi"). */
  detail?: string;
  /** ChoiceChips only: a Personenfarbe as a dot before the label (spec 0137). */
  dot?: string;
}

export interface ViewTabsProps<T extends string> {
  options: ChoiceOption<T>[];
  value: T;
  onChange: (value: T) => void;
  /** Accessible name of the tab list. */
  label: string;
  /** Each tab gets `${testID}-${value}`. */
  testID?: string;
}

/** Below this window width (360 px phones) the tabs stand closer together. */
const NARROW_PHONE = 380;
/** The last tab and the measured tabs of tab rows that went, by test id (or label). */
const shownTabs = new Map<
  string,
  { index: number; spots: readonly (TabSpot | undefined)[]; at: number }
>();
/** A row drawn again within this time continues from the one that went. */
const TAB_MEMORY_MS = 1000;
function rememberTabs(key: string, index: number, spots: readonly (TabSpot | undefined)[]) {
  shownTabs.set(key, { index, spots, at: Date.now() });
}
function recallTabs(key: string, count: number) {
  const last = shownTabs.get(key);
  return last && Date.now() - last.at <= TAB_MEMORY_MS && last.spots.length === count
    ? last
    : undefined;
}
/**
 * Where the tabs of each row stood when last measured. A row drawn anew ("Erleben" mounts another
 * page per tab) starts with them, so its line is there in the first frame: measured first, it was
 * missing for two frames after every swipe and seemed to flash (Enrico, 23.12.2026).
 */
const knownSpots = new Map<string, readonly TabSpot[]>();
function recallSpots(key: string, count: number): readonly TabSpot[] {
  const spots = knownSpots.get(key);
  return spots?.length === count ? spots : [];
}
/** The line under the shown tab. */
const LINE: ViewStyle = {
  position: 'absolute',
  bottom: 0,
  height: 3,
  borderRadius: 2,
  transformOrigin: 'left center',
};
/** Spec 0089: a tapped tab's line glides there (on-screen movement, quick). */
const LINE_GLIDE = { duration: 250, easing: Easing.bezier(0.32, 0.72, 0, 1) };
/** The name of the shown tab changes colour softly, also when a swipe marks it. */
const LABEL_FADE = (
  Platform.OS === 'web' ? { transitionProperty: 'color', transitionDuration: '150ms' } : null
) as ViewStyle | null;

/** The tab row whose key chose last, waiting for its successor (spec 0194, REQ-004). */
let focusOnMount: { key: string | undefined; at: number } | undefined;
const TAB_FOCUS_HANDOVER_MS = 1000;

function handTabFocus(key: string | undefined) {
  focusOnMount = { key, at: Date.now() };
}

/** True when the row `key` mounts right after its predecessor chose by key and lost the focus. */
function tabFocusHandedTo(key: string | undefined): boolean {
  const pending = focusOnMount;
  focusOnMount = undefined;
  if (!pending || pending.key !== key || Date.now() - pending.at > TAB_FOCUS_HANDOVER_MS)
    return false;
  if (typeof document === 'undefined') return false;
  const active = document.activeElement;
  return !active || active === document.body || !active.isConnected;
}

/**
 * Switches between the views of one screen: text only, left-aligned, the active tab underlined in
 * the accent (or the area colour in "Frisch"). Scrolls sideways when the tabs do not fit and keeps
 * the active one fully visible. Arrow keys, Home and End move between tabs on the web.
 */
export function ViewTabs<T extends string>(props: ViewTabsProps<T>) {
  const theme = useTheme();
  const hover = useHover();
  const area = useAreaColors();
  const scrollRef = useRef<ScrollViewInstance>(null);
  const tabs = useRef(new Map<T, HostInstance>());
  const layouts = useRef(new Map<T, { x: number; width: number }>());
  const viewport = useRef({ width: 0, x: 0 });
  const revealed = useRef<T | undefined>(undefined);
  const narrow = useWindowDimensions().width < NARROW_PHONE;
  // Tabs that do not fit fade out where more follow (review 03.12., finding 18), like ScrollRow.
  const [row, setRow] = useState({ offset: 0, content: 0, view: 0 });
  const mask = Platform.OS === 'web' ? scrollFadeMask(scrollFade(row)) : undefined;

  /** Scrolls the tab into view when it is cut off (AC-024). True once it could be measured. */
  const reveal = (value: T): boolean => {
    const layout = layouts.current.get(value);
    const { width, x } = viewport.current;
    if (!layout || width === 0) return false;
    if (layout.x < x) {
      scrollRef.current?.scrollTo({ x: Math.max(0, layout.x - 16), animated: true });
    } else if (layout.x + layout.width > x + width) {
      scrollRef.current?.scrollTo({ x: layout.x + layout.width - width + 16, animated: true });
    }
    return true;
  };
  useEffect(() => {
    // Only when the choice changed: a re-render must not undo the user's own swiping.
    if (revealed.current !== props.value && reveal(props.value)) revealed.current = props.value;
  });

  const select = (index: number) => {
    const count = props.options.length;
    const option = props.options[((index % count) + count) % count];
    if (!option) return;
    // Spec 0194, REQ-004 (Y11-05): a page that draws its tabs anew for the view („Erleben“) hands
    // the focus to the new row's tab as it mounts.
    handTabFocus(props.testID ?? props.label);
    choose(option.value);
    tabs.current.get(option.value)?.focus();
  };
  // An effect event, not a disabled lint rule: that would switch the React Compiler off for the row.
  const takeFocus = useEffectEvent(() => {
    if (!tabFocusHandedTo(props.testID ?? props.label)) return;
    (tabs.current.get(props.value) as { focus?: () => void } | undefined)?.focus?.();
  });
  useEffect(() => takeFocus(), []);
  const current = props.options.findIndex((option) => option.value === props.value);
  const count = props.options.length;
  // Spec 0089, REQ-004: a decided swipe marks its target when the finger lets go; the line follows
  // the content with the finger and glides to a tapped tab.
  const ahead = useContext(TabArrivalContext);
  const marked = props.options[current + ahead]?.value ?? props.value;
  const motion = useContext(TabSwipeMotionContext);
  const follows = motion !== undefined && motion.count === count;
  // A page that draws its tabs anew for each one ("Erleben") starts where the tabs it replaces
  // stood: measured, and with the line still on the tab it comes from after a tap.
  const memoryKey = props.testID ?? props.label;
  const [left] = useState(() => recallTabs(memoryKey, count));
  const [spots, setSpots] = useState<readonly (TabSpot | undefined)[]>(
    () => left?.spots ?? recallSpots(memoryKey, count),
  );
  const measured = spots.length === count && spots.every((spot) => spot !== undefined);
  useEffect(() => {
    if (measured) knownSpots.set(memoryKey, spots as readonly TabSpot[]);
  }, [measured, memoryKey, spots]);
  const placed = useSharedValue(current);
  const tapGlide = useSharedValue(0);
  const reduced = useReducedMotion();
  const before = useRef({
    index: left && !arrivingBySwipe() ? left.index : current,
    ahead: 0,
  });
  /** A tap or key chooses a tab; a row drawn anew for it continues from here. */
  const choose = (value: T) => {
    rememberTabs(memoryKey, current, spots);
    props.onChange(value);
  };
  useLayoutEffect(() => {
    const previous = before.current;
    before.current = { index: current, ahead };
    if (previous.index === current) return;
    placed.set(current);
    // A change a swipe brought: the line already went there with the content. A window's tabs
    // have no arrival count: its swipe is told by the arrival it left (spec 0186, N10-07).
    if (reduced || (follows && (previous.ahead !== 0 || arrivingBySwipe()))) return;
    tapGlide.set(previous.index - current);
    tapGlide.set(withTiming(0, LINE_GLIDE));
  });
  const lineSpots = measured ? (spots as readonly TabSpot[]) : [];
  // Spec 0236: after a swipe the browser draws the line's way together with the content's. It
  // stretches the line instead of laying it out anew, so its width stays as it was at the release.
  const lineNode = useRef<HostInstance>(null);
  const heldWidth = useSharedValue<number | undefined>(undefined);
  const lineAt = useEffectEvent((place: number) => {
    const width = motion?.width.get() ?? 0;
    return tabLine((motion?.index.get() ?? 0) - (width > 0 ? place / width : 0), lineSpots);
  });
  const parts = follows ? motion.parts : undefined;
  const swipeOffset = motion?.offset;
  useEffect(() => {
    if (!parts) return undefined;
    const part: GlidePart = {
      node: () => webElement(lineNode.current),
      style: (place) => {
        const line = lineAt(place);
        return {
          transform: `translateX(${line.x}px) scaleX(${line.width / (heldWidth.get() || 1)})`,
        };
      },
      hold: (held) =>
        heldWidth.set(held ? lineAt(swipeOffset?.get() ?? 0).width || undefined : undefined),
    };
    parts.add(part);
    return () => {
      parts.delete(part);
    };
  }, [parts, heldWidth, swipeOffset]);
  const lineStyle = useAnimatedStyle(() => {
    const swipe = follows ? motion : undefined;
    const width = swipe ? swipe.width.get() : 0;
    const moved = swipe && width > 0 ? swipe.offset.get() / width : 0;
    const index = swipe ? swipe.index.get() : placed.get();
    const line = tabLine(index - moved + tapGlide.get(), lineSpots);
    return { width: heldWidth.get() ?? line.width, transform: [{ translateX: line.x }] };
  });
  const lineColor = area?.line ?? theme.colors.accent;
  const onKeyDown = (event: KeyEvent) => {
    const target =
      event.key === 'ArrowRight'
        ? current + 1
        : event.key === 'ArrowLeft'
          ? current - 1
          : event.key === 'Home'
            ? 0
            : event.key === 'End'
              ? props.options.length - 1
              : undefined;
    if (target === undefined) return;
    event.preventDefault();
    select(target);
  };

  return (
    <ScrollView
      ref={scrollRef}
      horizontal
      showsHorizontalScrollIndicator={false}
      scrollEventThrottle={32}
      onLayout={(event: LayoutChangeEvent) => {
        const view = event.nativeEvent.layout.width;
        viewport.current.width = view;
        setRow((current) => (current.view === view ? current : { ...current, view }));
        if (reveal(props.value)) revealed.current = props.value;
      }}
      onContentSizeChange={(content) =>
        setRow((current) => (current.content === content ? current : { ...current, content }))
      }
      onScroll={(event) => {
        const offset = event.nativeEvent.contentOffset.x;
        viewport.current.x = offset;
        setRow((current) => (current.offset === offset ? current : { ...current, offset }));
      }}
      // Room for the focus ring of the first and the last tab (AC-005).
      style={[
        { flexGrow: 0, margin: -FOCUS_RING_ROOM },
        mask ? ({ maskImage: mask, WebkitMaskImage: mask } as unknown as ViewStyle) : null,
      ]}
      contentContainerStyle={{ padding: FOCUS_RING_ROOM }}
    >
      <View
        testID={props.testID}
        accessibilityRole="tablist"
        accessibilityLabel={props.label}
        // On the narrowest phones three tabs and a button beside them still fit (review 03.12., 37).
        style={{ flexDirection: 'row', gap: narrow ? 16 : 24 }}
        {...({ onKeyDown } as object)}
      >
        {props.options.map((option, position) => {
          const selected = option.value === props.value;
          const shown = option.value === marked;
          return (
            <Pressable
              key={option.value}
              ref={(node) => {
                if (node) tabs.current.set(option.value, node);
                else tabs.current.delete(option.value);
              }}
              testID={props.testID ? `${props.testID}-${option.value}` : undefined}
              // Spec 0176, REQ-002 (E7-01): a tab changes the view, so a field keeps the cursor.
              {...KEEPS_FIELD}
              accessibilityRole="tab"
              accessibilityLabel={option.label}
              accessibilityState={{ selected }}
              aria-selected={selected}
              // Roving focus: Tab enters the list on the active tab, arrows move inside it.
              tabIndex={selected ? 0 : -1}
              onPress={() => choose(option.value)}
              onLayout={(event: LayoutChangeEvent) => {
                const { x, width } = event.nativeEvent.layout;
                layouts.current.set(option.value, { x, width });
                setSpots((all) => {
                  const spot = all[position];
                  if (spot && spot.x === x && spot.width === width) return all;
                  const next = Array.from({ length: count }, (_, at) => all[at]);
                  next[position] = { x, width };
                  return next;
                });
              }}
              style={(state) => [
                {
                  minHeight: 44,
                  justifyContent: 'center',
                  paddingTop: 4,
                  paddingBottom: 8,
                  borderRadius: 6,
                },
                keyboardFocusRing(theme, (state as PressState).focused),
              ]}
            >
              {(state) => (
                <>
                  <Text
                    variant="bodyStrong"
                    color={shown || hover((state as PressState).hovered) ? 'text' : 'muted'}
                    numberOfLines={1}
                    style={LABEL_FADE}
                  >
                    {option.label}
                  </Text>
                  {shown && !measured ? (
                    <View
                      testID={props.testID ? `${props.testID}-line` : undefined}
                      style={[LINE, { left: 0, right: 0, backgroundColor: lineColor }]}
                    />
                  ) : null}
                  {/* "Alle" is narrower than a finger (review 03.12., finding 43). */}
                  <HitArea x={8} />
                </>
              )}
            </Pressable>
          );
        })}
        {measured ? (
          <Animated.View
            testID={props.testID ? `${props.testID}-line` : undefined}
            pointerEvents="none"
            ref={lineNode}
            style={[LINE, { left: 0, backgroundColor: lineColor }, lineStyle]}
          />
        ) : null}
      </View>
    </ScrollView>
  );
}

export interface ChoiceChipsProps<T extends string> {
  options: ChoiceOption<T>[];
  value: T;
  onChange: (value: T) => void;
  /** Accessible name of the group, e.g. "Art". */
  label: string;
  /** Greyed out and not changeable, e.g. a write while offline; `hint` says why. */
  disabled?: boolean;
  hint?: string;
  /**
   * The chips share the full width in equal parts and never wrap (spec 0030, REQ-005): for a fixed
   * number of chips whose labels change, e.g. the seven days of a week.
   */
  fill?: boolean;
  /** Each chip gets `${testID}-${value}`. */
  testID?: string;
}

/**
 * One value out of a few in a form ("Auswahl-Chips"): exactly one chip is active. Screen readers
 * hear a radio group. Disabled, the chosen chip still shows the value.
 */
export function ChoiceChips<T extends string>(props: ChoiceChipsProps<T>) {
  const keys = useRadioKeys(
    props.options.map((option) => option.value),
    props.value,
    props.onChange,
    props.disabled,
  );
  return (
    <View
      testID={props.testID}
      accessibilityRole="radiogroup"
      accessibilityLabel={props.label}
      accessibilityState={{ disabled: !!props.disabled }}
      aria-disabled={!!props.disabled}
      style={chipRowStyle(!!props.fill)}
    >
      {props.options.map((option, index) => (
        <ChipView
          key={option.value}
          keys={keys(option.value, index)}
          fill={props.fill}
          role="radio"
          label={option.label}
          detail={option.detail}
          dot={option.dot}
          selected={option.value === props.value}
          disabled={props.disabled}
          hint={props.disabled ? props.hint : undefined}
          onPress={() => props.onChange(option.value)}
          testID={props.testID ? `${props.testID}-${option.value}` : undefined}
        />
      ))}
    </View>
  );
}

export interface MenuOption<T extends string> extends ChoiceOption<T> {
  /** Greyed out and not selectable, e.g. a write while offline. */
  disabled?: boolean;
  /** Second line under the label; says why an entry is disabled. */
  hint?: string;
  /** The heading above the first entry of this group, e.g. "Erleben". */
  group?: string;
}

export interface MenuProps<T extends string> {
  /** Text on the button, usually the current choice, e.g. "Zuletzt". */
  label: string;
  /** Accessible name of the button, e.g. "Sortierung: Zuletzt". */
  accessibilityLabel: string;
  icon?: IconName;
  /**
   * button = text with ▾ (a choice such as the sort order); icon = only the icon, for a list of
   * actions such as ⋯ (spec 0010); create = filled like CreateButton, for "Neu ▾" (spec 0076).
   */
  trigger?: 'button' | 'icon' | 'create';
  /** Side of the icon's circle, 36 unless given: 44 where fingers have no room beside it. */
  iconSize?: number;
  /** In a row of buttons: as tall and as rounded as they are ("Später" beside "Erledigt"). */
  tall?: boolean;
  /** One line above the entries, e.g. why all of them are greyed out; with `disabled` the button's. */
  hint?: string;
  /**
   * The button itself is greyed out and opens nothing (offline, review 03.12., finding 13); `hint`
   * says why, as on any greyed-out button.
   */
  disabled?: boolean;
  options: MenuOption<T>[];
  /** The current choice; it carries a check mark. Without it the entries are actions. */
  value?: T;
  onChange: (value: T) => void;
  /** The button; the menu is `${testID}-menu`, each entry `${testID}-${value}`. */
  testID?: string;
}

/**
 * The outlined button of a choice, "↕ Zuletzt ▾": the menu's and the popover's (spec 0100), so
 * both look alike.
 */
export function choiceButtonStyle(
  theme: Theme,
  state: { pressed: boolean; focused?: boolean },
  options: { tall?: boolean; disabled?: boolean },
) {
  return [
    {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      minHeight: options.tall ? 46 : 36,
      paddingHorizontal: options.tall ? 16 : 12,
      borderRadius: options.tall ? theme.shape.radius.button : theme.shape.radius.chip,
      backgroundColor: theme.colors.surface,
      borderWidth: 1,
      borderColor: theme.colors.border,
      alignSelf: 'flex-start',
      opacity: options.disabled ? 0.45 : state.pressed ? 0.7 : 1,
    } satisfies ViewStyle,
    keyboardFocusRing(theme, state.focused),
  ];
}

const MENU_ITEM_HEIGHT = 46;
const MENU_MIN_WIDTH = 200;
const MENU_WIDE = 260;
/** Longer labels would break over two tight lines in the narrow menu. */
const MENU_LONG_LABEL = 20;
const MENU_GROUP_HEIGHT = 32;
const MENU_HINT_HEIGHT = 48;
const itemRole = (choice: boolean): object =>
  Platform.OS === 'web'
    ? { role: choice ? 'menuitemradio' : 'menuitem' }
    : { accessibilityRole: 'menuitem' };

/**
 * A button with a short list that opens next to it, e.g. the sort order "↕ Zuletzt ▾"; with
 * `value` the current choice carries a check mark. Arrow keys, Home, End, Enter (and Space on a
 * choice) work on the web; Escape or a tap outside closes it.
 */
export function Menu<T extends string>(props: MenuProps<T>) {
  const theme = useTheme();
  const c = theme.colors;
  const window = useWindowDimensions();
  const trigger = useRef<HostInstance>(null);
  const items = useRef(new Map<T, HostInstance>());
  const area = useAreaColors();
  const iconOnly = props.trigger === 'icon';
  const iconSize = props.iconSize ?? 36;
  const create = props.trigger === 'create';
  const startsGroup = (index: number) =>
    props.options[index]?.group !== undefined &&
    props.options[index]?.group !== props.options[index - 1]?.group;
  const isChoice = props.value !== undefined;
  const hover = useHover();
  const panel = useAnchoredPanel(trigger);
  const hintRef = useSoftDisabled(!!props.disabled, props.disabled ? props.hint : undefined);
  // Spec 0194, REQ-016 (D11-03): with a mouse the bare „…“ says what it opens, in its name.
  const tip = useTooltip(iconOnly ? props.accessibilityLabel : undefined, props.testID, true);
  const { anchor, isOpen, open, hide } = panel;
  const close = () => {
    hide();
    trigger.current?.focus();
  };
  const choose = (value: T) => {
    props.onChange(value);
    close();
  };
  // The modal does not report Escape on the web; close the menu here (spec 0010, platforms).
  useEscapeCloses(isOpen, hide, trigger);
  // Spec 0190, REQ-001: the browser's Back closes the menu first.
  useBackLayer(isOpen, close);

  const current = Math.max(
    0,
    props.options.findIndex((option) => option.value === props.value),
  );
  const keyboardOpened = isOpen && panel.keyboard;
  useEffect(() => {
    // Opened with the mouse or a finger, nothing is focused or highlighted (AC-010); with the
    // keyboard the first entry, in a choice the current one, gets the focus (AC-011). The menu
    // mounts in a modal; focus moves into it once it is on screen.
    if (!keyboardOpened) return;
    const first = props.options[current];
    const frame = requestAnimationFrame(() => {
      if (first) items.current.get(first.value)?.focus();
    });
    return () => cancelAnimationFrame(frame);
  }, [keyboardOpened, current, props.options]);

  const focusAt = (index: number) => {
    const count = props.options.length;
    const option = props.options[((index % count) + count) % count];
    if (option) items.current.get(option.value)?.focus();
  };
  const [focused, setFocused] = useState(0);
  const onKeyDown = (event: KeyEvent) => {
    const result = menuKey(event.key, focused, props.options.length, isChoice);
    if (!result) return;
    event.preventDefault();
    if ('focus' in result) focusAt(result.focus);
  };
  // Space picks on release: picking on keydown moves the focus to the trigger button, whose
  // native keyup click would open the menu again.
  const onKeyUp = (event: KeyEvent) => {
    const result = menuKey(event.key, focused, props.options.length, isChoice);
    if (!result || !('choose' in result)) return;
    event.preventDefault();
    const option = props.options[result.choose];
    if (option && !option.disabled) choose(option.value);
  };

  const width = Math.max(
    anchor?.width ?? 0,
    iconOnly || create || props.options.some((option) => option.label.length > MENU_LONG_LABEL)
      ? MENU_WIDE
      : MENU_MIN_WIDTH,
  );
  const height =
    props.options.length * MENU_ITEM_HEIGHT +
    props.options.filter((option) => option.hint).length * 18 +
    props.options.filter((_, index) => startsGroup(index)).length * MENU_GROUP_HEIGHT +
    (props.hint ? MENU_HINT_HEIGHT : 0) +
    12;
  const below = (anchor?.y ?? 0) + (anchor?.height ?? 0) + 6;
  const room = roomBelowKeyboard(window.height, isOpen);
  const top = below + height > room - 8 ? Math.max(8, (anchor?.y ?? 0) - height - 6) : below;
  const left = Math.max(8, Math.min(anchor?.x ?? 0, window.width - width - 8));

  return (
    <>
      <Pressable
        ref={mergeRefs(trigger, hintRef, tip.onTarget)}
        {...tip.hoverProps}
        testID={props.testID}
        accessibilityRole="button"
        {...expandableA11y(props.accessibilityLabel, isOpen, Platform.OS)}
        aria-haspopup="menu"
        accessibilityHint={props.disabled ? props.hint : undefined}
        accessibilityState={{ disabled: !!props.disabled }}
        disabled={props.disabled}
        // Spec 0217, REQ-003: a finger leaves the cursor, so the keyboard goes first, foreseen.
        {...KEEPS_FIELD}
        onPress={open}
        hitSlop={4}
        style={(state) => {
          const { pressed, hovered, focused: hasFocus } = state as PressState;
          if (iconOnly) {
            // Review 03.12.: in "Wolke" on the soft bubble of every icon button (spec 0058, REQ-004).
            const bubble = bubbleCorners(theme);
            const active = hover(hovered) || isOpen;
            return [
              {
                width: iconSize,
                height: iconSize,
                borderRadius: iconSize / 2,
                alignItems: 'center',
                justifyContent: 'center',
                backgroundColor: bubble
                  ? active
                    ? c.border
                    : c.surfaceSunken
                  : active
                    ? c.surfaceSunken
                    : 'transparent',
                opacity: props.disabled ? 0.45 : pressed ? 0.6 : 1,
              },
              bubble ?? {},
              keyboardFocusRing(theme, hasFocus),
            ];
          }
          if (create) {
            return [
              {
                flexDirection: 'row',
                alignItems: 'center',
                gap: 6,
                minHeight: 36,
                paddingHorizontal: 14,
                borderRadius: theme.shape.radius.button,
                backgroundColor: area?.fill ?? c.accent,
                alignSelf: 'flex-start',
                opacity: props.disabled ? 0.45 : pressed ? 0.75 : hover(hovered) ? 0.9 : 1,
              },
              keyboardFocusRing(theme, hasFocus),
            ];
          }
          return choiceButtonStyle(theme, { pressed, focused: hasFocus }, props);
        }}
      >
        {iconOnly ? (
          <Icon name={props.icon ?? 'ellipsis'} size={21} color="muted" />
        ) : create ? (
          <ToneContext.Provider value={area ? { fg: area.onFill } : undefined}>
            <Text variant="smallStrong" color={area ? 'text' : 'onAccent'}>
              {props.label}
            </Text>
            <Icon name="chevron-down" size={16} color={area ? 'text' : 'onAccent'} />
          </ToneContext.Provider>
        ) : (
          <>
            {props.icon ? <Icon name={props.icon} size={16} /> : null}
            <Text variant="smallStrong">{props.label}</Text>
            <Icon name="chevron-down" size={16} color="muted" />
          </>
        )}
      </Pressable>
      {isOpen ? null : tip.tooltip}
      <Modal
        visible={isOpen}
        transparent
        animationType="fade"
        onRequestClose={close}
        // Spec 0205, REQ-006 (Y12-06): react-native-web's dialog around the menu has its name.
        {...({ 'aria-label': props.accessibilityLabel } as object)}
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={props.accessibilityLabel}
          onPress={close}
          style={{ position: 'absolute', top: 0, right: 0, bottom: 0, left: 0 }}
        />
        <View
          testID={props.testID ? `${props.testID}-menu` : undefined}
          accessibilityRole="menu"
          accessibilityLabel={props.accessibilityLabel}
          style={{
            position: 'absolute',
            top,
            left,
            width,
            paddingVertical: 6,
            borderRadius: theme.shape.radius.control,
            backgroundColor: c.surface,
            borderWidth: 1,
            borderColor: c.border,
            boxShadow: '0px 8px 24px rgba(0,0,0,0.16)',
          }}
          {...({ onKeyDown, onKeyUp } as object)}
        >
          {props.hint && !props.disabled ? (
            <View style={{ paddingHorizontal: 14, paddingVertical: 6 }}>
              <Text variant="small" color="warn">
                {props.hint}
              </Text>
            </View>
          ) : null}
          {props.options.map((option, index) => {
            const selected = option.value === props.value;
            const item = (
              <Pressable
                key={option.value}
                ref={(node) => {
                  if (node) items.current.set(option.value, node);
                  else items.current.delete(option.value);
                  // react-native-web drops accessibilityHint.
                  ariaRef({ 'aria-description': option.hint })(node);
                }}
                testID={props.testID ? `${props.testID}-${option.value}` : undefined}
                {...itemRole(isChoice)}
                accessibilityLabel={option.label}
                accessibilityHint={option.hint}
                accessibilityState={
                  isChoice
                    ? { checked: selected, disabled: !!option.disabled }
                    : { disabled: !!option.disabled }
                }
                aria-checked={isChoice ? selected : undefined}
                aria-disabled={option.disabled || undefined}
                disabled={option.disabled}
                onFocus={() => setFocused(index)}
                onPress={() => choose(option.value)}
                style={(state) => {
                  const { pressed, hovered, focused: hasFocus } = state as PressState;
                  // Grey only under the mouse or with keyboard focus, never ahead of time (AC-010).
                  const marked = hover(hovered) || keyboardFocused(hasFocus);
                  return [
                    {
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: 10,
                      minHeight: MENU_ITEM_HEIGHT,
                      paddingHorizontal: 14,
                      backgroundColor: marked && !option.disabled ? c.surfaceSunken : 'transparent',
                      opacity: option.disabled ? 0.5 : pressed ? 0.7 : 1,
                    },
                    keyboardFocusRing(theme, hasFocus),
                  ];
                }}
              >
                {isChoice ? (
                  <View style={{ width: 18 }}>
                    {selected ? <Icon name="check" size={18} color="accent" /> : null}
                  </View>
                ) : null}
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text variant={selected ? 'bodyStrong' : 'body'}>{option.label}</Text>
                  {option.hint ? (
                    <Text variant="caption" color="muted">
                      {option.hint}
                    </Text>
                  ) : null}
                </View>
              </Pressable>
            );
            if (!startsGroup(index)) return item;
            return (
              <Fragment key={option.value}>
                <View
                  style={{
                    height: MENU_GROUP_HEIGHT,
                    justifyContent: 'flex-end',
                    paddingHorizontal: 14,
                    paddingBottom: 4,
                  }}
                >
                  <Text variant="caption" color="muted">
                    {option.group}
                  </Text>
                </View>
                {item}
              </Fragment>
            );
          })}
        </View>
      </Modal>
    </>
  );
}
