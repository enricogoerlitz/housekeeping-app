import {
  useCallback,
  useContext,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
  type Ref,
} from 'react';
import {
  Platform,
  Text as RNText,
  View,
  type HostInstance,
  type LayoutChangeEvent,
  type StyleProp,
  type TextStyle,
  type ViewStyle,
} from 'react-native';

import { icons, type IconName } from './icons';
import { ToneContext, useTheme } from './theme-context';
import type { TextVariant, Theme } from './themes';
import { cutStillNeeded, hyphenHang, wordOverflows } from './title-fit';

export type ColorToken =
  | 'text'
  | 'muted'
  | 'accent'
  | 'onAccent'
  | 'success'
  | 'onSuccess'
  | 'warn'
  | 'star'
  | 'due'
  /** An old value or a removed row in the Änderungsansicht (spec 0049). */
  | 'removed';

/** Resolves a colour token, honouring the text colour inherited from a tone tile. */
export function useColor(token: ColorToken | undefined, fallback: ColorToken = 'text'): string {
  const theme = useTheme();
  const tone = useContext(ToneContext);
  return resolveColor(theme, tone?.fg, token ?? fallback);
}

function resolveColor(theme: Theme, toneFg: string | undefined, token: ColorToken): string {
  const c = theme.colors;
  switch (token) {
    case 'text':
      return toneFg ?? c.text;
    case 'muted':
      // On a tone tile the tile's own foreground is the readable secondary colour; grey would wash out.
      return toneFg ?? c.textMuted;
    case 'accent':
      return toneFg ?? c.accent;
    case 'onAccent':
      return c.onAccent;
    case 'success':
      return c.success;
    case 'onSuccess':
      return c.onSuccess;
    case 'warn':
      return c.warnText;
    case 'removed':
      return c.removedText;
    case 'star':
      return c.star;
    case 'due':
      return c.due;
  }
}

/**
 * Titles break between words and at real hyphens only, never by the browser's automatic
 * hyphenation: "Halloumi-|Pfanne", not "Halloumi-Pfan-|ne" (spec 0057, REQ-004; replaces the
 * automatic hyphenation of spec 0031, REQ-033). Native apps break words themselves.
 */
export const TITLE_BREAK: TextStyle | null =
  Platform.OS === 'web' ? ({ hyphens: 'manual' } as unknown as TextStyle) : null;

/** The title roles (REQ-004). */
const TITLE_VARIANTS = new Set<TextVariant>(['caption', 'rowTitle', 'cardTitle']);

/** A word may overflow, so `wholeWords` can tell (web only). */
const KEEP_WORDS: TextStyle | null =
  Platform.OS === 'web'
    ? ({ overflowWrap: 'normal', wordWrap: 'normal' } as unknown as TextStyle)
    : null;

export interface TextProps {
  /** The text's element, e.g. to tell whether it is cut off (spec 0035, Tooltip). */
  ref?: Ref<HostInstance>;
  children?: ReactNode;
  variant?: TextVariant;
  color?: ColorToken;
  align?: 'left' | 'center' | 'right';
  numberOfLines?: number;
  strike?: boolean;
  style?: StyleProp<TextStyle>;
  testID?: string;
  /** Marks the text as a heading for screen readers. */
  heading?: boolean;
  /**
   * The heading's level (spec 0194, REQ-013, Y11-11); without it the variant decides: a page title
   * is 1, a section or window title 2, a row title 3.
   */
  level?: 1 | 2 | 3 | 4;
  /** The element's id, e.g. for a window's `aria-labelledby`. */
  nativeID?: string;
  selectable?: boolean;
  /**
   * For narrow cards (spec 0057, REQ-004): words are never cut inside; when one is wider than the
   * line, the title goes to one line ending in "…". Web only; native apps break words themselves.
   */
  wholeWords?: boolean;
  /**
   * With `wholeWords`, for narrow columns (review 0004, N-18): a hyphen at a line's end may stand
   * a little past the line, so "Kichererbsen-|Eintopf" breaks after its hyphen and never right
   * before it; only a word wider than that cuts the title.
   */
  hangingHyphens?: boolean;
}

const PAGE_TITLES = new Set<TextVariant>(['display', 'title']);
const SECTION_TITLES = new Set<TextVariant>(['heading', 'cardTitle', 'sectionLabel', 'groupLabel']);

