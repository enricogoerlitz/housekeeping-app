import { Image, type ImageSource } from 'expo-image';
import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { Modal, PanResponder, View, useWindowDimensions, type HostInstance } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useBackLayer } from './back-layer';
import { IconButton } from './controls';
import { PhotoCollage } from './display';
import { MediaGallery } from './media-gallery';
import { ARRIVE_CURVE, cubicBezier, glide } from './glide';
import { closesViewer, viewerClosingLook, viewerDrag } from './photo-viewer-gesture';
import { dragAway } from './sheet-drag';
import { ThemeProvider, useTheme } from './theme-context';
import { getTheme } from './themes';

export interface PhotoViewerProps {
  /** The photos; one fills the screen, several show as their collage. */
  sources: readonly (ImageSource | number)[];
  /** Describes the photo. */
  alt?: string;
  /** Accessible name of ✕, e.g. "Schließen". */
  closeLabel: string;
  onClose: () => void;
  /**
   * Pages to swipe through instead of `sources` (spec 0056, REQ-003): a recipe's photo and its
   * videos, in the order of its gallery. The photo page is a `ViewerPhoto`.
   */
  pages?: {
    content: readonly ReactNode[];
    /** The page it opens on. */
    initialIndex?: number;
    /** Accessible names from the feature: the arrows and "2 von 3". */
    labels: { previous: string; next: string; position: (page: number, count: number) => string };
    onIndexChange?: (index: number) => void;
  };
  /** Parts get `${testID}-close`, the pages `${testID}-pages`. */
  testID?: string;
}

/** A photo (several: their collage) filling the viewer; never takes the drag itself. */
export function ViewerPhoto(props: { sources: readonly (ImageSource | number)[]; alt?: string }) {
  const [only] = props.sources;
  return (
    // On the web an image would be dragged instead of the viewer.
    <View pointerEvents="none" style={{ flex: 1, justifyContent: 'center' }}>
      {props.sources.length > 1 ? (
        <PhotoCollage sources={props.sources} aspectRatio={4 / 3} radius={0} alt={props.alt} />
      ) : only !== undefined ? (
        <Image
          source={only}
          contentFit="contain"
          accessibilityLabel={props.alt}
          accessible={!!props.alt}
          style={{ width: '100%', height: '100%' }}
        />
      ) : null}
    </View>
  );
}

const SPRING_BACK = { damping: 22, stiffness: 260 };

function isVertical(gesture: { dx: number; dy: number }): boolean {
  return Math.abs(gesture.dy) > 8 && Math.abs(gesture.dy) > Math.abs(gesture.dx);
}
// Spec 0090, REQ-006: the viewer fades in and out over 200 ms of frames; dragged down, the stage
// grows see-through with the way, gone at FADE_SHARE of the height.
const FADE_MS = 200;
/** Closing takes a little longer: the photo goes first, then the stage (N-19). */
const CLOSE_MS = 260;
const FADE_SHARE = 0.8;

/**
 * A photo on the whole screen (spec 0036, REQ-009): ✕, Escape (onRequestClose) or a swipe down
 * close it; the photo follows the finger and springs back when the swipe was too short. It always
 * stands in the dark mode of the theme: a near-black stage and a light ✕, also in light mode.
 * With `pages` it swipes sideways through them like the gallery does (spec 0056, REQ-003): dots,
 * with a mouse arrows at the sides, ← and →. It fades in and out, and its stage grows see-through
 * as the photo is pulled down (spec 0090, REQ-006).
 */
