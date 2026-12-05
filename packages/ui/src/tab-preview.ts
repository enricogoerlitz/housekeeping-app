import { createContext, useContext } from 'react';

/**
 * Where the content of a page with chrome on phones starts (spec 0034, REQ-007): below the
 * narrow bar (`top`) and, inside the scroll area, below header, tabs and toolbar (`inset`).
 */
export interface TabPreviewFrame {
  top: number;
  inset: number;
  /**
   * Spec 0087: the page's search and filter row swipes with it. Where it stands at the top of the
   * page and how high it is; the neighbour draws its own row there instead.
   */
  toolbar?: { top: number; height: number };
  /** The neighbour's own row was measured: the page that arrives for it starts with its height. */
  onToolbar?: (height: number) => void;
  /** Spec 0089: the neighbour's list starts at `y`, its remembered place; the page arrives there. */
  onStart?: (y: number) => void;
}

/**
 * Set around the neighbour tab drawn beside the content during a tab swipe. A Screen inside
 * draws only its content (and its own row with `toolbar`), in the frame of the page it stands
 * beside; nothing in it is touched.
 */
export const TabPreviewContext = createContext<TabPreviewFrame | undefined>(undefined);

/** Whether this is the picture of a neighbour tab during a swipe, not the page itself. */
export function useTabPreview(): boolean {
  return useContext(TabPreviewContext) !== undefined;
}
