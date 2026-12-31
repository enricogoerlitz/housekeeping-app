import { useLayoutEffect, useRef, type ReactNode } from 'react';
import { Modal, View, type HostInstance } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useBackLayer } from './back-layer';
import { IconButton } from './controls';
import { ARRIVE_CURVE, glide } from './glide';
import { Text } from './primitives';
import { useTheme } from './theme-context';

/** As `PhotoViewer` (spec 0090, REQ-006): it fades by drawn frames. */
const FADE_MS = 200;

/**
 * A document on the whole screen (spec 0238, REQ-002): a bar with its title, its actions and ✕,
 * the content below it. ✕, Escape and the browser's Back close it alone; a window it was opened
 * from stands there as before. `onClose` comes once it has faded out. Photos: `PhotoViewer`.
 */
export function ViewerFrame(props: {
  title: string;
  /** Short, beside the title, e.g. "1 / 3". */
  detail?: string;
  /** Buttons before ✕. */
  actions?: ReactNode;
  /** Accessible name of ✕, e.g. "Schließen". */
  closeLabel: string;
  onClose: () => void;
  children: ReactNode;
  /** ✕ gets `${testID}-close`. */
  testID?: string;
}) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const { onClose } = props;
  const frame = useRef<HostInstance>(null);
  const leaving = useRef<(() => void) | undefined>(undefined);
  const paint = (opacity: number) => {
    const node = frame.current as unknown;
    if (typeof HTMLElement !== 'undefined' && node instanceof HTMLElement) {
      node.style.opacity = String(opacity);
    }
  };
  const close = () => {
    leaving.current ??= glide({
      duration: FADE_MS,
      onFrame: (share) => paint(1 - share),
      onDone: onClose,
    });
  };
  useLayoutEffect(() => {
    paint(0);
    const stop = glide({ duration: FADE_MS, easing: ARRIVE_CURVE, onFrame: paint });
    return () => {
      stop();
      leaving.current?.();
    };
  }, []);
  useBackLayer(true, close);
  return (
    <Modal
      visible
      transparent
      animationType="none"
      onRequestClose={close}
      statusBarTranslucent
      aria-label={props.title}
    >
      <View
        ref={frame}
        testID={props.testID}
        style={{ flex: 1, backgroundColor: theme.colors.surfaceSunken }}
      >
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            gap: 4,
            paddingTop: insets.top + 6,
            paddingBottom: 6,
            paddingLeft: insets.left + 16,
            paddingRight: insets.right + 8,
            backgroundColor: theme.colors.surface,
            borderBottomWidth: 1,
            borderBottomColor: theme.colors.border,
          }}
        >
          <Text variant="bodyStrong" numberOfLines={1} heading style={{ flex: 1 }}>
            {props.title}
          </Text>
          {props.detail ? (
            <Text variant="small" color="muted" style={{ paddingHorizontal: 8 }}>
              {props.detail}
            </Text>
          ) : null}
          {props.actions}
          <IconButton
            icon="x"
            label={props.closeLabel}
            size={44}
            onPress={close}
            testID={props.testID ? `${props.testID}-close` : undefined}
          />
        </View>
        <View style={{ flex: 1 }}>{props.children}</View>
      </View>
    </Modal>
  );
}
