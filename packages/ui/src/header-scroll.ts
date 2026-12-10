// Natively a header part over the page needs no help: the app ships as a web app only (PWA); the
// web build hands drags on the header to the page (header-scroll.web.ts, spec 0092, REQ-002).

export interface HeaderPull {
  move: (px: number) => void;
  release: () => void;
}

export function forwardHeaderScroll(_source: unknown, _pull?: HeaderPull): () => void {
  return () => undefined;
}

export function useHeaderScroll(
  _enabled: boolean,
  _pull?: HeaderPull,
): ((node: unknown) => void) | undefined {
  return undefined;
}

export function pageScrollOf(
  _source: unknown,
): { end: number; scrollTo: (y: number, reduced: boolean) => void } | undefined {
  return undefined;
}

export function fingersDown(): boolean {
  return false;
}

export function watchFingers(_lifted: () => void): () => void {
  return () => undefined;
}
