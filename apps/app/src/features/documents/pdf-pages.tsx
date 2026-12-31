import type { PDFPageProxy } from 'pdfjs-dist';
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from 'react';
import { flushSync } from 'react-dom';
import { useReducedMotion } from 'react-native-reanimated';

import { PdfPage } from './pdf-page';
import { centred, layoutPages, pagesAt, type ShownPages } from './pdf-view';
import { attachZoom, type PdfZoom } from './pdf-zoom';

const ZOOM_STEP = 1.5;

/** The pages below each other in a scroll area that zooms (AC-007). */
export function PdfPages(props: {
  pages: readonly (PDFPageProxy | undefined)[];
  /** Height by width of each page. */
  ratios: readonly number[];
  /** Room below the last page. */
  bottom: number;
  /** Takes the focus as it opens, so the arrow keys scroll. */
  autoFocus: boolean;
  zoomRef: RefObject<PdfZoom | null>;
  onCurrent: (index: number) => void;
}) {
  const { ratios, bottom, autoFocus, zoomRef, onCurrent } = props;
  const area = useRef<HTMLDivElement>(null);
  const column = useRef<HTMLDivElement>(null);
  const reduced = useReducedMotion();
  const [view, setView] = useState({ width: 0, height: 0 });
  const [zoom, setZoom] = useState(1);
  const [shown, setShown] = useState<ShownPages>({ first: 0, last: 0, current: 0 });
  const layout = useMemo(
    () => layoutPages(ratios, view.width, bottom),
    [ratios, view.width, bottom],
  );
  const latest = useRef({ layout, zoom });
  useLayoutEffect(() => {
    latest.current = { layout, zoom };
  }, [layout, zoom]);

  useLayoutEffect(() => {
    const node = area.current;
    if (!node) return undefined;
    const measure = () => setView({ width: node.clientWidth, height: node.clientHeight });
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  // Turned or resized, the same place of the document stays in the window.
  const share = useRef(0);
  useLayoutEffect(() => {
    if (area.current) area.current.scrollTop = share.current * area.current.scrollHeight;
  }, [layout]);

  const look = () => {
    const node = area.current;
    if (!node || view.width === 0) return;
    share.current = node.scrollTop / node.scrollHeight;
    const above = centred(view.height, layout.height * zoom);
    const next = pagesAt(layout, (node.scrollTop - above) / zoom, view.height / zoom);
    setShown((now) =>
      now.first === next.first && now.last === next.last && now.current === next.current
        ? now
        : next,
    );
  };

  useLayoutEffect(look, [layout, view, zoom]);
  useEffect(() => onCurrent(shown.current), [onCurrent, shown]);

  useEffect(() => {
    if (!area.current || !column.current) return undefined;
    const control = attachZoom({
      area: area.current,
      column: column.current,
      state: () => latest.current,
      commit: (next) => flushSync(() => setZoom(next)),
      reduced,
    });
    zoomRef.current = control;
    return () => {
      zoomRef.current = null;
      control.detach();
    };
  }, [reduced, zoomRef]);

  useEffect(() => {
    if (autoFocus) area.current?.focus({ preventScroll: true });
  }, [autoFocus]);

  const width = layout.width * zoom;
  const height = layout.height * zoom;
  return (
    <div
      ref={area}
      tabIndex={0}
      role="region"
      aria-label="Seiten"
      data-testid="pdf-pages"
      onScroll={look}
      onKeyDown={(event) => {
        if (event.metaKey || event.ctrlKey || event.altKey) return;
        if (event.key === '+' || event.key === '=') zoomRef.current?.step(ZOOM_STEP);
        else if (event.key === '-') zoomRef.current?.step(1 / ZOOM_STEP);
      }}
      style={{
        position: 'absolute',
        inset: 0,
        overflow: 'auto',
        overscrollBehavior: 'contain',
        // The browser scrolls; two fingers and a double tap are left to us.
        touchAction: 'pan-x pan-y',
        outline: 'none',
      }}
    >
      <div
        style={{
          position: 'relative',
          overflow: 'hidden',
          width: Math.max(view.width, width),
          height: Math.max(view.height, height),
        }}
      >
        <div
          ref={column}
          style={{
            position: 'absolute',
            left: centred(view.width, width),
            top: centred(view.height, height),
            width,
            height,
            transformOrigin: '0 0',
          }}
        >
          {layout.pages.map((page, index) => (
            <PdfPage
              key={index}
              page={props.pages[index]}
              label={`Seite ${index + 1} von ${layout.pages.length}`}
              near={view.width > 0 && index >= shown.first && index <= shown.last}
              top={page.top * zoom}
              width={width}
              height={page.height * zoom}
            />
          ))}
        </div>
      </div>
    </div>
  );
}

export { ZOOM_STEP };
