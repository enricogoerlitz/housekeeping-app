import { useEffect, useEffectEvent, useRef } from 'react';
import { View, type HostInstance } from 'react-native';

import { useTheme } from './theme-context';

/** The width of the panel between its own least and what the main column needs at least. */
export function clampPanel(
  width: number,
  total: number,
  limits: { minMain: number; minPanel: number },
): number {
  if (total <= 0) return width;
  const max = Math.max(limits.minPanel, total - limits.minMain);
  return Math.round(Math.min(max, Math.max(limits.minPanel, width)));
}

const KEY_STEP = 20;
/** Room for the pointer on both sides of the line. */
const GRIP = 12;

export interface SplitHandleProps {
  /** The panel to the right of the handle. */
  width: number;
  min: number;
  max: number;
  label: string;
  /** While it is dragged. */
  onChange: (width: number) => void;
  /** Let go, or moved by a key: the width to keep. */
  onDone: (width: number) => void;
  /** A double click. */
  onReset: () => void;
  testID?: string;
}

/**
 * The line between two columns that changes their widths (spec 0075, REQ-016): dragged with the
 * pointer, with ← and →, back to the usual width by a double click. The owner clamps the width.
 * Web only; elsewhere it is a line.
 */
export function SplitHandle(props: SplitHandleProps) {
  const theme = useTheme();
  const node = useRef<HostInstance>(null);
  const start = useEffectEvent(() => props.width);
  const change = useEffectEvent((width: number) => props.onChange(width));
  const done = useEffectEvent((width: number) => props.onDone(width));
  const reset = useEffectEvent(() => props.onReset());
  useEffect(() => {
    const element = node.current as unknown;
    if (typeof document === 'undefined' || !(element instanceof HTMLElement)) return;
    let drag: { x: number; width: number; now: number } | undefined;
    const onDown = (event: PointerEvent) => {
      // No text is marked on the way.
      event.preventDefault();
      element.setPointerCapture?.(event.pointerId);
      drag = { x: event.clientX, width: start(), now: start() };
    };
    const onMove = (event: PointerEvent) => {
      if (!drag) return;
      drag.now = drag.width + drag.x - event.clientX;
      change(drag.now);
    };
    const onUp = () => {
      const last = drag;
      drag = undefined;
      if (last && last.now !== last.width) done(last.now);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
      event.preventDefault();
      done(start() + (event.key === 'ArrowLeft' ? KEY_STEP : -KEY_STEP));
    };
    const onDouble = () => reset();
    element.addEventListener('pointerdown', onDown);
    element.addEventListener('pointermove', onMove);
    element.addEventListener('pointerup', onUp);
    element.addEventListener('pointercancel', onUp);
    element.addEventListener('keydown', onKey);
    element.addEventListener('dblclick', onDouble);
    return () => {
      element.removeEventListener('pointerdown', onDown);
      element.removeEventListener('pointermove', onMove);
      element.removeEventListener('pointerup', onUp);
      element.removeEventListener('pointercancel', onUp);
      element.removeEventListener('keydown', onKey);
      element.removeEventListener('dblclick', onDouble);
    };
  }, []);
  return (
    <View
      ref={node}
      testID={props.testID}
      role="separator"
      aria-label={props.label}
      aria-orientation="vertical"
      aria-valuenow={props.width}
      aria-valuemin={props.min}
      aria-valuemax={props.max}
      tabIndex={0}
      style={
        {
          width: GRIP,
          marginHorizontal: -GRIP / 2,
          zIndex: 3,
          alignItems: 'center',
          justifyContent: 'center',
          cursor: 'col-resize',
          touchAction: 'none',
        } as object
      }
    >
      <View
        style={{
          position: 'absolute',
          top: 0,
          bottom: 0,
          width: 1,
          backgroundColor: theme.colors.border,
        }}
      />
      <View
        style={{ width: 4, height: 36, borderRadius: 2, backgroundColor: theme.colors.textMuted }}
      />
    </View>
  );
}
