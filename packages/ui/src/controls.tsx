import {
  createContext,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ComponentRef,
  type ReactNode,
  type Ref,
} from 'react';
import {
  Platform,
  Pressable,
  Switch as RNSwitch,
  TextInput,
  View,
  type GestureResponderEvent,
  type HostInstance,
  type PointerEvent,
  type StyleProp,
  type TextInputProps,
  type ViewProps,
  type ViewStyle,
} from 'react-native';
import Animated, {
  cancelAnimation,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';

import { caretAtPoint } from './caret-at-point';
import { installedApp, isTextField, TAP_SLOP } from './dom-input';
import { disguiseContactWords, fieldAutofill, isAppleTouchBrowser } from './field-autofill';
import { afterPress, useFieldClosing, type FieldClosing } from './field-leave';
import { ariaRef, mergeRefs, useHint } from './hint';
import { HitArea } from './hit-area';
import { lastInputWasKeyboard } from './input-modality';
import { useTooltip } from './tooltip';
import { useGlass } from './use-glass';
import { icons, type IconName } from './icons';
import { finePointer as finePointerNow, useFinePointer, useHover } from './pointer';
import { Icon, Text, useColor, type ColorToken } from './primitives';
import {
  IDLE_STAR_POINTER,
  starFill,
  starPointer,
  starsLabel,
  starValueAt,
  stepStars,
  type StarFill,
  type StarPointerEvent,
  type StarStep,
} from './star-value';
import {
  COMPOSER,
  COMPOSER_HANDLE_ROOM,
  composerLayout,
  growHeight,
  keepScrolls,
  followsEnd,
  GROW_PADDING,
} from './field-grow';
import { HoldDot } from './hold-color';
import { PersonDot } from './person-color';
import { revealsError } from './reveal-error';
import { ScrollRowRevealContext } from './scroll-fade';
import { SheetFocusContext, SheetSubmitContext } from './sheet-focus';
import { switchRowParts } from './time-field-state';
import { ToneContext, bubbleCorners, useAreaColors, useTheme } from './theme-context';
import type { Theme, Tone } from './themes';
import { fillChipStyle } from './chip-layout';
import { withAlpha } from './hatch';

/** The starting height of a notes field. */
const MULTILINE_HEIGHT = 96;
/** The least height of a field that fills its window (`fill`), about eight lines. */
const FILL_MIN_HEIGHT = 200;

/** On the web a click also focuses a focusable view; only keyboard focus gets the ring. */
export function keyboardFocus(event: unknown): boolean {
  const target = (event as { target?: { matches?: (selector: string) => boolean } }).target;
  // Spec 0194, REQ-002 (A11-09, Z11-10): after a tap or a click no ring, also where the browser
  // still counts letters typed in a window's field as the keyboard.
  return (target?.matches?.(':focus-visible') ?? true) && lastInputWasKeyboard();
}

/**
 * The focus ring, the same on every control, and only for keyboard focus (spec 0019, REQ-002):
 * the style is computed right after the focus moved, so the focused element tells whether it is
 * `:focus-visible`; a click or a tap gives none. Native focus comes only from a keyboard or a
 * screen reader. Drawn 2 px outside the control, so a container must leave that room
 * (`FOCUS_RING_ROOM`, e.g. `ScrollRow`).
 */
export function keyboardFocusRing(theme: Theme, focused: boolean | undefined): ViewStyle | null {
  if (!focused) return null;
  // Spec 0203, REQ-006 (T12-03): focused by a tap or by script after one, the browser's own ring
  // goes too; Safari draws it where it counts a script's focus as `:focus-visible`.
  if (!keyboardFocused(focused)) return NO_RING;
  return {
    outlineWidth: 2,
    outlineColor: theme.colors.text,
    outlineStyle: 'solid',
    outlineOffset: FOCUS_RING_OFFSET,
  };
}

/** A Pressable's `focused` that came from a keyboard (or, natively, a screen reader). */
export function keyboardFocused(focused: boolean | undefined): boolean {
  if (!focused) return false;
  const doc = (globalThis as { document?: { activeElement?: unknown } }).document;
  if (doc === undefined) return true;
  // A text field is always :focus-visible; with it focused, a button's `focused` is stale (a
  // window moved the focus on), and the ring would show on two controls at once (D-07).
  const active = doc.activeElement as { tagName?: string; isContentEditable?: boolean } | null;
  if (/^(INPUT|TEXTAREA)$/.test(active?.tagName ?? '') || active?.isContentEditable) return false;
  return keyboardFocus({ target: active });
}

const NO_RING = { outlineStyle: 'none' } as unknown as ViewStyle;
const FOCUS_RING_OFFSET = 2;
/** The room the ring needs around a control: width plus offset. */
export const FOCUS_RING_ROOM = 2 + FOCUS_RING_OFFSET;

type PressState = { pressed: boolean; hovered?: boolean; focused?: boolean };
// react-native-web passes `onKeyDown` through to the DOM; native has no such prop and ignores it.
type KeyEvent = { key: string; preventDefault: () => void };

export interface ButtonProps {
  label: string;
  onPress?: () => void;
  /** primary = filled accent; secondary = quiet filled; ghost = outlined; link = text only. */
  variant?: 'primary' | 'secondary' | 'ghost' | 'link';
  icon?: IconName;
  disabled?: boolean;
  size?: 'md' | 'sm';
  /** Stretches to the container width. */
  full?: boolean;
  testID?: string;
  /** Explains why the button is disabled or what it does (screen readers, tooltip on web). */
  hint?: string;
  /** Accessible name when it says more than the label (spec 0027, AC-039). */
  accessibilityLabel?: string;
  /**
   * A text button in ink instead of the accent: for leaving, removing or deleting, so only the
   * main action carries the accent (spec 0054, REQ-008). Only with `variant="link"`.
   */
  quiet?: boolean;
  /**
   * Grey text: the way back beside a main action that deletes, so "Löschen" in ink stands out
   * without red (spec 0171, REQ-007). Not with `variant="primary"`.
   */
  muted?: boolean;
  /**
   * The button ends the typing itself, e.g. "Ablehnen" under a draft (spec 0185): a finger leaves
   * the cursor in the field (`KEEPS_FIELD`), so the press can let the keyboard go first.
   */
  keepsField?: boolean;
}

export function Button(props: ButtonProps) {
  const theme = useTheme();
  const hover = useHover();
  const area = useAreaColors();
  const variant = props.variant ?? 'primary';
  const small = props.size === 'sm';
  const inArea = variant === 'primary' && area !== undefined;
  const textColor: ColorToken = inArea
    ? 'text'
    : variant === 'primary'
      ? 'onAccent'
      : props.muted
        ? 'muted'
        : variant === 'link' && !props.quiet
          ? 'accent'
          : 'text';
  const c = theme.colors;
  const hintRef = useHint(props.hint);
  return (
    <Pressable
      ref={hintRef}
      testID={props.testID}
      accessibilityRole="button"
      accessibilityLabel={props.accessibilityLabel ?? props.label}
      accessibilityHint={props.hint}
      accessibilityState={{ disabled: !!props.disabled }}
      disabled={props.disabled}
      onPress={props.onPress}
      {...(props.keepsField ? KEEPS_FIELD : null)}
      style={(state) => {
        const { pressed, hovered, focused } = state as PressState;
        return [
          {
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 8,
            minHeight: variant === 'link' ? 36 : small ? 36 : 46,
            paddingHorizontal: variant === 'link' ? 0 : small ? 14 : 18,
            borderRadius: theme.shape.radius.button,
            alignSelf: props.full ? 'stretch' : 'flex-start',
            // Spec 0205, REQ-007 (Y12-08): a text link under the mouse keeps its contrast and is
            // underlined instead (below); every other button lightens a little.
            opacity: props.disabled
              ? 0.45
              : pressed
                ? 0.75
                : hover(hovered) && variant !== 'link'
                  ? 0.9
                  : 1,
          },
          variant === 'primary' ? { backgroundColor: area?.fill ?? c.accent } : null,
          variant === 'secondary' ? { backgroundColor: c.surfaceSunken } : null,
          variant === 'ghost' ? { borderWidth: 1.5, borderColor: c.border } : null,
          keyboardFocusRing(theme, focused),
        ];
      }}
    >
      {(state) => (
        <ToneContext.Provider value={inArea ? { fg: area.onFill } : undefined}>
          {props.icon ? <Icon name={props.icon} size={small ? 17 : 19} color={textColor} /> : null}
          <Text
            variant={small ? 'smallStrong' : 'button'}
            color={textColor}
            style={
              variant === 'link' && !props.disabled && hover((state as PressState).hovered)
                ? { textDecorationLine: 'underline' }
                : undefined
            }
          >
            {props.label}
          </Text>
        </ToneContext.Provider>
      )}
    </Pressable>
  );
}

/**
 * Spec 0173, REQ-002: a value control (a chip with a selection, a checkbox, a switch, stars, a
 * counter's "+") pressed with a finger leaves the cursor in the field of its window, so the
 * keyboard stays and nothing moves under the finger (`keyboard.web.ts`).
 */
export const KEEPS_FIELD = { dataSet: { keepsField: 'true' } } as object;

export interface IconButtonProps {
  icon: IconName;
  /** Required: the accessible name of the button. */
  label: string;
  onPress?: () => void;
  /**
   * plain = icon only; soft = quiet round background; filled = accent background; live = an
   * accent ring that breathes, for something running (dictation), never mistaken for "Senden".
   */
  variant?: 'plain' | 'soft' | 'filled' | 'live';
  /** The symbol filled, e.g. the square of "Antwort anhalten" (review 03.12.). */
  iconFilled?: boolean;
  size?: number;
  disabled?: boolean;
  color?: ColorToken;
  /** Explains why the button is disabled or what it does (screen readers). */
  hint?: string;
  /**
   * A counter's "−" or "+" (spec 0173, REQ-002): a tap leaves the cursor in the field of the
   * window, so the keyboard stays and the window does not move (`KEEPS_FIELD`).
   */
  keepsField?: boolean;
  testID?: string;
  /** E.g. to give the focus back to the button. */
  ref?: Ref<HostInstance>;
  /**
   * A button that switches something on and off ("Favorit"): flat like the buttons beside it
   * while off; on, its icon is filled and it stands on the soft circle (review 03.12., finding 33).
   */
  toggled?: boolean;
  /**
   * A button smaller than 44 pt keeps a 44 × 44 tap area on the web too, where react-native-web
   * ignores hitSlop: the press area is a transparent frame around the visible circle, and its
   * negative margin keeps the layout of the small button (spec 0047, AC-005).
   */
  touchFrame?: boolean;
  /**
   * False: a mouse aid the keyboard does not need, no tab stop (spec 0208, REQ-009: the arrows of
   * a chip row); screen readers still find the button.
   */
  focusable?: boolean;
}

/** The minimum touch target (DESIGN.md, 40-ui.md). */
const TOUCH_TARGET = 44;

/**
 * The size of the icon buttons inside a field: the composer's are 34 pt circles with a 44 pt tap
 * area (spec 0067, composer polish), so its "+", microphone and "Senden" match without each owner
 * knowing the measure. They also leave the cursor in the field (`useKeepFieldFocus`).
 */
const IconButtonSizeContext = createContext<number | undefined>(undefined);

const preventFocusMove = (event: Event) => {
  const target = event.target;
  if (!(target instanceof HTMLTextAreaElement || target instanceof HTMLInputElement))
    event.preventDefault();
};

/**
 * A tap on a button inside a field must not take the cursor out of it: on the iPhone that would
 * close the keyboard and move the whole page twice (composer polish 28.11., like the chat apps
 * whose keyboard stays after "Senden"). A prevented pointer- or mousedown keeps the focus where it
 * is; the click still comes. Keyboard use is untouched. On a container it counts for everything
 * in it but its text fields (spec 0075, REQ-005: chips and the slash menu of the agent's input).
 */
export function useKeepFieldFocus(active: boolean) {
  const node = useRef<HostInstance | null>(null);
  useEffect(() => {
    const element = node.current as unknown;
    if (!active || Platform.OS !== 'web' || !(element instanceof HTMLElement)) return;
    element.addEventListener('pointerdown', preventFocusMove);
    element.addEventListener('mousedown', preventFocusMove);
    return () => {
      element.removeEventListener('pointerdown', preventFocusMove);
      element.removeEventListener('mousedown', preventFocusMove);
    };
  }, [active]);
  return node;
}

export function IconButton({ ref, ...props }: IconButtonProps) {
  const theme = useTheme();
  const hover = useHover();
  const area = useAreaColors();
  const fieldSize = useContext(IconButtonSizeContext);
  const variant = props.variant ?? (props.toggled ? 'soft' : 'plain');
  const size = props.size ?? fieldSize ?? 40;
  const inArea = variant === 'filled' && area !== undefined;
  const iconColor: ColorToken =
    props.color ??
    (inArea
      ? 'text'
      : variant === 'filled'
        ? 'onAccent'
        : variant === 'live'
          ? 'accent'
          : variant === 'soft'
            ? 'text'
            : 'muted');
  const hintRef = useHint(props.hint);
  const keepRef = useKeepFieldFocus(fieldSize !== undefined);
  // Spec 0194, REQ-016 (D11-03): with a mouse a symbol says what it does, in its name's words.
  const tip = useTooltip(props.label, props.testID, true);
  const slop = size < TOUCH_TARGET ? (TOUCH_TARGET - size) / 2 : 0;
  const framed = (props.touchFrame ?? fieldSize !== undefined) && slop > 0;
  // "Wolke" (spec 0058, REQ-004): every icon button sits on a soft bubble, even a plain one.
  const bubble = bubbleCorners(theme);
  const hovering = (hovered: boolean | undefined) => hover(hovered) && !props.disabled;
  const circle = (hovered: boolean | undefined): ViewStyle[] => [
    {
      width: size,
      height: size,
      borderRadius: size / 2,
      alignItems: 'center',
      justifyContent: 'center',
    },
    bubble ?? {},
    variant === 'filled' ? { backgroundColor: area?.fill ?? theme.colors.accent } : {},
    variant === 'live'
      ? {
          borderWidth: 2,
          borderColor: theme.colors.accent,
          backgroundColor: withAlpha(theme.colors.accent, '1F'),
        }
      : {},
    variant === 'soft' || (variant === 'plain' && (bubble !== undefined || hovering(hovered)))
      ? { backgroundColor: theme.colors.surfaceSunken }
      : {},
    // On a bubble that is always there, hovering darkens it a little.
    bubble && variant === 'plain' && hovering(hovered)
      ? { backgroundColor: theme.colors.border }
      : {},
  ];
  const glyph = (
    <Icon
      name={props.icon}
      size={Math.round(size * (props.iconFilled ? 0.4 : 0.52))}
      color={iconColor}
      filled={props.iconFilled === true || props.toggled === true}
    />
  );
  const icon = (
    <ToneContext.Provider value={inArea ? { fg: area.onFill } : undefined}>
      {variant === 'live' ? <Breathing>{glyph}</Breathing> : glyph}
    </ToneContext.Provider>
  );
  return (
    <>
      <Pressable
        ref={mergeRefs(ref, hintRef, keepRef, tip.onTarget)}
        testID={props.testID}
        {...tip.hoverProps}
        {...(props.keepsField ? KEEPS_FIELD : null)}
        aria-pressed={variant === 'live' ? true : props.toggled}
        accessibilityRole="button"
        accessibilityLabel={props.label}
        accessibilityHint={props.hint}
        tabIndex={props.focusable === false ? -1 : undefined}
        accessibilityState={{ disabled: !!props.disabled }}
        disabled={props.disabled}
        onPress={props.onPress}
        hitSlop={framed ? 0 : slop}
        style={(state) => {
          const { pressed, hovered, focused } = state as PressState;
          const opacity = props.disabled ? 0.4 : pressed ? 0.6 : 1;
          if (framed) {
            return [
              {
                width: TOUCH_TARGET,
                height: TOUCH_TARGET,
                margin: -slop,
                borderRadius: TOUCH_TARGET / 2,
                alignItems: 'center',
                justifyContent: 'center',
                opacity,
              },
              keyboardFocusRing(theme, focused),
            ];
          }
          return [...circle(hovered), { opacity }, keyboardFocusRing(theme, focused)];
        }}
      >
        {(state) =>
          framed ? <View style={circle((state as PressState).hovered)}>{icon}</View> : icon
        }
      </Pressable>
      {tip.tooltip}
    </>
  );
}

/** The icon of a "live" button breathes (spec 0067); still when the system reduces motion. */
function Breathing(props: { children: ReactNode }) {
  const reduced = useReducedMotion();
  const opacity = useSharedValue(1);
  useEffect(() => {
    if (reduced) return;
    opacity.set(withRepeat(withTiming(0.4, { duration: 700 }), -1, true));
    return () => cancelAnimation(opacity);
  }, [reduced, opacity]);
  const style = useAnimatedStyle(() => ({ opacity: opacity.get() }));
  return <Animated.View style={style}>{props.children}</Animated.View>;
}

export interface ChipProps {
  label: string;
  /** A second line under the label, e.g. the date under the weekday ("Mi" over "25.11."). */
  detail?: string;
  icon?: IconName;
  /** Spec 0130: a Personenfarbe (PERSON_COLORS key) as a dot before the label. */
  dot?: string;
  /** Spec 0144: a hold colour (HOLD_COLORS key) as a ringed dot before the label. */
  hold?: string;
  selected?: boolean;
  onPress?: () => void;
  /** Paints the chip in an area colour instead of the neutral style. */
  tone?: Tone;
  disabled?: boolean;
  /** Says why the chip is disabled, e.g. offline; read by screen readers. */
  hint?: string;
  /** An active filter: shows ✕ after the label, and a tap removes it. */
  removable?: boolean;
  /** Accessible name when it says more than the label, e.g. "Vegan entfernen". */
  accessibilityLabel?: string;
  /** Takes an equal share of a filled ChoiceChips row (spec 0030, REQ-005). */
  fill?: boolean;
  /** Spec 0067: "sm" inside a slim composer field (the agent's badges and place). */
  size?: 'sm';
  /**
   * Spec 0067: a ✕ of its own that removes the chip, while a tap on the chip does `onPress`
   * (an attachment: tap = preview, ✕ = remove).
   */
  onRemove?: () => void;
  /** Accessible name of that ✕; default "<label> entfernen". */
  removeLabel?: string;
  /**
   * Spec 0180, REQ-014 (S8-13): it opens a window ("Filter"), though it shows a selection: a
   * field gives up the cursor, so it does not come back from the window with a focus ring and no
   * keyboard.
   */
  opensWindow?: boolean;
  /**
   * Spec 0207, REQ-006 (A13-01): it takes what a field holds (a suggestion under "Was fehlt?"): a
   * finger leaves the cursor in the field, so the keyboard stays for the next one (`KEEPS_FIELD`).
   */
  keepsField?: boolean;
  testID?: string;
}

/** Filter chip, quick-add tile or small tag. Without onPress it is a static label. */
export function Chip(props: ChipProps) {
  return <ChipView {...props} role="button" />;
}

/** A chip as a button (filters, toggles) or as one option of a ChoiceChips group. */
export function ChipView(
  props: ChipProps & {
    role: 'button' | 'radio';
    /** An option's keys in its radio group (`useRadioKeys`, spec 0194, REQ-004). */
    keys?: object;
  },
) {
  const theme = useTheme();
  const { ref: keysRef, ...keys } = (props.keys ?? {}) as { ref?: Ref<HostInstance> };
  const hover = useHover();
  const hintRef = useHint(props.hint);
  // In a row that scrolls, a chosen chip stands whole, not half under its fade (iN-08).
  const reveal = useContext(ScrollRowRevealContext);
  const own = useRef<HostInstance | null>(null);
  const chosen = !!props.selected;
  useEffect(() => {
    if (chosen && reveal) reveal(own.current);
  }, [chosen, reveal]);
  const c = theme.colors;
  const tone = props.tone ? c.tones[props.tone] : undefined;
  const background = props.selected ? c.accent : tone ? tone.bg : c.surface;
  const content = (
    <>
      {props.dot ? (
        <PersonDot color={props.dot} testID={props.testID ? `${props.testID}-dot` : undefined} />
      ) : null}
      {props.hold ? (
        <HoldDot color={props.hold} testID={props.testID ? `${props.testID}-hold` : undefined} />
      ) : null}
      {props.icon ? (
        <ChipIcon name={props.icon} selected={!!props.selected} toneFg={tone?.fg} />
      ) : null}
      {props.detail === undefined ? (
        <Text
          variant="smallStrong"
          color={props.selected ? 'onAccent' : 'text'}
          style={!props.selected && tone ? { color: tone.fg } : undefined}
        >
          {props.label}
        </Text>
      ) : (
        <View style={{ alignItems: 'center', paddingVertical: 4 }}>
          <Text variant="smallStrong" color={props.selected ? 'onAccent' : 'text'}>
            {props.label}
          </Text>
          <Text variant="caption" color={props.selected ? 'onAccent' : 'muted'}>
            {props.detail}
          </Text>
        </View>
      )}
      {props.removable ? <ChipIcon name="x" selected={!!props.selected} toneFg={tone?.fg} /> : null}
      {props.onPress ? <HitArea y={props.size === 'sm' ? 7 : 4} /> : null}
    </>
  );
  const base: ViewStyle = {
    flexDirection: 'row',
    alignItems: 'center',
    gap: props.size === 'sm' ? 4 : 6,
    minHeight: props.size === 'sm' ? 30 : 36,
    paddingHorizontal: props.size === 'sm' ? 10 : 13,
    borderRadius: theme.shape.radius.chip,
    backgroundColor: background,
    // Spec 0170 (SP-17): a chosen chip keeps its border, in its own colour, so it keeps its width
    // and a row of chips does not wrap anew when one is chosen.
    borderWidth: tone ? 0 : 1,
    borderColor: props.selected || tone ? background : c.border,
    alignSelf: 'flex-start',
    ...(props.fill ? fillChipStyle() : null),
  };
  if (!props.onPress)
    return (
      <View testID={props.testID} style={base}>
        {content}
      </View>
    );
  if (props.onRemove) {
    const sidePadding = base.paddingHorizontal as number;
    const onRemove = props.onRemove;
    return (
      <View
        testID={props.testID}
        style={{ ...base, gap: 0, paddingHorizontal: 0, opacity: props.disabled ? 0.45 : 1 }}
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={props.accessibilityLabel ?? props.label}
          accessibilityState={{ disabled: !!props.disabled }}
          disabled={props.disabled}
          onPress={props.onPress}
          testID={props.testID ? `${props.testID}-open` : undefined}
          style={(state) => ({
            flexDirection: 'row',
            alignItems: 'center',
            gap: base.gap,
            alignSelf: 'stretch',
            paddingLeft: sidePadding,
            paddingRight: 4,
            opacity: (state as PressState).pressed ? 0.7 : 1,
          })}
        >
          {props.icon ? (
            <ChipIcon name={props.icon} selected={!!props.selected} toneFg={tone?.fg} />
          ) : null}
          <Text
            variant="smallStrong"
            color="text"
            numberOfLines={1}
            style={tone ? { color: tone.fg } : undefined}
          >
            {props.label}
          </Text>
        </Pressable>
        <Pressable
          // Removing is a change of value (spec 0176, REQ-003): the field keeps the cursor.
          {...KEEPS_FIELD}
          accessibilityRole="button"
          accessibilityLabel={props.removeLabel ?? `${props.label} entfernen`}
          disabled={props.disabled}
          onPress={onRemove}
          hitSlop={8}
          testID={props.testID ? `${props.testID}-remove` : undefined}
          style={(state) => ({
            alignSelf: 'stretch',
            justifyContent: 'center',
            paddingLeft: 4,
            paddingRight: sidePadding - 2,
            opacity: (state as PressState).pressed ? 0.6 : 1,
          })}
        >
          <ChipIcon name="x" selected={false} toneFg={tone?.fg} />
        </Pressable>
      </View>
    );
  }
  return (
    <Pressable
      ref={mergeRefs(hintRef, own, keysRef)}
      {...keys}
      testID={props.testID}
      // A chip with a selection sets a value, a removable one takes one away (specs 0173, 0176);
      // one without may open something.
      {...((props.selected !== undefined ||
        props.role === 'radio' ||
        props.removable ||
        props.keepsField) &&
      !props.opensWindow
        ? KEEPS_FIELD
        : null)}
      accessibilityRole={props.role}
      accessibilityLabel={
        props.accessibilityLabel ??
        (props.detail === undefined ? props.label : `${props.label} ${props.detail}`)
      }
      accessibilityHint={props.hint}
      accessibilityState={
        props.role === 'radio'
          ? { checked: !!props.selected, disabled: !!props.disabled }
          : { selected: !!props.selected, disabled: !!props.disabled }
      }
      aria-checked={props.role === 'radio' ? !!props.selected : undefined}
      // Spec 0194, REQ-007 (Y11-07): a button says its state with aria-pressed, never
      // aria-selected, which only tabs, options and cells have.
      aria-pressed={props.role === 'button' && !props.removable ? !!props.selected : undefined}
      disabled={props.disabled}
      onPress={props.onPress}
      hitSlop={4}
      style={(state) => {
        const { pressed, hovered, focused } = state as PressState;
        return [
          base,
          { opacity: props.disabled ? 0.45 : pressed ? 0.7 : 1 },
          hover(hovered) && !props.selected && !tone && !props.disabled
            ? { backgroundColor: c.surfaceSunken }
            : null,
          keyboardFocusRing(theme, focused),
        ];
      }}
    >
      {content}
    </Pressable>
  );
}

function ChipIcon(props: { name: IconName; selected: boolean; toneFg?: string }) {
  const theme = useTheme();
  // Chips colour their icon from the tone foreground, which is outside the colour tokens.
  const Glyph = icons[props.name];
  const color = props.selected ? theme.colors.onAccent : (props.toneFg ?? theme.colors.text);
  return <Glyph aria-hidden size={16} color={color} strokeWidth={theme.shape.stroke} />;
}

export interface CheckboxProps {
  checked: boolean;
  onChange?: (checked: boolean) => void;
  /** Accessible name, e.g. the item's title. */
  label: string;
  /**
   * Read after the name: what the row shows beside the box, e.g. the dishes and who checked it
   * (spec 0207, REQ-010).
   */
  hint?: string;
  disabled?: boolean;
  testID?: string;
}

function checkboxFace(theme: Theme, checked: boolean): ViewStyle {
  const c = theme.colors;
  return {
    width: 26,
    height: 26,
    borderRadius: theme.shape.radius.check,
    borderWidth: theme.shape.checkBorderWidth,
    borderColor: checked ? c.success : c.checkLine,
    backgroundColor: checked ? c.success : 'transparent',
    alignItems: 'center',
    justifyContent: 'center',
  };
}

export function Checkbox(props: CheckboxProps) {
  const theme = useTheme();
  return (
    <Pressable
      testID={props.testID}
      {...KEEPS_FIELD}
      // react-native-web drops accessibilityHint.
      ref={ariaRef({ 'aria-description': props.hint })}
      accessibilityRole="checkbox"
      accessibilityLabel={props.label}
      accessibilityState={{ checked: props.checked, disabled: !!props.disabled }}
      aria-checked={props.checked}
      disabled={props.disabled || !props.onChange}
      onPress={() => props.onChange?.(!props.checked)}
      hitSlop={10}
      style={(state) => {
        const { pressed, focused } = state as PressState;
        return [
          checkboxFace(theme, props.checked),
          { opacity: props.disabled ? 0.45 : pressed ? 0.6 : 1 },
          keyboardFocusRing(theme, focused),
        ];
      }}
    >
      {props.checked ? <Icon name="check" size={16} color="onSuccess" /> : null}
      <HitArea x={9} y={9} />
    </Pressable>
  );
}

/**
 * The look of a checkbox without its own press area, for a row that is one checkbox as a whole
 * (SelectRow): a second focusable checkbox inside it would be read twice.
 */
export function CheckboxMark(props: {
  checked: boolean;
  /** Some of what it stands for is chosen: filled, but without the tick. */
  partial?: boolean;
}) {
  const theme = useTheme();
  return (
    <View style={checkboxFace(theme, props.checked || props.partial === true)}>
      {props.checked ? <Icon name="check" size={16} color="onSuccess" /> : null}
    </View>
  );
}

export type SwitchRowProps = {
  label: string;
  description?: string;
  value: boolean;
  onValueChange: (value: boolean) => void;
  disabled?: boolean;
  testID?: string;
} & (
  | { onDetail?: undefined; detailLabel?: undefined; detailDisabled?: undefined }
  | {
      /** Opens the details ("›"): the text becomes a button of its own beside the switch. */
      onDetail: () => void;
      /** Accessible name of that button, from the feature, e.g. "Tagesüberblick einstellen". */
      detailLabel: string;
      detailDisabled?: boolean;
    }
);

/** A labelled on/off setting; with `onDetail` its text opens the details (spec 0013). */
export function SwitchRow(props: SwitchRowProps) {
  const theme = useTheme();
  const c = theme.colors;
  const names = switchRowParts({
    label: props.label,
    description: props.description,
    detailLabel: props.detailLabel,
    hasDetail: props.onDetail !== undefined,
  });
  const text = (
    <View style={{ flex: 1 }}>
      <Text variant="rowTitle">{props.label}</Text>
      {props.description ? (
        <Text variant="small" color="muted">
          {props.description}
        </Text>
      ) : null}
    </View>
  );
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
        minHeight: 52,
        paddingVertical: 6,
      }}
    >
      {props.onDetail ? (
        <Pressable
          testID={props.testID ? `${props.testID}-detail` : undefined}
          accessibilityRole="button"
          accessibilityLabel={names.detailLabel}
          accessibilityState={{ disabled: !!props.detailDisabled }}
          disabled={props.detailDisabled}
          onPress={props.onDetail}
          style={(state) => {
            const { pressed, focused } = state as PressState;
            return [
              {
                flex: 1,
                flexDirection: 'row',
                alignItems: 'center',
                gap: 8,
                minHeight: 44,
                borderRadius: theme.shape.radius.control,
                opacity: props.detailDisabled ? 0.45 : pressed ? 0.6 : 1,
              },
              keyboardFocusRing(theme, focused),
            ];
          }}
        >
          {text}
          <Icon name="chevron-right" size={18} color="muted" />
        </Pressable>
      ) : (
        text
      )}
      <RNSwitch
        testID={props.testID}
        {...KEEPS_FIELD}
        accessibilityLabel={names.switchLabel}
        value={props.value}
        onValueChange={props.onValueChange}
        disabled={props.disabled}
        // Spec 0192, REQ-009 (O11-06): greyed out like every other disabled control.
        style={props.disabled ? { opacity: 0.45 } : undefined}
        trackColor={{ false: c.switchOff, true: c.success }}
        thumbColor={c.surface}
        // react-native-web reads these two for the "on" state.
        {...({ activeTrackColor: c.success, activeThumbColor: c.surface } as object)}
      />
    </View>
  );
}