/** The level a heading of this variant gets unless it names one (spec 0194, REQ-013). */
function headingLevel(variant: TextVariant | undefined): 1 | 2 | 3 {
  const shown = variant ?? 'body';
  return PAGE_TITLES.has(shown) ? 1 : SECTION_TITLES.has(shown) ? 2 : 3;
}

export function Text({ ref, ...props }: TextProps) {
  const theme = useTheme();
  const color = useColor(props.color);
  const variant = theme.type[props.variant ?? 'body'];
  const hang = props.hangingHyphens ? hyphenHang(variant.fontSize ?? 16) : 0;
  const fit = useWholeWords(props.wholeWords === true, props.children, hang + 1);
  const fitNode = fit?.node;
  const setRef = useCallback(
    (instance: HostInstance | null) => {
      fitNode?.(instance);
      if (typeof ref === 'function') ref(instance);
      else if (ref) ref.current = instance;
    },
    [fitNode, ref],
  );
  // The line keeps its width; the padding is the hyphen's room, the overflow clip leaves it seen.
  const hanging = fit && !fit.cut && hang > 0 ? { paddingRight: hang, marginRight: -hang } : null;
  return (
    <RNText
      ref={setRef}
      testID={props.testID}
      numberOfLines={fit?.cut ? 1 : props.numberOfLines}
      selectable={props.selectable}
      accessibilityRole={props.heading ? 'header' : undefined}
      aria-level={props.heading ? (props.level ?? headingLevel(props.variant)) : undefined}
      nativeID={props.nativeID}
      onLayout={fit?.onLayout}
      style={[
        variant,
        TITLE_VARIANTS.has(props.variant ?? 'body') ? TITLE_BREAK : null,
        fit && !fit.cut ? KEEP_WORDS : null,
        hanging,
        { color },
        props.align ? { textAlign: props.align } : null,
        props.strike ? { textDecorationLine: 'line-through' } : null,
        props.style,
      ]}
    >
      {props.children}
    </RNText>
  );
}

/**
 * `wholeWords`: after each layout the text tells whether a word overflows its box; then it is cut
 * to one line until its width or its text changes, so the answer never flips back and forth. The
 * width that counts is the one the cut text has: cutting can change the box's own width (a title
 * that sizes to its content), which must not undo the cut (spec 0073, AC-008).
 */
/**
 * Titles cut before, with the width of their cut box: a title that mounts again (after a tab or
 * day swipe) starts cut instead of showing two lines for a frame (spec 0070, AC-041).
 */
const cutTitles = new Map<string, number>();
const CUT_TITLES_KEPT = 500;

function rememberCut(text: string, width: number | undefined): void {
  if (width === undefined) {
    cutTitles.delete(text);
    return;
  }
  cutTitles.delete(text);
  cutTitles.set(text, width);
  if (cutTitles.size > CUT_TITLES_KEPT) {
    const oldest = cutTitles.keys().next().value;
    if (oldest !== undefined) cutTitles.delete(oldest);
  }
}

let measureCanvas: { getContext: (kind: '2d') => CanvasRenderingContext2D | null } | undefined;

