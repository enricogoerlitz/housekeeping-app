import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { Platform, View, type HostInstance } from 'react-native';

import { useFinePointer } from './pointer';
import { Text } from './primitives';
import { useTheme } from './theme-context';
import { TopLayer } from './top-layer';
import { isTruncated, tooltipPosition, type Rect } from './tooltip-position';

/** How long the mouse rests on a cut off text before its tooltip shows (spec 0035, AC-011). */
export const TOOLTIP_DELAY = 500;

/** The widest a tooltip gets before its text wraps. */
const MAX_WIDTH = 320;

interface Measurable {
  scrollWidth: number;
  clientWidth: number;
  scrollHeight: number;
  clientHeight: number;
  getBoundingClientRect: () => { left: number; top: number; width: number; height: number };
}

export interface Tooltip {
  /** On the text that may be cut off. */
  onTarget: ((node: HostInstance | null) => void) | undefined;
  /** On the element the mouse rests on. Empty with a finger and on native (AC-013). */
  hoverProps: {
    onPointerEnter?: () => void;
    onPointerLeave?: () => void;
    onPointerDown?: () => void;
  };
  /** Rendered anywhere beside the element; it stands in the top layer. */
  tooltip: ReactNode;
  hide: () => void;
}

/**
 * A designed tooltip instead of the browser's (spec 0035, REQ-005): with a mouse or a trackpad,
 * when the pointer rests `TOOLTIP_DELAY` ms on an element whose text is cut off (or `always`), `text` shows in a
 * small raised box above it (below it at the window's top). Leaving or pressing hides it. Never
 * with a finger, never on native: there the line opens with a tap.
 */
export function useTooltip(
  text: string | undefined,
  testID?: string,
  /** Shows also when nothing is cut off, e.g. a line with a Notiz (spec 0071, AC-008). */
  always = false,
  /** Shown under the text, e.g. a Notiz rendered from Markdown (spec 0096, REQ-003). */
  extra?: ReactNode,
): Tooltip {
  const fine = useFinePointer();
  const enabled = fine && Platform.OS === 'web' && text !== undefined;
  // State, not refs: the hook's handlers and node are read while rendering the line.
  const [target, setTargetNode] = useState<Measurable | null>(null);
  const [resting, setResting] = useState(false);
  const [anchor, setAnchor] = useState<Rect | null>(null);
  const hide = useCallback(() => {
    setResting(false);
    setAnchor(null);
  }, []);
  const rest = useCallback(() => setResting(true), []);
  const onTarget = useCallback((node: HostInstance | null) => {
    setTargetNode(node as unknown as Measurable | null);
  }, []);
  useEffect(() => {
    if (!enabled || !resting || !target) return;
    const timer = setTimeout(() => {
      if (!always && !isTruncated(target)) return;
      const box = target.getBoundingClientRect();
      setAnchor({ x: box.left, y: box.top, width: box.width, height: box.height });
    }, TOOLTIP_DELAY);
    return () => clearTimeout(timer);
  }, [enabled, resting, target, always]);
  // Spec 0208, REQ-010 (Y13-04, WCAG 1.4.13): Escape hides it without the mouse moving; it comes
  // again only when the mouse leaves and rests anew. Captured first, so this Escape closes nothing
  // behind it (a view on the right, a window).
  const shown = enabled && anchor !== null;
  useEffect(() => {
    if (!shown || typeof window === 'undefined') return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      hide();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [shown, hide]);
  return {
    // Without a mouse nothing is measured, so the line renders once as before.
    onTarget: enabled ? onTarget : undefined,
    hoverProps: enabled ? { onPointerEnter: rest, onPointerLeave: hide, onPointerDown: hide } : {},
    hide,
    tooltip:
      enabled && anchor ? (
        <TooltipBox
          text={text}
          extra={extra}
          anchor={anchor}
          testID={testID === undefined ? undefined : `${testID}-tooltip`}
        />
      ) : null,
  };
}

/** How long the name of a held control stays after the finger went. */
const NAME_LINGERS = 900;

/**
 * Spec 0227: the name of a control that shows only its icon. A held finger shows it above the
 * control (`show`, on a long press) until shortly after it lets go (`release`); a resting mouse
 * shows it as any tooltip. Screen readers have the control's own name.
 */
export function useNameTooltip(name: string, testID?: string) {
  const { onTarget: onHoverTarget, hoverProps, tooltip } = useTooltip(name, testID, true);
  // State, not refs: `onTarget` is handed on while rendering.
  const [node, setNode] = useState<Measurable | null>(null);
  const [anchor, setAnchor] = useState<Rect | null>(null);
  const [released, setReleased] = useState(false);
  useEffect(() => {
    if (!released) return undefined;
    const timer = setTimeout(() => {
      setAnchor(null);
      setReleased(false);
    }, NAME_LINGERS);
    return () => clearTimeout(timer);
  }, [released]);
  const onTarget = useCallback(
    (next: HostInstance | null) => {
      setNode(next as unknown as Measurable | null);
      onHoverTarget?.(next);
    },
    [onHoverTarget],
  );
  return {
    onTarget,
    hoverProps,
    show: () => {
      const box = node?.getBoundingClientRect();
      if (!box) return;
      setReleased(false);
      setAnchor({ x: box.left, y: box.top, width: box.width, height: box.height });
    },
    release: () => {
      if (anchor) setReleased(true);
    },
    tooltip: anchor ? (
      <TooltipBox text={name} anchor={anchor} testID={testID && `${testID}-name`} centered />
    ) : (
      tooltip
    ),
  };
}

function TooltipBox(props: {
  text: string;
  extra?: ReactNode;
  anchor: Rect;
  testID?: string;
  centered?: boolean;
}) {
  const theme = useTheme();
  const c = theme.colors;
  const [place, setPlace] = useState<{ left: number; top: number } | null>(null);
  const { anchor, centered } = props;
  // Measured once it is in the page, then moved to its place (above, or below at the top).
  const measure = useCallback(
    (node: HostInstance | null) => {
      const size = (node as unknown as Measurable | null)?.getBoundingClientRect();
      if (!size) return;
      setPlace(
        tooltipPosition(
          anchor,
          { width: size.width, height: size.height },
          { width: globalThis.innerWidth ?? 0, height: globalThis.innerHeight ?? 0 },
          centered,
        ),
      );
    },
    [anchor, centered],
  );
  return (
    <TopLayer>
      <View
        ref={measure}
        role="tooltip"
        pointerEvents="none"
        testID={props.testID}
        style={{
          // `fixed` is web only; the tooltip exists only there.
          position: 'fixed' as 'absolute',
          // Measured first at the window's corner, at its natural width, then shown at its place.
          left: place?.left ?? 0,
          top: place?.top ?? 0,
          opacity: place ? 1 : 0,
          // Above an open window (react-native-web's Modal: 9999), like a toast.
          zIndex: 10000,
          maxWidth: MAX_WIDTH,
          paddingVertical: 6,
          paddingHorizontal: 10,
          borderRadius: theme.shape.radius.control,
          borderWidth: 1,
          borderColor: c.border,
          backgroundColor: c.surfaceRaised,
          boxShadow: c.shadowRaised,
        }}
      >
        <Text variant="small">{props.text}</Text>
        {props.extra}
      </View>
    </TopLayer>
  );
}