export interface StarsProps {
  /** 0 = not rated, else 0.5 … 5 in half steps; other values show rounded down to a half. */
  value: number;
  /** Gets 0.5 … 5 in half steps. Without it the stars only show the value. */
  onChange?: (value: number) => void;
  /** Greyed out and not changeable, e.g. offline; `hint` says why. */
  disabled?: boolean;
  /** Explains why the stars are disabled (screen readers, tooltip on web). */
  hint?: string;
  /**
   * Accessible name of changeable stars, e.g. "Deine Bewertung"; the value is read after it
   * ("4,5 von 5 Sternen"). Without it the value is the name.
   */
  label?: string;
  size?: number;
  /** Star n gets `${testID}-${n}` (sets the full star) and `${testID}-${n}-half` (half a star). */
  testID?: string;
}

const STAR_GAP = 1;
// Touch targets grow upwards and downwards only, so the halves of neighbouring stars never overlap.
const STAR_HIT_SLOP = { top: 10, bottom: 10 };
// On the web the app's styles grow them instead (`[data-star]` in index.html: 44 pt high for a
// finger), and a finger moving sideways on them belongs to the stars, not to a row around them.
const STAR_HALF = { dataSet: { star: true } } as object;
const STAR_PAN = (Platform.OS === 'web' ? { touchAction: 'pan-y' } : null) as ViewStyle | null;

