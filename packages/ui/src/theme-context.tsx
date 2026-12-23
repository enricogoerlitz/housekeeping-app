import { createContext, useContext, useMemo, useSyncExternalStore, type ReactNode } from 'react';
import { Platform, useWindowDimensions, type ViewStyle } from 'react-native';

import { PHONE_MAX_WIDTH } from './sheet-size';
import { getTheme, type ColorMode, type Theme, type ThemeId, type Tone } from './themes';

const ThemeContext = createContext<Theme>(getTheme('markthalle', 'light'));

export function ThemeProvider(props: { themeId: ThemeId; mode: ColorMode; children: ReactNode }) {
  const theme = useMemo(() => getTheme(props.themeId, props.mode), [props.themeId, props.mode]);
  return <ThemeContext.Provider value={theme}>{props.children}</ThemeContext.Provider>;
}

export function useTheme(): Theme {
  return useContext(ThemeContext);
}

/**
 * Text colours inherited from a coloured surface (a tone tile in the theme "Frisch").
 * Undefined = use the theme's normal text colours.
 */
export interface ToneColors {
  fg: string;
}
export const ToneContext = createContext<ToneColors | undefined>(undefined);

/** The area the current screen belongs to (spec 0005, D4). Set by `Screen`'s `tone`. */
export const AreaToneContext = createContext<Tone | undefined>(undefined);

/**
 * Colours of the screen's area when the theme paints areas ("Frisch"): `fill` and `onFill` for the
 * primary action, `line` under the active view tab. Light mode fills with the soft shade, dark mode
 * with the strong one, so the button stands out from the page either way. Undefined = accent.
 */
export function useAreaColors(): { fill: string; onFill: string; line: string } | undefined {
  const theme = useTheme();
  const tone = useContext(AreaToneContext);
  if (!theme.shape.areaTone || !tone) return undefined;
  const { bg, fg } = theme.colors.tones[tone];
  return theme.mode === 'dark'
    ? { fill: fg, onFill: bg, line: fg }
    : { fill: bg, onFill: fg, line: fg };
}

/**
 * The fill of a page: `bg`, and on the web a theme's sky over it (spec 0058, REQ-003). The sky
 * has the size of the window and hangs from its top, so a view lying over the page (the header on
 * phones) shows exactly the piece behind it; `top` = where the view starts below the page's top.
 */
export function pageFill(theme: Theme, height: number, top = 0): ViewStyle {
  const fill: ViewStyle = { backgroundColor: theme.colors.bg };
  if (theme.backdrop === undefined || Platform.OS !== 'web') return fill;
  return {
    ...fill,
    backgroundImage: theme.backdrop,
    backgroundSize: `100% ${height}px`,
    backgroundPosition: `0px ${-top}px`,
    backgroundRepeat: 'no-repeat',
  };
}

/** The corners of an icon bubble (spec 0058, REQ-004); undefined when the theme draws circles. */
export function bubbleCorners(theme: Theme): ViewStyle | undefined {
  const bubble = theme.shape.bubble;
  if (!bubble) return undefined;
  return {
    borderTopLeftRadius: bubble.topLeft,
    borderTopRightRadius: bubble.topRight,
    borderBottomRightRadius: bubble.bottomRight,
    borderBottomLeftRadius: bubble.bottomLeft,
  };
}

export type Breakpoint = 'phone' | 'tablet' | 'desktop';

/**
 * From this window width a list and the entry chosen in it stand side by side (spec 0197,
 * REQ-001): below it the room beside the sidebar is too narrow for two columns (an iPad upright,
 * half a laptop window), and an entry opens as on phones.
 */
const SPLIT_MIN_WIDTH = 900;

/**
 * Spec 0215, REQ-002 (D14-02): while a window is open the layout keeps the width class it had when
 * the window opened. Phone and wide pages are different trees; a window resized across the phone
 * width (half a laptop screen, an Android phone turned) drew its page anew, and what was typed in
 * the window was gone. The width class follows once the last window has gone.
 */
let heldWidth: number | undefined;
let holders = 0;
const holdListeners = new Set<() => void>();
const subscribeHold = (listener: () => void) => {
  holdListeners.add(listener);
  return () => holdListeners.delete(listener);
};
const heldSnapshot = () => heldWidth;

/** Holds the layout at `width` until the returned release is called (an open window). */
export function holdLayout(width: number): () => void {
  if (holders === 0) heldWidth = width;
  holders += 1;
  let released = false;
  return () => {
    if (released) return;
    released = true;
    holders -= 1;
    if (holders > 0) return;
    heldWidth = undefined;
    holdListeners.forEach((listener) => listener());
  };
}

/** Layout decisions come from the window width, never from the platform. */
export function useBreakpoint(): {
  width: number;
  height: number;
  bp: Breakpoint;
  isPhone: boolean;
  isWide: boolean;
  /** List and detail side by side ("Liste und Detail"). */
  split: boolean;
} {
  const { width, height } = useWindowDimensions();
  const held = useSyncExternalStore(subscribeHold, heldSnapshot, heldSnapshot);
  const layoutWidth = held ?? width;
  const bp: Breakpoint =
    layoutWidth < PHONE_MAX_WIDTH ? 'phone' : layoutWidth < 1100 ? 'tablet' : 'desktop';
  return {
    width,
    height,
    bp,
    isPhone: bp === 'phone',
    isWide: bp !== 'phone',
    split: layoutWidth >= SPLIT_MIN_WIDTH,
  };
}

/** Spacing scale in points. Use these instead of ad-hoc numbers. */
export const space = { xxs: 2, xs: 4, s: 8, m: 12, l: 16, xl: 20, xxl: 24, xxxl: 32 } as const;

/** The widest column of long text, about 60 to 80 characters a line (specs 0023, 0075). */
export const READING_WIDTH = 680;
