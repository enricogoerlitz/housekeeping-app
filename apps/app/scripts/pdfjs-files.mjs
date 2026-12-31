// Spec 0238, decision 4: pdf.js is not part of the bundle. Its own files are served from
// /pdfjs/<version>/ and loaded when the first PDF opens (src/features/documents/pdfjs.ts):
// finish-web-export.mjs copies them into the export, metro.config.js serves them in development.
// The version in the path keeps library and worker of one version together, however long a
// browser caches them. The legacy build: the modern one needs functions Safari 17 does not have.
import { copyFileSync, mkdirSync, readdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';

// The pinned version, not the installed package: the delivery jobs check the export and its
// address without packages (scripts/release/no-packages.test.mjs).
const { dependencies } = JSON.parse(
  readFileSync(new URL('../package.json', import.meta.url), 'utf8'),
);
export const PDFJS_URL = `/pdfjs/${dependencies['pdfjs-dist']}/`;

/** Every served file (path below PDFJS_URL) with its source. */
export function pdfJsFiles() {
  const root = path.dirname(createRequire(import.meta.url).resolve('pdfjs-dist/package.json'));
  const folder = (name, wanted = () => true) =>
    readdirSync(path.join(root, name))
      .filter(wanted)
      .map((file) => [`${name}/${file}`, path.join(root, name, file)]);
  return new Map([
    ['pdf.min.js', path.join(root, 'legacy/build/pdf.min.mjs')],
    ['pdf.worker.min.js', path.join(root, 'legacy/build/pdf.worker.min.mjs')],
    ['LICENSE', path.join(root, 'LICENSE')],
    ...folder('cmaps'),
    ...folder('standard_fonts'),
    // No .wasm (the CSP allows none), only what replaces it.
    ...folder('wasm', (file) => /_nowasm_fallback\.js$|^LICENSE_.*(JBIG2|OPENJPEG)$/.test(file)),
  ]);
}

export function copyPdfJs(dist) {
  for (const [name, source] of pdfJsFiles()) {
    const target = path.join(dist, PDFJS_URL, name);
    mkdirSync(path.dirname(target), { recursive: true });
    copyFileSync(source, target);
  }
}

/** The development server's part: answers PDFJS_URL, hands everything else on to `next`. */
export function servePdfJs(next) {
  const files = pdfJsFiles();
  return (request, response, done) => {
    const { pathname } = new URL(request.url ?? '/', 'http://localhost');
    const source = pathname.startsWith(PDFJS_URL)
      ? files.get(pathname.slice(PDFJS_URL.length))
      : undefined;
    if (!source) return next(request, response, done);
    response.setHeader(
      'Content-Type',
      pathname.endsWith('.js') ? 'text/javascript' : 'application/octet-stream',
    );
    return response.end(readFileSync(source));
  };
}
