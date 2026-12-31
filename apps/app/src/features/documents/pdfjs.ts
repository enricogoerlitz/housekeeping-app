import type * as PdfJs from 'pdfjs-dist';
import { version } from 'pdfjs-dist/package.json';

/** Where scripts/pdfjs-files.mjs serves the installed pdf.js. */
export const PDFJS_BASE = `/pdfjs/${version}/`;

let library: Promise<typeof PdfJs> | undefined;
let attempts = 0;

/**
 * pdf.js, fetched with the first PDF. From its own address, not from the bundle: the browser runs
 * it as it is, with the worker of the same version beside it.
 */
export function loadPdfJs(): Promise<typeof PdfJs> {
  if (!library) {
    // Some browsers remember a failed import under its address.
    const retry = attempts > 0 ? `?${attempts}` : '';
    attempts += 1;
    library = (
      import(/* @metro-ignore */ `${PDFJS_BASE}pdf.min.js${retry}`) as Promise<typeof PdfJs>
    ).then((pdfjs) => {
      pdfjs.GlobalWorkerOptions.workerSrc = `${PDFJS_BASE}pdf.worker.min.js`;
      return pdfjs;
    });
    library.catch(() => {
      library = undefined;
    });
  }
  return library;
}
