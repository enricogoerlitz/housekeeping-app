import { useCallback, useLayoutEffect, useRef } from 'react';

// Spec 0190 (A11-01, D11-01): the browser's Back closes the top layer over the page first – a
// window, menu, question, photo or the edit mode of a page – the way Escape closes it. Each layer
// says here that it is open, with its way of Escape; the app gives it an entry in the browser
// history and calls `back` when a Back leaves that entry (apps/app `url-state.ts`).

export interface BackLayer {
  readonly id: number;
  /** What Escape does: close, or ask first ("Änderungen verwerfen?"). */
  back: () => void;
}

export interface BackLayerChange {
  kind: 'open' | 'close';
  layer: BackLayer;
}

const layers: BackLayer[] = [];
const listeners = new Set<(change: BackLayerChange) => void>();
let nextId = 1;

/** The open layers, the top one last. */
export function openBackLayers(): readonly BackLayer[] {
  return layers;
}

/** Hears every layer opening and closing, in that order. */
export function subscribeBackLayers(listener: (change: BackLayerChange) => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function tell(change: BackLayerChange) {
  for (const listener of [...listeners]) listener(change);
}

/**
 * Makes the caller a layer while `active`: a Back closes it with `back` before anything below
 * (Escape's way, e.g. `onClose`, which asks "Änderungen verwerfen?" where something was typed).
 * Returns whether it is the top layer now: a layer handling Escape itself leaves it to one above.
 */
export function useBackLayer(active: boolean, back: () => void): () => boolean {
  const latest = useRef(back);
  const own = useRef<BackLayer | undefined>(undefined);
  useLayoutEffect(() => {
    latest.current = back;
  });
  // Before the paint, and closed in the same commit as a layer opening after it: the history
  // then takes the closing first (a menu entry that opens a window).
  useLayoutEffect(() => {
    if (!active) return undefined;
    const layer: BackLayer = { id: nextId++, back: () => latest.current() };
    own.current = layer;
    layers.push(layer);
    tell({ kind: 'open', layer });
    return () => {
      const at = layers.indexOf(layer);
      if (at >= 0) layers.splice(at, 1);
      own.current = undefined;
      tell({ kind: 'close', layer });
    };
  }, [active]);
  return useCallback(() => own.current !== undefined && layers.at(-1) === own.current, []);
}
