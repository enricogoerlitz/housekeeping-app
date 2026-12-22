import { useLayoutEffect, useRef, useState, type RefObject } from 'react';
import type { HostInstance, LayoutChangeEvent } from 'react-native';

import {
  domTextWidth,
  fittedFontSize,
  naturalTitleWidth,
  titleBalance,
  titleOnOwnLine,
} from './title-fit';

type Handler = (event: LayoutChangeEvent) => void;

/**
 * A one-line title that shrinks to its column instead of being cut (web; elsewhere it keeps its
 * size). Measured and set on the node before the paint, so nothing is seen to change.
 */
export function useShrinkingTitle(size: number | undefined): {
  ref: RefObject<HostInstance | null>;
  onRoom: Handler;
} {
  const ref = useRef<HostInstance>(null);
  const [room, setRoom] = useState(0);
  useLayoutEffect(() => {
    const node = ref.current as unknown as {
      style?: { fontSize: string };
      parentElement?: { getBoundingClientRect: () => { width: number } } | null;
    } | null;
    if (size === undefined || !node?.style) return;
    node.style.fontSize = `${size}px`;
    // The room as laid out now, not as last reported: a title switched with its bar (the editor's
    // buttons) fits in the same frame instead of one later (spec 0088, N-15).
    const parent = node.parentElement?.getBoundingClientRect().width;
    const now = parent ? Math.floor(parent) : room;
    node.style.fontSize = `${fittedFontSize({ size, room: now, text: domTextWidth(node) })}px`;
  });
  return { ref, onRoom: (event) => setRoom(Math.floor(event.nativeEvent.layout.width)) };
}

/**
 * Measures a bar (its row, its actions and the title's natural width) and says whether the
 * title goes on a line of its own (`titleOnOwnLine`). The actions keep their size and the title
 * its natural width either way, so the answer never flips back and forth. The natural width of a
 * cut title is known on the web only (the DOM node's scrollWidth); elsewhere it stays in the row.
 * With `keepBelow`, a title once put on its own line stays there until `keepBelow` changes (a
 * new step, a new title): a window's head does not jump back up when its action gets shorter
 * while it is open (spec 0167, TF-14).
 */
export function useTitleFit(layout: {
  padding: number;
  gap: number;
  actions: number;
  centred?: boolean;
  keepBelow?: string;
}): {
  ownLine: boolean;
  /**
   * With `centred`, the padding on each side of the title's box that moves the title to the
   * middle of the row as far as it stays whole (spec 0183, REQ-007).
   */
  balance: { left: number; right: number };
  onRow: Handler;
  titleRef: RefObject<HostInstance | null>;
  onTitle: Handler;
  onAction: (index: number) => Handler;
} {
  const titleRef = useRef<HostInstance>(null);
  // `key`: the `keepBelow` the sizes were last measured for (spec 0180, F8-11).
  const [sizes, setSizes] = useState(() => ({
    row: 0,
    title: 0,
    actions: Array.from({ length: layout.actions }, () => 0),
    key: layout.keepBelow,
  }));
  const key = layout.keepBelow;
  const width = (event: LayoutChangeEvent) => Math.ceil(event.nativeEvent.layout.width);
  const fits = titleOnOwnLine({ ...sizes, padding: layout.padding, gap: layout.gap });
  const balance = layout.centred
    ? titleBalance({ ...sizes, padding: layout.padding, gap: layout.gap })
    : { left: 0, right: 0 };
  const [kept, setKept] = useState<{ key: string | undefined; below: boolean }>({
    key: layout.keepBelow,
    below: false,
  });
  // Spec 0180, REQ-010 (F8-11): only sizes measured for this title keep it below; back from a
  // step ("Zusammenführen mit …" › "Zurück"), the step's long title held the head on two lines.
  if (kept.key !== layout.keepBelow) setKept({ key: layout.keepBelow, below: false });
  else if (layout.keepBelow !== undefined && fits && !kept.below && sizes.key === key)
    setKept({ key: layout.keepBelow, below: true });
  const ownLine =
    fits || (layout.keepBelow !== undefined && kept.key === layout.keepBelow && kept.below);
  return {
    ownLine,
    balance,
    onRow: (event) => {
      const row = width(event);
      setSizes((current) =>
        current.row === row && current.key === key ? current : { ...current, row, key },
      );
    },
    titleRef,
    onTitle: () => {
      const node = titleRef.current as unknown as { scrollWidth?: number } | null;
      const title = naturalTitleWidth(
        node ? { scrollWidth: node.scrollWidth, textWidth: () => domTextWidth(node) } : null,
      );
      setSizes((current) =>
        current.title === title && current.key === key ? current : { ...current, title, key },
      );
    },
    onAction: (index) => (event) => {
      const action = width(event);
      setSizes((current) =>
        current.actions[index] === action && current.key === key
          ? current
          : {
              ...current,
              key,
              actions: current.actions.map((old, at) => (at === index ? action : old)),
            },
      );
    },
  };
}