/** `movementX/Y` exist on the web only. */
type MousePlace = PointerEvent['nativeEvent'] & { movementX?: number; movementY?: number };

/**
 * Rating stars in half steps (spec 0011, REQ-004). Mouse: hovering fills the stars in advance,
 * the left half of a star means half a star, a click sets it, leaving without a click shows the
 * saved value again. Touch: a tap on either half, or dragging along the stars, letting go sets.
 * Keyboard and screen readers: one adjustable control in steps of 0.5 ("4,5 von 5 Sternen").
 */
export function Stars(props: StarsProps) {
  const theme = useTheme();
  const size = props.size ?? 21;
  const layout = { size, gap: STAR_GAP };
  const pointerRef = useRef(IDLE_STAR_POINTER);
  const [pointer, setPointer] = useState(IDLE_STAR_POINTER);
  const dragStart = useRef({ x: 0, pageX: 0 });
  const [focused, setFocused] = useState(false);
  const interactive = !!props.onChange && !props.disabled;
  const shown = (interactive ? pointer.preview : undefined) ?? props.value;
  const valueText = starsLabel(props.value);
  const hintRef = useHint(props.hint);

  const dispatch = (event: StarPointerEvent) => {
    const next = starPointer(pointerRef.current, event);
    pointerRef.current = next.state;
    setPointer(next.state);
    if (next.commit !== undefined) props.onChange?.(next.commit);
  };
  // Spec 0079: the browser also tells of entering when the page moves under a resting mouse (the next
  // entry of "Wie war's?"), and Safari of a move that went nowhere. Only a real one previews.
  const entered = useRef<{ x: number; y: number } | undefined>(undefined);
  const onHover = (value: number, event: PointerEvent) => {
    const { clientX, clientY, movementX, movementY } = event.nativeEvent as MousePlace;
    const from = entered.current;
    const moved = !!movementX || !!movementY || from?.x !== clientX || from.y !== clientY;
    const { preview } = pointerRef.current;
    if (preview !== value && (moved || preview !== undefined)) dispatch({ type: 'hover', value });
  };
  const step = (kind: StarStep) => {
    const next = stepStars(props.value, kind);
    if (next !== props.value && next > 0) props.onChange?.(next);
  };
  const onKeyDown = (event: KeyEvent) => {
    const kind: StarStep | undefined =
      event.key === 'ArrowRight' || event.key === 'ArrowUp'
        ? 'increment'
        : event.key === 'ArrowLeft' || event.key === 'ArrowDown'
          ? 'decrement'
          : event.key === 'Home'
            ? 'first'
            : event.key === 'End'
              ? 'last'
              : undefined;
    if (!kind) return;
    event.preventDefault();
    step(kind);
  };

  /** Touch and mouse handlers of one half star; `left` is its offset from the first star. */
  const half = (value: number, left: number): ViewProps => ({
    onStartShouldSetResponder: () => true,
    onResponderTerminationRequest: () => true,
    onResponderGrant: (event: GestureResponderEvent) => {
      // locationX is relative to this half on every platform; moves count from here by pageX.
      dragStart.current = {
        x: left + event.nativeEvent.locationX,
        pageX: event.nativeEvent.pageX,
      };
      dispatch({ type: 'down', value });
    },
    onResponderMove: (event: GestureResponderEvent) => {
      const x = dragStart.current.x + event.nativeEvent.pageX - dragStart.current.pageX;
      dispatch({ type: 'move', value: starValueAt(x, layout) });
    },
    onResponderRelease: () => dispatch({ type: 'up' }),
    onResponderTerminate: () => dispatch({ type: 'cancel' }),
    onPointerMove: (event) => onHover(value, event),
    hitSlop: STAR_HIT_SLOP,
    ...STAR_HALF,
  });
  const id = (suffix: string) => (props.testID ? `${props.testID}-${suffix}` : undefined);

  return (
    <View
      ref={hintRef}
      testID={props.testID}
      {...(props.onChange ? KEEPS_FIELD : null)}
      accessible
      accessibilityRole={props.onChange ? 'adjustable' : 'image'}
      accessibilityLabel={props.onChange && props.label ? props.label : valueText}
      // aria-* props work on native and on the web (react-native-web drops accessibilityValue).
      aria-valuemin={props.onChange ? 0 : undefined}
      aria-valuemax={props.onChange ? 5 : undefined}
      aria-valuenow={props.onChange ? props.value : undefined}
      aria-valuetext={props.onChange ? valueText : undefined}
      aria-disabled={props.onChange ? !interactive : undefined}
      accessibilityHint={props.hint}
      accessibilityActions={
        interactive ? [{ name: 'increment' }, { name: 'decrement' }] : undefined
      }
      onAccessibilityAction={(event) => {
        if (event.nativeEvent.actionName === 'increment') step('increment');
        if (event.nativeEvent.actionName === 'decrement') step('decrement');
      }}
      focusable={interactive}
      onFocus={() => setFocused(true)}
      onBlur={() => setFocused(false)}
      onPointerEnter={
        interactive
          ? (event) => {
              const { clientX, clientY } = event.nativeEvent;
              entered.current = { x: clientX, y: clientY };
            }
          : undefined
      }
      onPointerLeave={interactive ? () => dispatch({ type: 'leave' }) : undefined}
      style={[
        { flexDirection: 'row', gap: STAR_GAP },
        props.disabled ? { opacity: 0.45 } : null,
        interactive ? [keyboardFocusRing(theme, focused), STAR_PAN] : null,
      ]}
      {...(interactive
        ? ({
            onKeyDown,
            // Spec 0167, REQ-016: a window holds the focus itself; a mouse press that moved it to
            // the stars blurred the window, and react-native-web ends every gesture inside a
            // blurred element, so the click set nothing. The focus stays where it is.
            onMouseDown: (event: { preventDefault: () => void }) => event.preventDefault(),
          } as object)
        : null)}
      // Spec 0104, REQ-002: on the web a press of a surrounding Pressable comes from the click,
      // which a tap on the stars sends too; the stars keep it to themselves.
      {...(props.onChange
        ? ({
            onClick: (event: { stopPropagation: () => void }) => event.stopPropagation(),
          } as object)
        : null)}
    >
      {[1, 2, 3, 4, 5].map((star) => {
        const left = (star - 1) * (size + STAR_GAP);
        return (
          <View key={star} style={{ width: size, height: size }}>
            <StarGlyph size={size} fill={starFill(star, shown)} />
            {interactive ? (
              <>
                <View
                  testID={id(`${star}-half`)}
                  style={{
                    position: 'absolute',
                    top: 0,
                    bottom: 0,
                    left: 0,
                    width: size / 2,
                    cursor: 'pointer',
                  }}
                  {...half(star - 0.5, left)}
                />
                <View
                  testID={id(String(star))}
                  style={{
                    position: 'absolute',
                    top: 0,
                    bottom: 0,
                    left: size / 2,
                    width: size / 2 + (star < 5 ? STAR_GAP : 0),
                    cursor: 'pointer',
                  }}
                  {...half(star, left + size / 2)}
                />
              </>
            ) : null}
          </View>
        );
      })}
    </View>
  );
}