export function PhotoViewer(props: PhotoViewerProps) {
  const { id } = useTheme();
  const stage = getTheme(id, 'dark');
  const insets = useSafeAreaInsets();
  const windowHeight = useWindowDimensions().height;
  const reduced = useReducedMotion();
  const offset = useSharedValue(0);
  const height = useSharedValue(0);
  const screenHeight = () => height.get() || windowHeight || 1;
  // Written straight to the elements: a drag moves them without a render.
  const photoLayer = useRef<HostInstance>(null);
  const closeLayer = useRef<HostInstance>(null);
  const backdrop = useRef<HostInstance>(null);
  // appear: fading in; leave: share of the closing (N-19); pulled: how far the photo is dragged.
  const look = useRef({ appear: 0, leave: 0, pulled: 0 });
  const paint = (next: { appear?: number; leave?: number; pulled?: number }) => {
    Object.assign(look.current, next);
    const { appear, leave: leaving, pulled } = look.current;
    const closing = viewerClosingLook(leaving);
    if (typeof HTMLElement === 'undefined') return;
    const set = (ref: { current: unknown }, opacity: number) => {
      const node = ref.current;
      if (node instanceof HTMLElement) node.style.opacity = String(opacity);
    };
    set(photoLayer, appear * closing.photo);
    set(closeLayer, appear * closing.photo);
    set(backdrop, appear * closing.stage * Math.max(0, 1 - pulled / (screenHeight() * FADE_SHARE)));
  };
  const { onClose } = props;
  const leaving = useRef<(() => void) | null>(null);
  const leave = (velocity = 0) => {
    if (leaving.current) return;
    const pulled = look.current.pulled;
    const fly = !reduced && pulled > 0;
    const to = screenHeight();
    const away = dragAway({ remaining: to - pulled, velocity });
    const easing = fly ? cubicBezier(away.x1, away.y1, 0.6, 1) : undefined;
    leaving.current = glide({
      duration: fly ? away.duration : CLOSE_MS,
      easing: (t) => t,
      onFrame: (t) => {
        if (fly && easing) {
          const at = pulled + (to - pulled) * easing(t);
          offset.set(at);
          paint({ leave: t, pulled: at });
        } else {
          paint({ leave: t });
        }
      },
      onDone: onClose,
    });
  };
  useLayoutEffect(() => {
    paint({ appear: 0 });
    const stop = glide({
      duration: FADE_MS,
      easing: ARRIVE_CURVE,
      onFrame: (share) => paint({ appear: share }),
    });
    return () => {
      stop();
      leaving.current?.();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- fades in once, as it opens
  }, []);
  // Spec 0190, REQ-001: the browser's Back closes the photo first, like Escape.
  useBackLayer(true, () => leave());
  // The handlers are created once; they reach the latest `leave` through this.
  const release = useRef(leave);
  useLayoutEffect(() => {
    release.current = leave;
  });
  // eslint-disable-next-line react-hooks/refs -- the refs are read on touches, never in render
  const [responder] = useState(() =>
    PanResponder.create({
      onMoveShouldSetPanResponderCapture: (_event, gesture) => isVertical(gesture),
      onMoveShouldSetPanResponder: (_event, gesture) => isVertical(gesture),
      onPanResponderTerminationRequest: () => false,
      onPanResponderMove: (_event, gesture) => {
        const at = viewerDrag(gesture.dy);
        offset.set(at);
        paint({ pulled: Math.max(0, at) });
      },
      onPanResponderRelease: (_event, gesture) => {
        if (closesViewer(gesture, screenHeight())) {
          release.current(gesture.vy);
          return;
        }
        offset.set(withSpring(0, SPRING_BACK));
        paint({ pulled: 0 });
      },
      onPanResponderTerminate: () => {
        offset.set(withSpring(0, SPRING_BACK));
        paint({ pulled: 0 });
      },
    }),
  );
  const photoStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: offset.get() }],
    opacity: 1 - Math.min(0.6, Math.max(0, offset.get()) / (height.get() || 1)),
  }));
  return (
    <Modal
      visible
      transparent
      animationType="none"
      onRequestClose={() => leave()}
      statusBarTranslucent
    >
      <ThemeProvider themeId={id} mode="dark">
        <View
          testID={props.testID}
          accessibilityViewIsModal
          onLayout={(event) => height.set(event.nativeEvent.layout.height)}
          style={{ flex: 1 }}
        >
          <View
            ref={backdrop}
            testID={props.testID ? `${props.testID}-backdrop` : undefined}
            pointerEvents="none"
            style={{
              position: 'absolute',
              top: 0,
              right: 0,
              bottom: 0,
              left: 0,
              backgroundColor: stage.colors.bg,
            }}
          />
          <View ref={photoLayer} style={{ flex: 1 }}>
            <Animated.View
              {...responder.panHandlers}
              style={[
                {
                  flex: 1,
                  justifyContent: 'center',
                  paddingTop: insets.top,
                  paddingBottom: insets.bottom,
                },
                photoStyle,
              ]}
            >
              {props.pages ? (
                <MediaGallery
                  labels={props.pages.labels}
                  initialIndex={props.pages.initialIndex}
                  onIndexChange={props.pages.onIndexChange}
                  autoFocus
                  testID={props.testID ? `${props.testID}-pages` : undefined}
                >
                  {props.pages.content}
                </MediaGallery>
              ) : (
                <ViewerPhoto sources={props.sources} alt={props.alt} />
              )}
            </Animated.View>
          </View>
          <View
            ref={closeLayer}
            style={{ position: 'absolute', top: insets.top + 8, right: insets.right + 8 }}
          >
            <IconButton
              icon="x"
              label={props.closeLabel}
              variant="soft"
              size={44}
              onPress={() => leave()}
              testID={props.testID ? `${props.testID}-close` : undefined}
            />
          </View>
        </View>
      </ThemeProvider>
    </Modal>
  );
}
