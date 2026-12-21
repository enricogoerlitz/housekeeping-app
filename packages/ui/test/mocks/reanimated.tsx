// Stand-in for react-native-reanimated in the component tests (jsdom, react-native-web): no UI
// thread, so shared values are plain objects, animated styles are computed on render and every
// animation jumps to its end and reports it finished. Components keep their structure and roles.
import { createElement, forwardRef, useState, type ComponentType, type ReactNode } from 'react';
import { FlatList, Image, ScrollView, Text, View } from 'react-native';

type Props = Record<string, unknown>;

const ANIMATION_PROPS = ['entering', 'exiting', 'layout'];

function createAnimatedComponent<P extends object>(component: ComponentType<P>) {
  return forwardRef<unknown, Props>(function Animated(props, ref) {
    const rest: Props = { ...props };
    for (const name of ANIMATION_PROPS) delete rest[name];
    return createElement(component as ComponentType<Props>, { ...rest, ref });
  });
}

const Animated = {
  View: createAnimatedComponent(View),
  Text: createAnimatedComponent(Text),
  ScrollView: createAnimatedComponent(ScrollView),
  FlatList: createAnimatedComponent(FlatList),
  Image: createAnimatedComponent(Image),
  createAnimatedComponent,
};
export default Animated;

export interface SharedValue<T> {
  value: T;
  get: () => T;
  set: (value: T | ((current: T) => T)) => void;
}

/**
 * With `sharedLog.on` every value a shared value is set to is kept in `sharedLog.values`: where an
 * animation starts, which the end it jumps to hides.
 */
export const sharedLog: { on: boolean; values: unknown[] } = { on: false, values: [] };

export function makeShared<T>(initial: T): SharedValue<T> {
  const shared: SharedValue<T> = {
    value: initial,
    get: () => shared.value,
    // Like Reanimated: a function is an updater of the current value.
    set: (value) => {
      shared.value =
        typeof value === 'function' ? (value as (current: T) => T)(shared.value) : value;
      if (sharedLog.on) sharedLog.values.push(shared.value);
    },
  };
  return shared;
}

export function useSharedValue<T>(initial: T): SharedValue<T> {
  const [shared] = useState(() => makeShared(initial));
  return shared;
}

export function useAnimatedStyle<T>(updater: () => T): T {
  return updater();
}

/** Animations jump to their end here, so nothing is ever on its way to react to. */
export function useAnimatedReaction(): void {}

type Handler = (event: unknown) => void;
export function useAnimatedScrollHandler(
  handlers: Handler | { onScroll?: Handler },
): (event: { nativeEvent: unknown }) => void {
  return (event) => {
    const onScroll = typeof handlers === 'function' ? handlers : handlers.onScroll;
    onScroll?.(event.nativeEvent);
  };
}

type Done = ((finished?: boolean) => void) | undefined;
/**
 * With `heldAnimations.on` an animation still jumps to its end but reports it only on
 * `finishAnimations()`, or as not finished on `cancelAnimation`: a test can act while one runs.
 */
export const heldAnimations: { on: boolean; pending: Done[] } = { on: false, pending: [] };
function ended(done: Done): void {
  if (heldAnimations.on) heldAnimations.pending.push(done);
  else done?.(true);
}
/** Reports every held animation as finished. */
export function finishAnimations(): void {
  for (const done of heldAnimations.pending.splice(0)) done?.(true);
}
export function withTiming<T>(value: T, _config?: unknown, done?: Done): T {
  ended(done);
  return value;
}
export function withSpring<T>(value: T, _config?: unknown, done?: Done): T {
  ended(done);
  return value;
}
export function cancelAnimation(): void {
  for (const done of heldAnimations.pending.splice(0)) done?.(false);
}
/** A repeat ends where its animation ends: the mock jumps there. */
export function withRepeat<T>(value: T): T {
  return value;
}
export function useReducedMotion(): boolean {
  return reducedMotion.value;
}
/** Tests switch "reduce motion" with `reducedMotion.value = true`. */
export const reducedMotion = { value: false };

export const ReduceMotion = { System: 'system', Always: 'always', Never: 'never' } as const;

const identity = (t: number) => t;
const easingFactory = () => identity;
export const Easing = {
  linear: identity,
  ease: identity,
  quad: identity,
  cubic: identity,
  bezier: easingFactory,
  in: easingFactory,
  out: easingFactory,
  inOut: easingFactory,
};

/**
 * Layout animations: builders whose every method returns the builder. As in Reanimated, a method
 * called on the class (`FadeOut.duration(…)`) makes a new instance; `reduceMotion` is kept as
 * `reduceMotionV`, which the web reads when a component leaves.
 */
function builder(root = true): object {
  const state: { reduceMotionV?: unknown } = {};
  const target: object = new Proxy(state, {
    get: (_target, name) => {
      if (name === 'then') return undefined;
      if (name === 'reduceMotionV') return state.reduceMotionV;
      return (value?: unknown) => {
        const next = root ? (builder(false) as { reduceMotionV?: unknown }) : state;
        if (name === 'reduceMotion') next.reduceMotionV = value;
        return root ? next : target;
      };
    },
  });
  return target;
}
export const FadeIn = builder();
export const FadeOut = builder();
export const LinearTransition = builder();

/** Layout animation settings: the stand-in has no layout animations, so it only passes through. */
export function LayoutAnimationConfig(props: { children?: ReactNode }): ReactNode {
  return props.children;
}
