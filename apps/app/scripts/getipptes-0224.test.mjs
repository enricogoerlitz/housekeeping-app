// Spec 0224: the entry window, the agent page and the recipe page have no component tests, so the
// wiring is read from the source. What the drafts do is tested in core (entry-changes.test.ts) and
// ui (kept-draft.test.tsx).
//   node --test apps/app/scripts/getipptes-0224.test.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const features = path.resolve(here, '../src/features');
const read = (file) => readFileSync(path.join(features, file), 'utf8');

test('AC-001: the entry window follows no change while its own save is under way', () => {
  const sheet = read('meal-plan/entry-sheet.tsx');
  assert.match(
    sheet,
    /if \(sending\.current \|\| !current \|\| current === followed\.current\) return;/,
  );
  assert.match(sheet, /\}, \[current, saving\]\);/);
  // Before the command changes the cache.
  assert.match(sheet, /sending\.current = true;\s*try \{\s*saved = saveEntry\(/);
});

test('AC-004, AC-005: the typed text goes along when the page itself opens the next chat', () => {
  const screen = read('ai-agent/agent-screen.tsx');
  assert.match(
    screen,
    /moveKeptDraft\(draftKey\(props\.chatId\), draftKey\(to\)\);\s*address\.replace/,
  );
  assert.match(screen, /useAgentChat\(props\.chatId, goOnIn\)/);
  assert.match(screen, /goOnIn\(made\);/);
});

test('AC-007: Escape asks as the key goes up, after the windows of react-native-web', () => {
  const editor = read('recipes/sections/use-page-editor.ts');
  assert.match(editor, /addEventListener\('keydown', onKey, true\)/);
  assert.match(editor, /addEventListener\('keyup', onKeyUp\)/);
  const down = editor.slice(editor.indexOf('const onKey ='), editor.indexOf('const onKeyUp ='));
  assert.doesNotMatch(down, /onEscape\(\)/);
});
