// Spec 0238, REQ-002: the PDF viewer. The pure rules of features/documents/pdf-view.ts, how pdf.js
// is served, and that nothing in a PDF can run or open.
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { test } from 'node:test';

import {
  canvasSize,
  clampZoom,
  layoutPages,
  MAX_CANVAS_PIXELS,
  MAX_COLUMN,
  MAX_PAGES,
  pagesAt,
  pdfFileName,
  pdfOptions,
  pdfProblem,
  pdfTitle,
  zoomAxis,
} from '../src/features/documents/pdf-view.ts';
import {
  checkExport,
  effectiveHeaders,
  pdfJsProblems,
  staticWebAppConfigProblems,
} from './check-web-export.mjs';
import { PDFJS_URL, pdfJsFiles } from './pdfjs-files.mjs';

const appFile = (file) => readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');
const A4 = 297 / 210;

test('AC-007: a page fills the phone; on a wide window the column stays readable', () => {
  const phone = layoutPages([A4, A4, 0.5], 390);
  assert.equal(phone.width, 390);
  assert.equal(phone.pages.length, 3);
  assert.equal(phone.pages[0].height, 390 * A4);
  assert.equal(phone.pages[2].height, 195);
  for (const [before, page] of [
    [phone.pages[0], phone.pages[1]],
    [phone.pages[1], phone.pages[2]],
  ])
    assert.ok(page.top > before.top + before.height, 'the pages stand below each other');
  assert.ok(phone.height >= phone.pages[2].top + 195);
  assert.equal(layoutPages([A4], 1440).width, MAX_COLUMN);
});

test('AC-007: a page is drawn in the pixels of the screen, never over the canvas limit of iOS', () => {
  assert.deepEqual(canvasSize(390, 551.57, 3), { width: 1170, height: 1654 });
  const zoomed = canvasSize(390 * 4, 551.57 * 4, 3);
  assert.ok(zoomed.width * zoomed.height <= MAX_CANVAS_PIXELS);
  assert.ok(zoomed.width * zoomed.height > MAX_CANVAS_PIXELS * 0.99);
  const receipt = canvasSize(390, 390 * 60, 3);
  assert.ok(receipt.height <= 16384 && receipt.width >= 1);
});

test('AC-007: only the pages near the visible part are drawn; the counter names the shown one', () => {
  const layout = layoutPages(Array(20).fill(A4), 390);
  assert.deepEqual(pagesAt(layout, 0, 700), { first: 0, last: 2, current: 0 });
  const middle = pagesAt(layout, layout.pages[10].top, 700);
  assert.equal(middle.current, 10);
  assert.ok(middle.first >= 8 && middle.last <= 12, JSON.stringify(middle));
  // The last page is shorter than half the window: at the end it is still the current one.
  const ticket = layoutPages([A4, A4, 0.2], 390);
  assert.equal(pagesAt(ticket, ticket.height - 700, 700).current, 2);
});

test('AC-007: two fingers zoom between full width and four times', () => {
  assert.equal(clampZoom(0.4), 1);
  assert.equal(clampZoom(2.2), 2.2);
  assert.equal(clampZoom(9), 4);
});

test('AC-007: the place between the fingers stays between them, also as they move', () => {
  const axis = { view: 390, size: 390, from: 1, to: 2, scroll: 0, grip: 200, finger: 180 };
  // 200 px into the page lies at 400 px once doubled; the finger is at 180.
  assert.deepEqual(zoomAxis({ ...axis, scrolled: 0 }), { scroll: 220, shift: -220 });
  // Still scrolling as the second finger came: the picture does not jump by it.
  assert.deepEqual(zoomAxis({ ...axis, scrolled: 30 }), { scroll: 220, shift: -190 });
});

test('AC-007: zooming never shows more than the page has; a narrow page stays centred', () => {
  const start = { view: 390, size: 390, from: 1, to: 2, scroll: 0, scrolled: 0 };
  assert.equal(zoomAxis({ ...start, grip: 390, finger: 0 }).scroll, 390);
  assert.equal(zoomAxis({ ...start, grip: 0, finger: 390 }).scroll, 0);
  const wide = { view: 1440, size: 900, from: 1, scroll: 0, scrolled: 0, grip: 720, finger: 720 };
  // From 270 px at the side to 90 px, still nothing to scroll.
  assert.deepEqual(zoomAxis({ ...wide, to: 1.4 }), { scroll: 0, shift: -180 });
  assert.equal(zoomAxis({ ...wide, to: 2 }).scroll, 180);
});

test('AC-010: a protected and a damaged PDF each say what is wrong and where to go', () => {
  const error = (name) => Object.assign(new Error('x'), { name });
  const locked = pdfProblem(error('PasswordException'), true);
  assert.equal(locked.title, 'Diese PDF ist mit einem Passwort geschützt.');
  assert.match(locked.text, /„Teilen“/);
  assert.match(pdfProblem(error('PasswordException'), false).text, /„Herunterladen“/);
  for (const name of ['InvalidPDFException', 'UnknownErrorException', 'TypeError']) {
    const damaged = pdfProblem(error(name), true);
    assert.equal(damaged.title, 'Diese PDF lässt sich nicht anzeigen.');
    assert.match(damaged.text, /beschädigt.*„Teilen“/);
  }
});

