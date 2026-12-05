// Natively a header part over the page needs no help: the app ships as a web app only (PWA); the
// web build hands drags on the header to the page (header-scroll.web.ts, spec 0092, REQ-002).

export function forwardHeaderScroll(_source: unknown): () => void {
  return () => undefined;
}

export function useHeaderScroll(_enabled: boolean): ((node: unknown) => void) | undefined {
  return undefined;
}
