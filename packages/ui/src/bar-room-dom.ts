/**
 * Spec 0227: how much of the bottom of a scroll area lies under the floating tab bar: the bar's
 * room at the end of its content (`BarEnd`); 0 while a keyboard has taken the bar away.
 */
export function barRoomIn(area: unknown): number {
  if (typeof HTMLElement === 'undefined' || !(area instanceof HTMLElement)) return 0;
  return area.querySelector<HTMLElement>('[data-bar-room="end"]')?.offsetHeight ?? 0;
}