test('AC-011: the file is called as in the entry, with „.pdf“ and nothing a disk refuses', () => {
  assert.equal(pdfFileName('Konzert Köln'), 'Konzert Köln.pdf');
  assert.equal(pdfFileName('Ticket.PDF'), 'Ticket.pdf');
  assert.equal(pdfFileName('Hin/Rück: 12.30'), 'Hin-Rück- 12.30.pdf');
  assert.equal(pdfFileName(' .pdf'), 'Dokument.pdf');
  assert.equal(pdfTitle('Ticket.PDF'), 'Ticket');
  assert.equal(pdfTitle('.pdf'), 'Dokument');
});

test('AC-012: the page is white in every theme', () => {
  assert.match(appFile('src/features/documents/pdf-page.tsx'), /backgroundColor: 'white'/);
});

test('REQ-002: pdf.js runs without WebAssembly, forms scripts and other addresses', () => {
  const options = pdfOptions(PDFJS_URL);
  assert.equal(options.enableXfa, false);
  assert.equal(options.useWasm, false);
  for (const url of [options.cMapUrl, options.standardFontDataUrl, options.wasmUrl])
    assert.ok(url.startsWith(PDFJS_URL) && url.endsWith('/'), url);
  // Links and scripts of a PDF need layers of pdf.js that the viewer never builds.
  for (const file of ['pdf-viewer.web.tsx', 'pdf-page.tsx', 'use-pdf.ts', 'pdfjs.ts'])
    assert.doesNotMatch(
      appFile(`src/features/documents/${file}`),
      /AnnotationLayer|XfaLayer|sandbox|window\.open|<iframe|<embed/,
    );
});

test('Risiken: a PDF that claims countless pages or a giant picture does not take the app down', () => {
  assert.equal(MAX_PAGES, 2000);
  assert.equal(pdfOptions('/pdfjs/').maxImageSize, 50_000_000);
  const opening = appFile('src/features/documents/use-pdf.ts');
  // Checked before anything is made per page.
  assert.ok(opening.indexOf('numPages > MAX_PAGES') > 0);
  assert.ok(opening.indexOf('numPages > MAX_PAGES') < opening.indexOf('Array.from'));
  // Closing ends the worker at once; the task alone waits for its answer.
  assert.match(opening, /worker\?\.destroy\(\)/);
});

test('Risiken: the worker, which has no CSP from index.html, gets one with its file', () => {
  const config = JSON.parse(appFile('public/staticwebapp.config.json'));
  const rule = config.routes.find(({ route }) => route === '/pdfjs/*');
  assert.equal(
    rule.headers['Content-Security-Policy'],
    "default-src 'none'; script-src 'self'; connect-src 'self'; frame-ancestors 'none'",
  );
});

test('REQ-002: every file the viewer asks for exists in the installed pdf.js', () => {
  const files = pdfJsFiles();
  for (const [served, source] of files) assert.ok(existsSync(source), served);
  for (const name of [
    'pdf.min.js',
    'pdf.worker.min.js',
    'LICENSE',
    'cmaps/UniJIS-UTF16-H.bcmap',
    'standard_fonts/LiberationSans-Regular.ttf',
    'wasm/openjpeg_nowasm_fallback.js',
    'wasm/jbig2_nowasm_fallback.js',
  ])
    assert.ok(files.has(name), name);
  assert.ok(![...files.keys()].some((name) => name.endsWith('.wasm') || name.includes('quickjs')));
  assert.match(PDFJS_URL, /^\/pdfjs\/\d+\.\d+\.\d+\/$/);
  // The app asks for the installed version (pdfjs.ts), the export serves the pinned one.
  const installed = createRequire(import.meta.url)('pdfjs-dist/package.json').version;
  assert.equal(PDFJS_URL, `/pdfjs/${installed}/`);
});

test('REQ-002: the build fails without pdf.js, and when the service worker fetches it for all', () => {
  const all = [...pdfJsFiles().keys()].map((name) => ({ path: `${PDFJS_URL.slice(1)}${name}` }));
  assert.deepEqual(pdfJsProblems(all), []);
  assert.deepEqual(pdfJsProblems(all.filter((file) => !file.path.endsWith('pdf.worker.min.js'))), [
    `${PDFJS_URL.slice(1)}pdf.worker.min.js is missing`,
  ]);
  const problems = checkExport({
    html: '',
    serviceWorker: `[{"revision":"1","url":"${PDFJS_URL.slice(1)}pdf.min.js"}]`,
  });
  assert.ok(problems.includes(`sw.js precaches ${PDFJS_URL.slice(1)}pdf.min.js`));
});

test('REQ-002: pdf.js is kept for good under its version and never answered by index.html', () => {
  const config = JSON.parse(appFile('public/staticwebapp.config.json'));
  assert.equal(
    effectiveHeaders(config, `${PDFJS_URL}pdf.min.js`).get('cache-control'),
    'public, max-age=31536000, immutable',
  );
  assert.ok(config.navigationFallback.exclude.includes('/pdfjs/*'));
  config.navigationFallback.exclude = config.navigationFallback.exclude.filter(
    (rule) => rule !== '/pdfjs/*',
  );
  assert.deepEqual(staticWebAppConfigProblems(config), [
    'navigationFallback does not exclude /pdfjs/*',
  ]);
});
