// Spec 0197: what the page's own CSS in public/index.html must do, beside the app.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const appDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const index = readFileSync(path.join(appDir, 'public/index.html'), 'utf8');

/** The bodies of every rule whose selector list matches, without comments, joined. */
function rule(css, selector) {
  const plain = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const rules = plain.matchAll(new RegExp(`(?:^|[}\\s])${selector}\\s*\\{([^}]*)\\}`, 'g'));
  return [...rules].map((match) => match[1]).join('\n');
}

test('AC-024: page and body never hand a pull at the top to the browser (no reload in Chrome)', () => {
  assert.match(rule(index, 'html,\\s*body'), /overscroll-behavior-y:\s*contain/);
});

test('AC-015, AC-016: printing shows the print copy alone, only where a page made one', () => {
  const print = index.match(/@media print\s*\{([\s\S]*?)\n {6}\}/)?.[1] ?? '';
  assert.match(print, /body:has\(> #print-root\)\s*>\s*:not\(#print-root\)\s*\{\s*display:\s*none/);
  assert.match(print, /overflow:\s*visible/);
  assert.match(rule(index, '#print-root'), /display:\s*none/);
});

test('AC-009: the placeholder of "Was fehlt?" fits a 360 px phone', () => {
  const composer = readFileSync(
    path.join(appDir, 'src/features/shopping/smart-composer.tsx'),
    'utf8',
  );
  assert.match(composer, /'Was fehlt\? z\. B\. 2 Käse'/);
});
