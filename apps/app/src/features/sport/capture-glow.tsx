import { useTheme } from '@housekeeping/ui';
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
/** The iPhone keyboard sinks in about 125 ms after „Eintragen“, the page follows a frame later. */
const KEYBOARD_GONE_MS = 300;

interface Glow {
  /** The sets the last „Eintragen“ filled or added. */
  ids: ReadonlySet<string>;
  /** Counts each „Eintragen“, so the same set lights up again. */
  round: number;
  light: (ids: readonly string[]) => void;
}

const GlowContext = createContext<Glow>({ ids: new Set(), round: 0, light: () => undefined });

/** Around the page of a training: the Mitschrift lights up the rows it wrote. */
export function CaptureGlowProvider(props: { children: ReactNode }) {
  const [state, setState] = useState<{ ids: ReadonlySet<string>; round: number }>({
    ids: new Set(),
    round: 0,
  });
  const light = useCallback((ids: readonly string[]) => {
    setState((before) => ({ ids: new Set(ids), round: before.round + 1 }));
  }, []);
  const value = useMemo(() => ({ ...state, light }), [state, light]);
  return <GlowContext.Provider value={value}>{props.children}</GlowContext.Provider>;
}

/** For the Mitschrift: lights up these sets. */
export function useLightSets(): (ids: readonly string[]) => void {
  return useContext(GlowContext).light;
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
  // height back, put the scroll where it was (simulator, 11.12.).
  useEffect(() => {
    if (!props.first || Platform.OS !== 'web') return undefined;
    const timer = setTimeout(() => {
      const node = ref.current as unknown;
      if (node instanceof HTMLElement) {
        node.scrollIntoView({ block: 'nearest', behavior: reduced ? 'auto' : 'smooth' });
      }
    }, KEYBOARD_GONE_MS);
    return () => clearTimeout(timer);
  }, [props.first, reduced]);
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