/** Measures text in the font of `node` with a canvas; undefined where there is none (tests). */
function textMeasurer(node: unknown): ((piece: string) => number) | undefined {
  if (typeof window === 'undefined' || typeof getComputedStyle !== 'function') return undefined;
  if (!(node instanceof Element) || typeof OffscreenCanvas === 'undefined') return undefined;
  measureCanvas ??= new OffscreenCanvas(1, 1) as unknown as typeof measureCanvas;
  const context = measureCanvas?.getContext('2d');
  if (!context) return undefined;
  const style = getComputedStyle(node);
  context.font = `${style.fontStyle} ${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
  return (piece) => context.measureText(piece).width;
}

function useWholeWords(
  enabled: boolean,
  children: ReactNode,
  slack: number,
):
  | {
      cut: boolean;
      onLayout: (event: LayoutChangeEvent) => void;
      node: (instance: HostInstance | null) => void;
    }
  | undefined {
  const text = typeof children === 'string' || typeof children === 'number' ? String(children) : '';
  const [cutAt, setCutAt] = useState<{ text: string; width?: number } | undefined>(() => {
    const width = enabled ? cutTitles.get(text) : undefined;
    return width === undefined ? undefined : { text, width };
  });
  const element = useRef<unknown>(null);
  const [node] = useState(() => (instance: HostInstance | null) => {
    element.current = instance;
  });
  const active = enabled && Platform.OS === 'web';
  const cut = cutAt !== undefined && cutAt.text === text;
  // Spec 0082, AC-003: a title that mounts (the neighbouring day beside a swipe, the day it
  // brings) or gets a new text is measured before the browser paints it; the layout event comes
  // a frame or two later, so it would show two lines first and then one with "…".
  useLayoutEffect(() => {
    if (!active || cut) return;
    if (wordOverflows(element.current as { scrollWidth?: number; clientWidth?: number }, slack))
      setCutAt({ text });
  }, [active, cut, text, slack]);
  if (!active) return undefined;
  return {
    cut,
    node,
    onLayout: (event) => {
      const width = event.nativeEvent.layout.width;
      if (cut) {
        // The first layout of the cut text gives its width; only a later change measures again.
        if (cutAt.width === undefined) {
          setCutAt({ text, width });
          rememberCut(text, width);
        } else if (width !== cutAt.width) {
          // Spec 0070, AC-051: measured with the canvas, a title stays cut while the window is
          // dragged as long as a word is still too wide; only without the canvas it measures by
          // showing it whole again.
          const node = (event.nativeEvent as { target?: unknown }).target;
          const measure = textMeasurer(node);
          if (measure && cutStillNeeded(text, width, measure, slack)) {
            setCutAt({ text, width });
            rememberCut(text, width);
          } else {
            setCutAt(undefined);
            rememberCut(text, undefined);
          }
        }
        return;
      }
      // On the web the layout event carries the text's element.
      const node = (event.nativeEvent as { target?: unknown }).target;
      if (wordOverflows(node as { scrollWidth?: number; clientWidth?: number } | null, slack))
        setCutAt({ text });
    },
  };
}

export interface IconProps {
  name: IconName;
  size?: number;
  color?: ColorToken;
  /** Fills the shape with the stroke colour (used for rating stars). */
  filled?: boolean;
  testID?: string;
}

export function Icon(props: IconProps) {
  const theme = useTheme();
  const color = useColor(props.color);
  const Glyph = icons[props.name];
  return (
    <Glyph
      testID={props.testID}
      size={props.size ?? 22}
      color={color}
      strokeWidth={theme.shape.stroke}
      fill={props.filled ? color : 'none'}
      // Spec 0194, REQ-008 (Y11-09): a symbol is decoration; the control around it has the name.
      aria-hidden
    />
  );
}

export interface SurfaceProps {
  children?: ReactNode;
  /** Inner padding in points; default 14. Pass 0 for edge-to-edge content. */
  padding?: number;
  radius?: number;
  sunken?: boolean;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

/**
 * A card on the page background. Resets inherited tone colours, so text on it uses the normal
 * text colours again even inside a coloured tile.
 */
export function Surface(props: SurfaceProps) {
  const theme = useTheme();
  return (
    <ToneContext.Provider value={undefined}>
      <View
        testID={props.testID}
        style={[
          {
            backgroundColor: props.sunken ? theme.colors.surfaceSunken : theme.colors.surface,
            borderRadius: props.radius ?? theme.shape.radius.card,
            padding: props.padding ?? 14,
          },
          theme.shape.cardBorder && !props.sunken
            ? { borderWidth: 1, borderColor: theme.colors.border }
            : null,
          props.style,
        ]}
      >
        {props.children}
      </View>
    </ToneContext.Provider>
  );
}

export function Divider(props: { inset?: number }) {
  const theme = useTheme();
  return (
    <View
      style={{ height: 1, backgroundColor: theme.colors.border, marginLeft: props.inset ?? 0 }}
    />
  );
}

/** Horizontal layout helper. */
export function Row(props: {
  children?: ReactNode;
  gap?: number;
  align?: ViewStyle['alignItems'];
  justify?: ViewStyle['justifyContent'];
  wrap?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <View
      style={[
        {
          flexDirection: 'row',
          alignItems: props.align ?? 'center',
          justifyContent: props.justify,
          gap: props.gap ?? 8,
          flexWrap: props.wrap ? 'wrap' : 'nowrap',
        },
        props.style,
      ]}
    >
      {props.children}
    </View>
  );
}

/** Vertical layout helper. */
export function Stack(props: { children?: ReactNode; gap?: number; style?: StyleProp<ViewStyle> }) {
  return <View style={[{ gap: props.gap ?? 8 }, props.style]}>{props.children}</View>;
}
