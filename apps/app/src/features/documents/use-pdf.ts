import type { PDFDocumentLoadingTask, PDFPageProxy, PDFWorker } from 'pdfjs-dist';
import { useEffect, useRef, useState } from 'react';

import { MAX_PAGES, pdfFileName, pdfOptions } from './pdf-view';
import { loadPdfJs, PDFJS_BASE } from './pdfjs';

export interface OpenedPdf {
  /** Fetched: can be shared, also when it cannot be shown. */
  file?: File;
  pages?: { list: (PDFPageProxy | undefined)[]; ratios: number[] };
  /** Not fetched (`message`), or fetched and not readable (`error` of pdf.js). */
  problem?: { message: string } | { error: unknown };
}

/** Fetches and opens the PDF once; leaving stops both. The file stays in memory only. */
export function usePdf(
  name: string,
  load: (signal: AbortSignal) => Promise<Blob>,
): OpenedPdf & { retry: () => void } {
  const [attempt, setAttempt] = useState(0);
  const [opened, setOpened] = useState<OpenedPdf>({});
  const source = useRef({ name, load });

  useEffect(() => {
    const stop = new AbortController();
    let task: PDFDocumentLoadingTask | undefined;
    let worker: PDFWorker | undefined;
    const show = (next: OpenedPdf) => {
      if (!stop.signal.aborted) setOpened((now) => ({ ...now, ...next }));
    };
    const open = async () => {
      const library = loadPdfJs();
      // Reported below, once the file is there.
      library.catch(() => undefined);
      let blob: Blob;
      try {
        blob = await source.current.load(stop.signal);
      } catch (error) {
        show({ problem: { message: (error as Error).message } });
        return;
      }
      show({
        file: new File([blob], pdfFileName(source.current.name), { type: 'application/pdf' }),
      });
      let pdfjs: Awaited<typeof library>;
      try {
        pdfjs = await library;
      } catch {
        show({ problem: { message: 'Die PDF-Ansicht ließ sich nicht laden.' } });
        return;
      }
      try {
        const data = new Uint8Array(await blob.arrayBuffer());
        if (stop.signal.aborted) return;
        worker = new pdfjs.PDFWorker();
        const opening = pdfjs.getDocument({ data, worker, ...pdfOptions(PDFJS_BASE) });
        task = opening;
        const document = await opening.promise;
        if (document.numPages > MAX_PAGES) throw new Error('too many pages');
        const list = await Promise.all(
          Array.from({ length: document.numPages }, (_, index) =>
            document.getPage(index + 1).catch(() => undefined),
          ),
        );
        const ratio = (page: PDFPageProxy) => {
          const { width, height } = page.getViewport({ scale: 1 });
          return height / width;
        };
        const readable = list.find((page) => page !== undefined);
        if (!readable) throw new Error('no readable page');
        show({ pages: { list, ratios: list.map((page) => ratio(page ?? readable)) } });
      } catch (error) {
        show({ problem: { error } });
      }
    };
    void open();
    return () => {
      stop.abort();
      task?.destroy().catch(() => undefined);
      // At once, also while it still computes: the task alone waits for the worker's answer.
      worker?.destroy();
    };
  }, [attempt]);

  return {
    ...opened,
    retry: () => {
      setOpened({});
      setAttempt((count) => count + 1);
    },
  };
}
