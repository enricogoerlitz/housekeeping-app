import { revealInScrollParent, useKeyboard, useTheme } from '@housekeeping/ui';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { Platform, type HostInstance } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withTiming,
} from 'react-native-reanimated';

/** How long a row the Mitschrift wrote stays lit, then how long it fades (spec 0149, REQ-002). */
const GLOW_HOLD_MS = 500;
const GLOW_FADE_MS = 1300;
// Lit, not shouting: the lime of a full accentSoft would swallow the values of the row.
const GLOW_START = 0.7;
/**
 * Spec 0154, AC-020 (R-32): a lit row counts as seen between the page's head and the Mitschrift
 * with its toast at the bottom; else the page brings it to the middle.
 */
const SEEN_TOP = 110;
const SEEN_BOTTOM = 170;

interface Glow {
  /** The sets the last „Eintragen“ filled or added. */
  ids: ReadonlySet<string>;
  /** Counts each „Eintragen“, so the same set lights up again. */
  round: number;
  light: (ids: readonly string[]) => void;
  /** Spec 0154, AC-019: a field with a value read unsure registers here while it is marked. */
  unsureField: (key: string, node: unknown) => void;
  /** Brings the first marked field of these sets into sight and puts the cursor in it. */
  checkUnsure: (ids: readonly string[]) => void;
}

const GlowContext = createContext<Glow>({
  ids: new Set(),
  round: 0,
  light: () => undefined,
  unsureField: () => undefined,
  checkUnsure: () => undefined,
});

/** Around the page of a training: the Mitschrift lights up the rows it wrote. */
export function CaptureGlowProvider(props: { children: ReactNode }) {
  const [state, setState] = useState<{ ids: ReadonlySet<string>; round: number }>({
    ids: new Set(),
    round: 0,
  });
  const light = useCallback((ids: readonly string[]) => {
    setState((before) => ({ ids: new Set(ids), round: before.round + 1 }));
  }, []);
  const fields = useRef(new Map<string, unknown>());
  // By „<set id>:<field>“, so a set with two marked values keeps both.
  const unsureField = useCallback((key: string, node: unknown) => {
    if (node) fields.current.set(key, node);
    else fields.current.delete(key);
  }, []);
  const checkUnsure = useCallback((ids: readonly string[]) => {
    const entries = [...fields.current];
    const node = ids
      .flatMap((id) => entries.filter(([key]) => key.startsWith(`${id}:`)))
      .map(([, field]) => field)[0];
    if (!(node instanceof HTMLElement)) return;
    // Spec 0170, REQ-009 (F-07): only its own scroll area moves, never the page behind it.
    revealInScrollParent(node, { align: 'start' });
    node.focus({ preventScroll: true });
  }, []);
  const value = useMemo(
    () => ({ ...state, light, unsureField, checkUnsure }),
    [state, light, unsureField, checkUnsure],
  );
  return <GlowContext.Provider value={value}>{props.children}</GlowContext.Provider>;
}

/** For the Mitschrift: lights up these sets. */
export function useLightSets(): (ids: readonly string[]) => void {
  return useContext(GlowContext).light;
}

/** For the Mitschrift's toast: „1 Wert prüfen“ (spec 0154, AC-019). */
export function useCheckUnsure(): (ids: readonly string[]) => void {
  return useContext(GlowContext).checkUnsure;
}

/** For a field of the set table: registers it while its value is marked unsure. */
export function useUnsureField(): (key: string, node: unknown) => void {
  return useContext(GlowContext).unsureField;
}

/**
 * Put first into the row of a set: lights it up briefly after „Eintragen“ wrote it (spec 0149,
 * REQ-002). The first lit row of a round comes into view.
 */
export function SetGlow(props: { setId: string }) {
  const glow = useContext(GlowContext);
  const lit = glow.ids.has(props.setId);
  if (!lit) return null;
  const first = glow.ids.values().next().value === props.setId;
  return <GlowLayer key={glow.round} first={first} />;
}

function GlowLayer(props: { first: boolean }) {
  const theme = useTheme();
  const reduced = useReducedMotion();
  const opacity = useSharedValue(GLOW_START);
  const [done, setDone] = useState(false);
  const ref = useRef<HostInstance>(null);
  // The first new row comes into view once the keyboard has gone: Safari, giving the page its
  // height back, put the scroll where it was (simulator, 11.12.). Spec 0170, REQ-009 (F-07): when
  // the keyboard engine says it is gone, not after a guessed time, and only in the page's own
  // scroll area.
  const keyboardOpen = useKeyboard().open;
  const revealed = useRef(false);
  useEffect(() => {
    if (!props.first || Platform.OS !== 'web' || keyboardOpen || revealed.current) return;
    revealed.current = true;
    const node = ref.current as unknown;
    if (!(node instanceof HTMLElement)) return;
    // Spec 0154, AC-020 (R-32): seen between the head and the toast at the bottom, it stays.
    const box = node.getBoundingClientRect();
    if (box.top >= SEEN_TOP && box.bottom <= window.innerHeight - SEEN_BOTTOM) return;
    revealInScrollParent(node, { align: 'start', smooth: !reduced });
  }, [props.first, reduced, keyboardOpen]);
  useEffect(() => {
    // Reduced motion: lit, then gone without a fade.
    if (reduced) {
      const timer = setTimeout(() => setDone(true), GLOW_HOLD_MS + GLOW_FADE_MS);
      return () => clearTimeout(timer);
    }
    opacity.set(withDelay(GLOW_HOLD_MS, withTiming(0, { duration: GLOW_FADE_MS })));
    const timer = setTimeout(() => setDone(true), GLOW_HOLD_MS + GLOW_FADE_MS + 50);
    return () => clearTimeout(timer);
  }, [opacity, reduced]);
  const style = useAnimatedStyle(() => ({ opacity: opacity.get() }));
  if (done) return null;
  return (
    <Animated.View
      ref={ref}
      pointerEvents="none"
      testID="set-glow"
      style={[
        {
          position: 'absolute',
          top: 0,
          bottom: 0,
          left: -6,
          right: -6,
          borderRadius: theme.shape.radius.control,
          backgroundColor: theme.colors.accentSoft,
        },
        style,
      ]}
    />
  );
}
