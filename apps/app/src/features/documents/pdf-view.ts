// Spec 0238, REQ-002: the rules of the PDF viewer, without React or pdf.js.

/** The widest a page gets on a big window, CSS px. */
export const MAX_COLUMN = 900;
/** A few hundred bytes can claim billions of pages, and each costs memory before one is drawn. */
export const MAX_PAGES = 2000;
const MAX_ZOOM = 4;
export const DOUBLE_TAP_ZOOM = 2.5;
/** iOS draws nothing on a canvas with a larger area or a longer side. */
export const MAX_CANVAS_PIXELS = 4096 * 4096;
const MAX_CANVAS_SIDE = 16384;
const GAP = 12;

export interface PdfLayout {
  width: number;
  height: number;
  pages: { top: number; height: number }[];
}

/**
 * The column of pages at zoom 1, each as wide as the column. `ratios`: height by width of each
 * page; `bottom`: room below the last page (the home indicator).
 */
export function layoutPages(ratios: readonly number[], viewWidth: number, bottom = 0): PdfLayout {
  const wide = viewWidth > MAX_COLUMN;
  const width = wide ? MAX_COLUMN : viewWidth;
  let top = wide ? GAP : 0;
  const pages = ratios.map((ratio) => {
    const page = { top, height: width * ratio };
    top += page.height + GAP;
    return page;
  });
  return { width, height: top - (wide ? 0 : GAP) + bottom, pages };
}

/** The pixels of a page's canvas: as sharp as the screen, unless that is more than iOS draws. */
export function canvasSize(width: number, height: number, pixelRatio: number) {
  const scale = Math.min(
    pixelRatio,
    Math.sqrt(MAX_CANVAS_PIXELS / (width * height)),
    MAX_CANVAS_SIDE / Math.max(width, height),
  );
  return {
    width: Math.max(1, Math.floor(width * scale)),
    height: Math.max(1, Math.floor(height * scale)),
  };
}

export interface ShownPages {
  first: number;
  last: number;
  current: number;
}

/**
 * The pages to keep drawn (seen, or up to one window away) and the one the counter names, as
 * indexes. `top` and `viewHeight` are measured in the layout's zoom 1.
 */
export function pagesAt(layout: PdfLayout, top: number, viewHeight: number): ShownPages {
  const lastIndex = layout.pages.length - 1;
  const pageAt = (y: number) => {
    const below = layout.pages.findIndex((page) => page.top > y);
    return Math.max(0, below < 0 ? lastIndex : below - 1);
  };
  const atEnd = top > 0 && top + viewHeight >= layout.height - 1;
  return {
    first: pageAt(top - viewHeight),
    last: pageAt(top + 2 * viewHeight),
    current: atEnd ? lastIndex : pageAt(top + viewHeight / 2),
  };
}

export function clampZoom(zoom: number): number {
  return Math.min(MAX_ZOOM, Math.max(1, zoom));
}

/** Where a column narrower than the window starts, so it stands in its middle. */
export function centred(view: number, size: number): number {
  return Math.max(0, (view - size) / 2);
}

/**
 * One axis of a zoom around a finger. The page was laid out at zoom `from` and scrolled to
 * `scroll` as the finger gripped it at `grip` (px in the window); now the finger is at `finger`,
 * the zoom is `to` and the area stands at `scrolled`. `scroll` is where it must stand once laid
 * out at `to`, `shift` moves the column there meanwhile (scaled by to / from from its corner).
 */
export function zoomAxis(axis: {
  view: number;
  size: number;
  from: number;
  to: number;
  scroll: number;
  grip: number;
  finger: number;
  scrolled: number;
}): { scroll: number; shift: number } {
  const { view, size, from, to } = axis;
  const before = centred(view, size * from);
  const after = centred(view, size * to);
  const point = (axis.scroll + axis.grip - before) / from;
  const most = Math.max(0, size * to - view);
  const scroll = Math.min(most, Math.max(0, point * to + after - axis.finger));
  return { scroll, shift: after - scroll + axis.scrolled - before };
}

/** What to say about a PDF that pdf.js cannot open. */
export function pdfProblem(error: unknown, shares: boolean): { title: string; text: string } {
  const way = `Mit „${shares ? 'Teilen' : 'Herunterladen'}“ kannst du sie in einer anderen App öffnen.`;
  const locked = (error as { name?: string } | undefined)?.name === 'PasswordException';
  return locked
    ? { title: 'Diese PDF ist mit einem Passwort geschützt.', text: way }
    : {
        title: 'Diese PDF lässt sich nicht anzeigen.',
        text: `Vielleicht ist die Datei beschädigt. ${way}`,
      };
}

/** The name in the header: without „.pdf“. */
export function pdfTitle(name: string): string {
  return name.replace(/\.pdf$/i, '').trim() || 'Dokument';
}

export function pdfFileName(name: string): string {
  return `${pdfTitle(name).replace(/[\u0000-\u001f\\/:*?"<>|]/g, '-')}.pdf`;
}

/**
 * How pdf.js opens a file. Everything it may need more comes from `base` on our own origin, and
 * only when a PDF needs it. No WebAssembly (the CSP allows none): scans in JPEG 2000 and JBIG2 are
 * decoded by its plain JavaScript instead. pdf.js 6 has no `eval` any more.
 */
export function pdfOptions(base: string) {
  return {
    cMapUrl: `${base}cmaps/`,
    standardFontDataUrl: `${base}standard_fonts/`,
    wasmUrl: `${base}wasm/`,
    useWasm: false,
    enableXfa: false,
    // Pixels of one picture; an A4 scan at 600 dpi has 35 million. pdf.js leaves out larger ones.
    maxImageSize: 50_000_000,
  };
}
