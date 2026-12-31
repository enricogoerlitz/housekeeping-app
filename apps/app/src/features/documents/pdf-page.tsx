import { Text } from '@housekeeping/ui';
import type { PDFPageProxy } from 'pdfjs-dist';
import { useEffect, useRef, useState } from 'react';

import { canvasSize } from './pdf-view';

/** Gives the memory back at once: iOS counts a canvas until it is collected. */
function drop(canvas: HTMLCanvasElement) {
  canvas.width = 0;
  canvas.height = 0;
  canvas.remove();
}

/**
 * One page, drawn while `near` the visible part in the pixels of the screen. Drawn anew after a
 * zoom, the old picture stays, stretched, until the sharp one is ready.
 */
export function PdfPage(props: {
  /** Missing where pdf.js could not read the page. */
  page: PDFPageProxy | undefined;
  label: string;
  near: boolean;
  /** Place and size in the column, CSS px. */
  top: number;
  width: number;
  height: number;
}) {
  const { page, near, width, height } = props;
  const holder = useRef<HTMLDivElement>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!page || !near) return undefined;
    const canvas = document.createElement('canvas');
    Object.assign(canvas, canvasSize(width, height, window.devicePixelRatio));
    Object.assign(canvas.style, { display: 'block', width: '100%', height: '100%' });
    const scale = canvas.width / page.getViewport({ scale: 1 }).width;
    const task = page.render({ canvas, viewport: page.getViewport({ scale }) });
    task.promise.then(
      () => {
        const old = holder.current?.querySelector('canvas');
        if (old) drop(old);
        holder.current?.append(canvas);
      },
      (error: unknown) => {
        drop(canvas);
        if ((error as Error).name !== 'RenderingCancelledException') setFailed(true);
      },
    );
    return () => task.cancel();
  }, [page, near, width, height]);

  useEffect(() => {
    const node = holder.current;
    if (!page || !near || !node) return undefined;
    return () => {
      for (const canvas of node.querySelectorAll('canvas')) drop(canvas);
      page.cleanup();
    };
  }, [page, near]);

  return (
    <div
      role="img"
      aria-label={props.label}
      style={{
        position: 'absolute',
        top: props.top,
        left: 0,
        width,
        height,
        // AC-012: paper, not a theme colour; a QR code needs it white in the dark mode too.
        backgroundColor: 'white',
      }}
    >
      <div ref={holder} style={{ height: '100%' }} />
      {failed || !page ? (
        <div style={{ position: 'absolute', top: 24, left: 24, right: 24 }}>
          <Text color="muted" align="center">
            Diese Seite lässt sich nicht anzeigen.
          </Text>
        </div>
      ) : null}
    </div>
  );
}
