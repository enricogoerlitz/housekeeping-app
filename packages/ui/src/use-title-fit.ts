import { useLayoutEffect, useRef, useState, type RefObject } from 'react';
import type { HostInstance, LayoutChangeEvent } from 'react-native';

import { domTextWidth, fittedFontSize, naturalTitleWidth, titleOnOwnLine } from './title-fit';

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
  onRow: Handler;
  titleRef: RefObject<HostInstance | null>;
  onTitle: Handler;
  onAction: (index: number) => Handler;
} {
  const titleRef = useRef<HostInstance>(null);
  const [sizes, setSizes] = useState(() => ({
    row: 0,
    title: 0,
    actions: Array.from({ length: layout.actions }, () => 0),
  }));
  const width = (event: LayoutChangeEvent) => Math.ceil(event.nativeEvent.layout.width);
  const fits = titleOnOwnLine({
    ...sizes,
    padding: layout.padding,
    gap: layout.gap,
    centred: layout.centred,
  });
  const [kept, setKept] = useState<{ key: string | undefined; below: boolean }>({
    key: layout.keepBelow,
    below: false,
  });
  if (kept.key !== layout.keepBelow) setKept({ key: layout.keepBelow, below: false });
  else if (layout.keepBelow !== undefined && fits && !kept.below)
    setKept({ key: layout.keepBelow, below: true });
  const ownLine =
    fits || (layout.keepBelow !== undefined && kept.key === layout.keepBelow && kept.below);
  return {
    ownLine,
    onRow: (event) => {
      const row = width(event);
      setSizes((current) => (current.row === row ? current : { ...current, row }));
    },
    titleRef,
    onTitle: () => {
      const node = titleRef.current as unknown as { scrollWidth?: number } | null;
      const title = naturalTitleWidth(
        node ? { scrollWidth: node.scrollWidth, textWidth: () => domTextWidth(node) } : null,
      );
      setSizes((current) => (current.title === title ? current : { ...current, title }));
    },
    onAction: (index) => (event) => {
      const action = width(event);
      setSizes((current) =>
        current.actions[index] === action
          ? current
          : {
              ...current,
              actions: current.actions.map((old, at) => (at === index ? action : old)),
            },
      );
    },
  };
}