/** One star: full, empty, or the left half filled over an empty outline. */
function StarGlyph(props: { size: number; fill: StarFill }) {
  if (props.fill !== 'half') {
    return <Icon name="star" size={props.size} color="star" filled={props.fill === 'full'} />;
  }
  return (
    <>
      <Icon name="star" size={props.size} color="star" />
      <View
        style={{
          position: 'absolute',
          top: 0,
          left: 0,
          width: props.size / 2,
          height: props.size,
          overflow: 'hidden',
        }}
      >
        <Icon name="star" size={props.size} color="star" filled />
      </View>
    </>
  );
}

export interface TextFieldProps extends Pick<
  TextInputProps,
  | 'value'
  | 'onChangeText'
  | 'placeholder'
  | 'multiline'
  | 'autoFocus'
  | 'onSubmitEditing'
  | 'keyboardType'
  | 'returnKeyType'
  | 'blurOnSubmit'
  | 'editable'
  | 'onFocus'
  | 'onBlur'
  | 'numberOfLines'
  | 'maxLength'
  | 'accessibilityValue'
  | 'autoComplete'
  | 'onSelectionChange'
  | 'onKeyPress'
  | 'autoCorrect'
> {
  /** Visible label above the field; also the accessible name. */
  label?: string;
  /** A small button at the right end of the label's line, e.g. the paperclip (spec 0238). */
  labelRight?: ReactNode;
  /** Accessible name when there is no visible label. */
  accessibilityLabel?: string;
  /** Message below the field (orange, never red). */
  error?: string;
  /**
   * Marked like `error`, without the message: a narrow field in a row whose message stands below
   * the whole row (D-05, review 0004).
   */
  invalid?: boolean;
  /**
   * Its dictation really listens (spec 0075, REQ-022): the field wears a ring in `listening`, so
   * one sees when to speak; not while the microphone is still starting.
   */
  listening?: boolean;
  hint?: string;
  /** Content inside the field on the right, e.g. icon buttons. */
  right?: ReactNode;
  left?: ReactNode;
  /** Pill-shaped field for search and composer bars. */
  round?: boolean;
  /** Spec 0227: no box of its own: it lies in a pane of glass with its buttons. */
  bare?: boolean;
  /**
   * With `grow`: the chat composer of the agent (spec 0067; Enrico 28.11., like the Gemini and
   * ChatGPT apps). One field 46 pt high at one line with 34 pt buttons, the same inset on every
   * side, 8 pt between controls and text, the text one step larger (17 pt). No AutoFill of any
   * kind — no `name`, autocomplete off, hints for password managers — but autocorrect and spell
   * checking stay, as in a chat app.
   */
  composer?: boolean;
  /**
   * With `multiline`: a composer field that starts one line high and grows with its text up to
   * four lines (spec 0062, decision 14); its buttons on the right stay at the bottom.
   */
  grow?: boolean;
  /** With `grow`: the most lines before it scrolls (default 4; the agent 4.5, spec 0067). */
  growLines?: number;
  /**
   * With `multiline`: the field takes the height its container leaves, at least about eight lines,
   * and its text scrolls inside — the prompt of a saved prompt down to the window's footer (spec
   * 0101, AC-012). The container must give it room to grow (`flexGrow`).
   */
  fill?: boolean;
  /**
   * With `grow`: text set from outside (a running dictation) grows the field like typing and
   * keeps its end in view (spec 0067, preview feedback 28.11.). The browser measures a field only
   * on its own input, so this measures after every change of the value.
   */
  followEnd?: boolean;
  /**
   * Inside the field above the text, e.g. the badges of the agent's input (spec 0067, REQ-004):
   * part of the field, not free text. Pass `null` while there is none, never leave it out: the
   * field keeps one layout, so the input keeps its focus when the first one comes.
   */
  top?: ReactNode;
  /** false: Enter in this field never saves the window it is in (a search field). */
  submitsWindow?: boolean;
  /** The input itself, e.g. to move the focus into it after a choice. */
  inputRef?: Ref<ComponentRef<typeof TextInput>>;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

/** The row of a field's input and buttons; inside a frame of its own when content stands above. */
/** Marks a text field with its label for the keyboard (`keyboard.web.ts`, `reveal`). */
const FIELD_GROUP = { dataSet: { fieldGroup: 'true' } } as object;

/**
 * Spread on a `View` around a text field and its own buttons ("Abbrechen", "Speichern" under a
 * comment): the keyboard reveals them together (spec 0167, REQ-008).
 */
export const FIELD_WITH_ACTIONS = { dataSet: { fieldActions: 'true' } } as object;

function FieldRow(props: { framed: boolean; style: ViewStyle; children: ReactNode }) {
  return props.framed ? <View style={props.style}>{props.children}</View> : <>{props.children}</>;
}

let fieldSerial = 0;
const nextFieldSerial = () => (fieldSerial += 1);
const unchanged = (text: string) => text;

/** Safari on iPhone and iPad, where the contact autofill guesses from a field's words. */
function onAppleTouch(): boolean {
  return (
    Platform.OS === 'web' && typeof navigator !== 'undefined' && isAppleTouchBrowser(navigator)
  );
}

/** The app from the home screen of an iPhone or iPad (`standalone` is Safari's own property). */
function installedOnAppleTouch(): boolean {
  return onAppleTouch() && installedApp();
}

/** A finger resting longer is iOS's long press that selects text, not a tap. */
const LONG_PRESS_MS = 450;

/**
 * The composer at the bottom of the screen (composer polish 28.11.): a tap into it on iPhone made
 * Safari scroll the whole page down to the field and slide it back over 0.2 s, although the app
 * had already put the field above the coming keyboard. The tap now gives the field the cursor
 * itself with `preventScroll` (inside the tap, so the keyboard opens): the page stays where it is
 * and only the keyboard moves. The cursor goes to the end of the text, as a chat app does; once
 * the field has it, taps place it natively.
 *
 * Spec 0073: the same for a field of a window in the installed app. iOS scrolled the page by 338 pt
 * there while the window rode up onto the keyboard, and the app setting it back threw the window
 * down to the middle of the screen for a tenth of a second ("Notiz" in "Reise eintragen").
 *
 * Spec 0075, AC-085 (`holdStill`, the composer): a long press into the field without the cursor
 * selects text. iOS opened the keyboard for it, the field rode up under the resting finger and the
 * selection grew to wherever the finger now was, about two and a half lines (Enrico 04.12.). From
 * the touch on such a field is read-only until a tap: iOS selects and copies without a keyboard,
 * nothing moves, and the selection's handles scroll the field to every line.
 */
function useTapFocusInPlace(
  field: { current: unknown },
  active: boolean,
  holdStill: boolean,
  writable: boolean,
  toTap: boolean,
) {
  useEffect(() => {
    const node = field.current;
    if (!active || !onAppleTouch()) return;
    if (!(node instanceof HTMLTextAreaElement || node instanceof HTMLInputElement)) return;
    // The common base type: it knows the touch events.
    const target: HTMLElement = node;
    let start: { x: number; y: number; at: number } | undefined;
    /** Read-only for a long press, not for `editable`. */
    let resting = false;
    const lock = (readOnly: boolean) => node.toggleAttribute('readonly', readOnly);
    const settle = () => {
      if (!resting) return;
      resting = false;
      lock(!writable);
    };
    // A field resting when it lost `editable` was set writable again by the cleanup.
    if (!writable) lock(true);
    const onStart = (event: TouchEvent) => {
      const touch = event.touches[0];
      start =
        touch && event.touches.length === 1
          ? { x: touch.clientX, y: touch.clientY, at: Date.now() }
          : undefined;
      if (!holdStill || resting || document.activeElement === node) return;
      if (node.readOnly || node.disabled) return;
      lock(true);
      resting = true;
    };
    const onEnd = (event: TouchEvent) => {
      const touch = event.changedTouches[0];
      const from = start;
      start = undefined;
      if (!from || !touch || node.disabled || (node.readOnly && !resting)) return;
      if (document.activeElement === node && !resting) return;
      if (Math.hypot(touch.clientX - from.x, touch.clientY - from.y) > TAP_SLOP) return;
      // The long press selected: the selection stays, without a keyboard.
      if (resting && Date.now() - from.at > LONG_PRESS_MS) return;
      event.preventDefault();
      // Spec 0183, REQ-002 (F9-04): in a window the cursor goes where the finger was, read before
      // the field moves; the composer keeps it at the end, as a chat app does.
      const end = node.value.length;
      const at = toTap ? (caretAtPoint(node, touch.clientX, touch.clientY) ?? end) : end;
      settle();
      // iOS gave the read-only field its focus with the selection: only a new one brings the
      // keyboard.
      if (document.activeElement === node) node.blur();
      node.focus({ preventScroll: true });
      // Some kinds of input (e-mail, number) have no selection to set and throw.
      if (node.selectionStart !== null) node.setSelectionRange(at, at);
      // With `preventScroll` the field does not scroll to its cursor by itself; a tapped place is
      // in sight already.
      if (at === end) node.scrollTop = node.scrollHeight;
    };
    // A chip or menu row puts the cursor in the field with a focus of its own: it must find the
    // field writable, or iOS gives it the cursor without the keyboard.
    const onTouchElsewhere = (event: TouchEvent) => {
      if (event.target !== node) settle();
    };
    target.addEventListener('touchstart', onStart, { passive: true });
    target.addEventListener('touchend', onEnd, { passive: false });
    target.addEventListener('blur', settle);
    document.addEventListener('touchstart', onTouchElsewhere, { capture: true, passive: true });
    return () => {
      target.removeEventListener('touchstart', onStart);
      target.removeEventListener('touchend', onEnd);
      target.removeEventListener('blur', settle);
      document.removeEventListener('touchstart', onTouchElsewhere, { capture: true });
      settle();
    };
  }, [field, active, holdStill, writable, toTap]);
}

/** How long after its tap a field's focus still counts as the tap's (spec 0171, REQ-006). */
const TAP_FOCUS_MS = 600;

/**
 * Spec 0171, REQ-006 (TF-11): in Safari a tapped field of a window places its caret natively, but
 * the keyboard's shield (keyboard.web.ts) moves the field as it takes the focus, and iOS then puts
 * the caret before the first character ("XR5 Notiz"). Left there by a tap, it goes to the end, as
 * in the installed app; a caret iOS placed inside the text stays.
 *
 * Spec 0183, REQ-002 (F9-04): where the place of the finger can be read (before the field moves),
 * a single caret goes there instead, wherever iOS or the step to the end left it: a tap into the
 * middle of a long prompt wrote at its end. A selection iOS made stays.
 */
function useCaretNotAtStart(field: { current: unknown }, active: boolean) {
  useEffect(() => {
    const node = field.current;
    if (!active) return;
    if (!(node instanceof HTMLTextAreaElement || node instanceof HTMLInputElement)) return;
    const target: HTMLElement = node;
    let start: { x: number; y: number } | undefined;
    let tappedAt = 0;
    let tapped: number | undefined;
    let frame: number | undefined;
    const onStart = (event: TouchEvent) => {
      const touch = event.touches[0];
      start =
        touch && event.touches.length === 1 && document.activeElement !== node
          ? { x: touch.clientX, y: touch.clientY }
          : undefined;
    };
    const onEnd = (event: TouchEvent) => {
      const touch = event.changedTouches[0];
      const from = start;
      start = undefined;
      if (!from || !touch) return;
      if (Math.hypot(touch.clientX - from.x, touch.clientY - from.y) > TAP_SLOP) return;
      tappedAt = Date.now();
      tapped = caretAtPoint(node, touch.clientX, touch.clientY);
    };
    const onFocus = () => {
      if (Date.now() - tappedAt > TAP_FOCUS_MS) return;
      tappedAt = 0;
      const place = tapped;
      tapped = undefined;
      frame = requestAnimationFrame(() => {
        frame = requestAnimationFrame(() => {
          frame = undefined;
          if (document.activeElement !== node || node.selectionStart === null) return;
          const end = node.value.length;
          if (end === 0 || node.selectionStart !== node.selectionEnd) return;
          if (place !== undefined) {
            if (node.selectionStart !== place) node.setSelectionRange(place, place);
            return;
          }
          if (node.selectionStart !== 0) return;
          node.setSelectionRange(end, end);
        });
      });
    };
    target.addEventListener('touchstart', onStart, { passive: true });
    target.addEventListener('touchend', onEnd, { passive: true });
    target.addEventListener('focus', onFocus);
    return () => {
      target.removeEventListener('touchstart', onStart);
      target.removeEventListener('touchend', onEnd);
      target.removeEventListener('focus', onFocus);
      if (frame !== undefined) cancelAnimationFrame(frame);
    };
  }, [field, active]);
}

/** A round button beside a `bare` field in its pane of glass (spec 0227). */
export const GLASS_BUTTON = 44;

export function TextField(props: TextFieldProps) {
  const theme = useTheme();
  const c = theme.colors;
  // The chat's field is of the glass that floats at the bottom of a phone (spec 0227).
  const glass = useGlass(COMPOSER.height / 2);
  const [focused, setFocused] = useState(false);
  const placeholderColor = useColor('muted');
  const errorRef = useRef<HostInstance>(null);
  const mounted = useRef(false);
  // A new error scrolls itself into view, so it never hides behind a window's footer (spec 0013,
  // the time field at 390 px). The web only: there the view is the DOM node.
  useEffect(() => {
    const reveal = revealsError({ mounted: mounted.current, error: props.error });
    mounted.current = true;
    if (!reveal || Platform.OS !== 'web') return;
    const node = errorRef.current as unknown as {
      scrollIntoView?: (options: { block: 'nearest' }) => void;
    } | null;
    node?.scrollIntoView?.({ block: 'nearest' });
  }, [props.error]);
  const {
    label,
    error,
    invalid,
    listening,
    hint,
    right,
    left,
    round,
    bare,
    composer,
    grow: growProp,
    growLines,
    fill: fillProp,
    followEnd,
    top,
    style,
    testID,
    accessibilityLabel,
    onFocus,
    onBlur,
    inputRef,
    autoFocus,
    submitsWindow,
    autoCorrect,
    ...input
  } = props;
  // Spec 0033, REQ-006: in a window the window focuses the field once it has slid in.
  const claimFocus = useContext(SheetFocusContext);
  // Spec 0036, REQ-014: on the desktop Enter in a one-line field of a window saves it, unless the
  // field does something of its own with Enter (a suggestion list) or opts out.
  const submitWindow = useContext(SheetSubmitContext);
  const finePointer = useFinePointer();
  const enterSaves =
    finePointer &&
    submitWindow !== undefined &&
    !props.multiline &&
    props.onSubmitEditing === undefined &&
    submitsWindow !== false;
  // Spec 0168, AC-010 (TS-10): a search word is no word of the language; iOS made „Lasa“ „Lass“.
  const search = props.returnKeyType === 'search';
  const own = useRef<ComponentRef<typeof TextInput> | null>(null);
  useEffect(() => {
    if (!autoFocus || !claimFocus || !own.current) return;
    return claimFocus(own.current);
  }, [autoFocus, claimFocus]);
  // Spec 0033, REQ-005: never "Kontakt autom. ausfüllen" on iOS (field-autofill.ts says how);
  // react-native-web does not pass `name` on.
  const [serial] = useState(nextFieldSerial);
  const autofill = fieldAutofill({
    serial,
    keyboardType: props.keyboardType,
    autoComplete: props.autoComplete,
  });
  const words = autofill.disguise && onAppleTouch() ? disguiseContactWords : unchanged;
  // Spec 0194, REQ-006 (Y11-06): the error or hint under the field describes it.
  const messageId = `${autofill.id}-message`;
  const errorShown = useRef(props.error);
  useEffect(() => {
    const appeared = !!props.error && props.error !== errorShown.current;
    errorShown.current = props.error;
    if (!appeared || Platform.OS !== 'web' || !finePointerNow()) return;
    // With a mouse or a keyboard the first field with an error takes the cursor, as on the recipe
    // page (spec 0189); on a touch screen that would open no keyboard (decision 6).
    const input = own.current as unknown;
    if (!(input instanceof HTMLElement) || isTextField(document.activeElement)) return;
    const scope = input.closest('[aria-modal="true"]') ?? document;
    if (scope.querySelector('[aria-invalid="true"]') === input)
      input.focus({ preventScroll: true });
  }, [props.error]);
  const inWindow = claimFocus !== undefined;
  useTapFocusInPlace(
    own,
    composer === true || (inWindow && installedOnAppleTouch()),
    composer === true,
    input.editable !== false,
    composer !== true,
  );
  useCaretNotAtStart(own, inWindow && !composer && onAppleTouch() && !installedOnAppleTouch());
  useLayoutEffect(() => {
    const node = own.current as unknown;
    if (Platform.OS !== 'web' || !(node instanceof HTMLElement)) return;
    if (!composer) {
      node.setAttribute('name', autofill.name);
      return;
    }
    // A chat field is no form field: nothing for Safari's, Chrome's or a password manager's
    // AutoFill to offer (composer polish 28.11.).
    node.removeAttribute('name');
    node.setAttribute('data-form-type', 'other');
    node.setAttribute('data-1p-ignore', 'true');
    node.setAttribute('data-lpignore', 'true');
  }, [autofill.name, composer]);
  // Spec 0220, REQ-005 (D15-02): Chromium scrolls the window to its end (or start) when End (or
  // Home) finds the cursor of a one-line field already there; a key that moves nothing does nothing.
  const oneLine = props.multiline !== true;
  useLayoutEffect(() => {
    const node = own.current as unknown;
    if (Platform.OS !== 'web' || !oneLine || !(node instanceof HTMLInputElement)) return undefined;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'End' && event.key !== 'Home') return;
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      const edge = event.key === 'End' ? node.value.length : 0;
      if (node.selectionStart === edge && node.selectionEnd === edge) event.preventDefault();
    };
    node.addEventListener('keydown', onKeyDown);
    return () => node.removeEventListener('keydown', onKeyDown);
  }, [oneLine]);
  // The composer (composer polish 28.11.): Enter sends and the cursor stays, as in the chat apps;
  // Shift+Enter and a word being composed (iOS marked text) stay a new line or the word.
  const composerKeyPress: TextInputProps['onKeyPress'] = (event) => {
    input.onKeyPress?.(event);
    const key = event.nativeEvent as unknown as {
      key?: string;
      shiftKey?: boolean;
      isComposing?: boolean;
      keyCode?: number;
    };
    if (key.key !== 'Enter' || key.shiftKey || key.isComposing || key.keyCode === 229) return;
    // Spec 0069, AC-022: on a phone Return is a new line; the button sends.
    if (!finePointer) return;
    if (!input.onSubmitEditing || event.isDefaultPrevented()) return;
    event.preventDefault();
    input.onSubmitEditing(event as unknown as Parameters<typeof input.onSubmitEditing>[0]);
  };
  const accessibleName = accessibilityLabel ?? label ?? props.placeholder;
  const grow = growProp === true && props.multiline === true;
  const fill = fillProp === true && props.multiline === true && !grow;
  const [contentHeight, setContentHeight] = useState(0);
  const BORDER = 1.5;
  const textStyle = composer
    ? {
        ...theme.type.body,
        fontSize: theme.type.body.fontSize + COMPOSER.fontStep,
        lineHeight: theme.type.body.lineHeight + COMPOSER.lineStep,
      }
    : theme.type.body;
  const lineHeight = textStyle.lineHeight ?? 22;
  const layout = composer ? composerLayout({ border: BORDER, lineHeight }) : undefined;
  // Spec 0104, REQ-004: iOS draws the selection handles inside the text box; room around the text
  // (taken back by a negative margin, so nothing moves) keeps their knobs whole.
  const room = layout && Platform.OS === 'web' ? COMPOSER_HANDLE_ROOM : { x: 0, y: 0 };
  // On the web an empty field is measured with its placeholder (below), so a long example such as
  // "z. B. Bankdrücken 8x60, 8x70" is not cut off on a narrow phone (spec 0149, REQ-001).
  const measuresPlaceholder = Platform.OS === 'web' && !!props.placeholder;
  const grownHeight = growHeight({
    contentHeight,
    lineHeight,
    empty: !props.value && !measuresPlaceholder,
    maxLines: growLines,
    ...(layout ? { padding: layout.textPadding + room.y } : {}),
  });
  // With content above the text the border goes around both; the row keeps its own layout.
  // A field that can hold content above its text keeps one layout whether it shows any or not:
  // switching would mount the input anew and take its focus (the first badge of the agent).
  const framed = top !== undefined;
  const hasTop = top !== null && top !== false && top !== undefined;
  // Spec 0074, AC-009: on the web a notes field grows with its text and its corner pulls it
  // taller without a limit; the agent's composer keeps the size spec 0069 gives it.
  const pullable = props.multiline === true && !grow && !fill && !composer && Platform.OS === 'web';
  const [textHeight, setTextHeight] = useState<number>();
  useLayoutEffect(() => {
    if (!pullable) return;
    const node = own.current as unknown;
    if (!(node instanceof HTMLElement)) return;
    const before = node.style.minHeight;
    node.style.minHeight = `${MULTILINE_HEIGHT}px`;
    const height = node.scrollHeight;
    node.style.minHeight = before;
    setTextHeight(height > MULTILINE_HEIGHT ? height : undefined);
  }, [pullable, props.value]);
  // On the web the text is measured at no height: a textarea measures at least as high as it
  // stands, so the field only grew, and shrank only once empty (spec 0091, U-45).
  useLayoutEffect(() => {
    if (!grow || Platform.OS !== 'web') return;
    const node = own.current as unknown;
    if (!(node instanceof HTMLElement)) return;
    const height = node.style.height;
    const restoreScrolls = keepScrolls(node);
    node.style.height = '0px';
    // The placeholder is not part of the measured text; written in for the moment it is.
    const example =
      !props.value && props.placeholder && node instanceof HTMLTextAreaElement
        ? props.placeholder
        : undefined;
    if (example !== undefined && node instanceof HTMLTextAreaElement) node.value = example;
    setContentHeight(node.scrollHeight);
    if (example !== undefined && node instanceof HTMLTextAreaElement) node.value = '';
    node.style.height = height;
    restoreScrolls();
    if (
      followEnd &&
      node instanceof HTMLTextAreaElement &&
      followsEnd({
        focused: node.ownerDocument.activeElement === node,
        selectionStart: node.selectionStart,
        selectionEnd: node.selectionEnd,
        length: node.value.length,
      })
    ) {
      node.scrollTop = node.scrollHeight;
    }
  }, [grow, followEnd, props.value, props.placeholder]);
  return (
    // Label and field are revealed together above the keyboard (spec 0091, U-17).
    <View style={[{ gap: 6 }, fill ? { flexGrow: 1 } : null, style]} {...FIELD_GROUP}>
      {label && props.labelRight ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <Text variant="smallStrong" style={{ flex: 1 }}>
            {words(label)}
          </Text>
          {props.labelRight}
        </View>
      ) : label ? (
        <Text variant="smallStrong">{words(label)}</Text>
      ) : null}
      <View
        style={{
          flexDirection: framed ? 'column' : 'row',
          alignItems:
            framed || fill
              ? 'stretch'
              : grow
                ? 'flex-end'
                : props.multiline
                  ? 'flex-start'
                  : 'center',
          ...(fill ? { flexGrow: 1 } : {}),
          gap: framed ? 0 : layout ? COMPOSER.gap : 6,
          minHeight: layout ? COMPOSER.height : bare ? 48 : 50,
          paddingLeft: framed ? 0 : layout ? layout.inset : left ? 12 : 14,
          paddingRight: framed ? 0 : layout ? layout.inset : right ? 5 : 14,
          paddingTop: hasTop ? 8 : !framed && layout ? layout.inset : 0,
          paddingBottom: !framed && layout ? layout.inset : 0,
          borderRadius: composer
            ? COMPOSER.height / 2
            : round || bare
              ? theme.shape.radius.input
              : theme.shape.radius.control,
          backgroundColor: bare
            ? 'transparent'
            : theme.shape.cardBorder || focused
              ? c.surface
              : c.surfaceSunken,
          borderWidth: BORDER,
          borderColor:
            error || invalid
              ? c.warnText
              : listening
                ? c.listening
                : // In glass the caret alone says where one types (spec 0227).
                  composer || bare
                  ? 'transparent'
                  : focused
                    ? c.accent
                    : theme.shape.cardBorder
                      ? c.border
                      : 'transparent',
          // Spec 0069 (Gemini): the chat's field floats on a soft shadow instead of a line.
          ...(composer ? glass : {}),
          // REQ-022: the ring is the border and as much again outside it, so nothing moves.
          ...(listening && !error && !invalid
            ? {
                boxShadow: [`0px 0px 0px ${BORDER}px ${c.listening}`]
                  .concat(composer ? [String(glass.boxShadow)] : [])
                  .join(', '),
              }
            : {}),
        }}
      >
        {hasTop ? <View style={{ paddingHorizontal: 10, paddingBottom: 2 }}>{top}</View> : null}
        <FieldRow
          framed={framed}
          style={
            layout
              ? {
                  flexDirection: 'row',
                  alignItems: 'flex-end',
                  gap: COMPOSER.gap,
                  paddingLeft: layout.inset,
                  paddingRight: layout.inset,
                  paddingTop: hasTop ? 0 : layout.inset,
                  paddingBottom: layout.inset,
                }
              : {
                  flexDirection: 'row',
                  alignItems: grow ? 'flex-end' : props.multiline ? 'flex-start' : 'center',
                  gap: 6,
                  paddingLeft: left ? 12 : 14,
                  paddingRight: right ? 5 : 14,
                }
          }
        >
          {layout ? (
            <IconButtonSizeContext.Provider value={COMPOSER.button}>
              {left}
            </IconButtonSizeContext.Provider>
          ) : (
            left
          )}
          <TextInput
            autoCapitalize={autofill.autoCapitalize}
            // A composer corrects like a chat app; off for shorthand (the Mitschrift „Dips 3x12“,
            // which iOS made „Duos“, spec 0149).
            autoCorrect={autoCorrect ?? (composer ? true : search ? false : autofill.autoCorrect)}
            inputMode={autofill.inputMode}
            {...(composer
              ? {
                  spellCheck: autoCorrect ?? true,
                  textContentType: 'none' as const,
                  importantForAutofill: 'no' as const,
                }
              : {})}
            {...(search ? { spellCheck: autoCorrect ?? false } : {})}
            {...input}
            // No autofill from contacts on titles, amounts and notes (spec 0032, AC-010; 0033).
            autoComplete={autofill.autoComplete as TextInputProps['autoComplete']}
            autoFocus={autoFocus === true && !claimFocus}
            onSubmitEditing={enterSaves ? () => submitWindow() : input.onSubmitEditing}
            // A window that stays open (a field is missing) keeps the cursor in the field.
            blurOnSubmit={enterSaves || composer ? false : input.blurOnSubmit}
            {...(composer && !finePointer ? { returnKeyType: 'default' as const } : {})}
            {...(composer ? { onKeyPress: composerKeyPress } : {})}
            {...(grow
              ? {
                  numberOfLines: 1,
                  // The web measures itself (above).
                  ...(Platform.OS === 'web'
                    ? {}
                    : {
                        onContentSizeChange: (event: {
                          nativeEvent: { contentSize: { height: number } };
                        }) => setContentHeight(event.nativeEvent.contentSize.height),
                      }),
                }
              : {})}
            ref={mergeRefs(own, inputRef)}
            nativeID={autofill.id}
            aria-invalid={error || invalid ? true : undefined}
            aria-describedby={error || hint ? messageId : undefined}
            testID={testID}
            placeholder={props.placeholder === undefined ? undefined : words(props.placeholder)}
            accessibilityLabel={accessibleName === undefined ? undefined : words(accessibleName)}
            placeholderTextColor={placeholderColor}
            onFocus={(event) => {
              setFocused(true);
              onFocus?.(event);
            }}
            onBlur={(event) => {
              setFocused(false);
              onBlur?.(event);
            }}
            style={[
              textStyle,
              {
                flex: 1,
                // Spec 0091, U-24: narrower than the browser's own width for a field, so an icon
                // beside it is never squeezed when the × comes.
                minWidth: 0,
                color: c.text,
                paddingVertical: layout
                  ? layout.textPadding + room.y
                  : props.multiline
                    ? GROW_PADDING
                    : 0,
                ...(room.y || room.x
                  ? {
                      marginVertical: -room.y,
                      paddingHorizontal: room.x,
                      marginHorizontal: -room.x,
                    }
                  : {}),
                minHeight: grow
                  ? undefined
                  : fill
                    ? FILL_MIN_HEIGHT
                    : props.multiline
                      ? (textHeight ?? MULTILINE_HEIGHT)
                      : 46,
                ...(fill ? { alignSelf: 'stretch' } : {}),
                ...(pullable ? { resize: 'vertical' } : {}),
                height: grow ? grownHeight : undefined,
                // The browser's own focus outline would double the border.
                outlineStyle: 'none',
              } as object,
            ]}
          />
          {/* A growing field keeps its buttons centred on the last line. */}
          {layout ? (
            <IconButtonSizeContext.Provider value={COMPOSER.button}>
              {right}
            </IconButtonSizeContext.Provider>
          ) : grow && right ? (
            <View style={{ paddingBottom: 3 }}>{right}</View>
          ) : (
            right
          )}
        </FieldRow>
      </View>
      {error ? (
        // Read out as it appears (spec 0194, REQ-006).
        <View ref={errorRef} accessibilityRole="alert">
          <Text
            variant="small"
            color="warn"
            nativeID={messageId}
            testID={testID ? `${testID}-error` : undefined}
          >
            {error}
          </Text>
        </View>
      ) : hint ? (
        <Text variant="small" color="muted" nativeID={messageId}>
          {hint}
        </Text>
      ) : null}
    </View>
  );
}

