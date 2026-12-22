// Times the window, the keyboard engine and the keyboard proxy share (spec 0167, D-04): kept in one
// place so the copies in `keyboard.web.ts` cannot drift from the window's own.

/** A window slides in over this time (spec 0029, REQ-001). */
export const SHEET_OPEN_MS = 250;

/** How long a tap's keyboard waits for its window (spec 0033, decision 10). */
export const HANDOVER_MS = 1500;
