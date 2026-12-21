import { createContext, useContext } from 'react';

/**
 * A quick view shown in a window that has its own ✕ (the agent's window on phones, spec 0167,
 * F-05): the view leaves out its own ✕, a second one beside the window's.
 */
export const ClosedByWindow = createContext(false);

export function useClosedByWindow(): boolean {
  return useContext(ClosedByWindow);
}