/**
 * A compact field inside a row or a grid (spec 0161: a route's Notiz, the values of a run): plain
 * text or a number left-aligned, saved when the field is left (or with Enter), never while typing;
 * Escape (`onCancel`) drops what was typed. The text follows `value` whenever the field is not being
 * edited, so a refused entry shows the stored value again. Spec 0232: left by a press, it saves
 * with the click, so nothing moves under the finger; when the page goes with the field still open, it
 * hands over what is typed as `closing`: to be saved when it is a whole value, without a word if not.
 * So does a tap on a button that leaves the keyboard open.
 */
export function InlineField(props: {
  /** The stored value as text; empty for none. */
  value: string;
  /** The typed text on leaving the field; only called when it differs from `value`. */
  onCommit: (text: string, how?: FieldClosing) => void;
  /** Escape: nothing is saved; e.g. the row shows its text again. */
  onCancel?: () => void;
  /** Called after the field was left, saved or not. */
  onDone?: () => void;
  accessibilityLabel: string;
  keyboard?: 'text' | 'number' | 'decimal' | 'time';
  placeholder?: string;
  maxLength?: number;
  editable?: boolean;
  /** Bold digits for values, normal text for a note. */
  strong?: boolean;
  testID?: string;
}) {
  const theme = useTheme();
  const c = theme.colors;
  const placeholderColor = useColor('muted');
  const [serial] = useState(nextFieldSerial);
  const autofill = fieldAutofill({ serial });
  const own = useRef<ComponentRef<typeof TextInput> | null>(null);
  useLayoutEffect(() => {
    const node = own.current as unknown;
    if (Platform.OS === 'web' && node instanceof HTMLElement)
      node.setAttribute('name', autofill.name);
  }, [autofill.name]);
  const words = onAppleTouch() ? disguiseContactWords : unchanged;
  const [editing, setEditing] = useState<string>();
  const [focused, setFocused] = useState(false);
  // Escape blurs the field as well; the blur after it must not save.
  const cancelled = useRef(false);
  const keyboard = props.keyboard ?? 'text';
  // What was handed over as `closing`, and the value before it, for Escape after coming back.
  const closed = useRef<{ text: string; before: string } | undefined>(undefined);
  const callOff = useRef<() => void>(undefined);
  // Nothing typed since the last commit; `editing` only knows after the next render.
  const settled = useRef(true);
  const commit = () => {
    callOff.current = undefined;
    settled.current = true;
    if (!cancelled.current && editing !== undefined && editing.trim() !== props.value.trim()) {
      props.onCommit(editing);
    }
    cancelled.current = false;
    closed.current = undefined;
    setEditing(undefined);
  };
  useFieldClosing(own, (unloading) => {
    if (settled.current) return;
    callOff.current?.();
    const text = editing?.trim() ?? '';
    // An emptied field was about to be typed anew; what is stored stays.
    if (text === '' || text === props.value.trim() || text === closed.current?.text) return;
    closed.current = { text, before: closed.current?.before ?? props.value };
    props.onCommit(text, unloading ? { closing: true, unloading } : { closing: true });
  });
  const editable = props.editable !== false;
  return (
    <TextInput
      ref={own}
      testID={props.testID}
      autoComplete={autofill.autoComplete as TextInputProps['autoComplete']}
      value={editing ?? props.value}
      editable={editable}
      accessibilityLabel={words(props.accessibilityLabel)}
      placeholder={props.placeholder === undefined ? undefined : words(props.placeholder)}
      placeholderTextColor={placeholderColor}
      maxLength={props.maxLength}
      keyboardType={
        keyboard === 'decimal'
          ? 'decimal-pad'
          : keyboard === 'time'
            ? 'numbers-and-punctuation'
            : keyboard === 'number'
              ? 'number-pad'
              : 'default'
      }
      inputMode={keyboard === 'decimal' ? 'decimal' : keyboard === 'number' ? 'numeric' : 'text'}
      returnKeyType="done"
      onChangeText={(text) => {
        settled.current = false;
        setEditing(text);
      }}
      onKeyPress={(event) => {
        if (event.nativeEvent.key !== 'Escape') return;
        cancelled.current = true;
        settled.current = true;
        setEditing(undefined);
        const before = closed.current?.before;
        closed.current = undefined;
        if (before !== undefined && before !== props.value) {
          props.onCommit(before, { closing: true });
        }
        props.onCancel?.();
      }}
      onFocus={() => setFocused(true)}
      onBlur={() => {
        setFocused(false);
        callOff.current = afterPress(() => {
          commit();
          props.onDone?.();
        });
      }}
      onSubmitEditing={() => own.current?.blur()}
      style={[
        theme.type[props.strong ? 'bodyStrong' : 'body'],
        {
          minWidth: 0,
          width: '100%',
          height: 44,
          paddingHorizontal: 10,
          fontVariant: keyboard === 'text' ? undefined : ['tabular-nums'],
          color: c.text,
          backgroundColor: editable ? c.surfaceSunken : 'transparent',
          borderRadius: theme.shape.radius.control,
          borderWidth: 2,
          borderColor: focused ? c.accent : 'transparent',
          ...(Platform.OS === 'web' ? { outlineStyle: 'none' } : {}),
        } as object,
      ]}
    />
  );
}
