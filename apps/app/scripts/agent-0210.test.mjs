// Spec 0210 (review 13, KI-Agent): the cards, the chat and the prompts have no component tests,
// so what each one does is read from the source.
//   node --test apps/app/scripts/agent-0210.test.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const features = path.resolve(here, '../src/features');
const read = (file) => readFileSync(path.join(features, file), 'utf8');

/** The source from `marker` on, `length` characters. */
function after(file, marker, length = 600) {
  const source = read(file);
  const at = source.indexOf(marker);
  assert.notEqual(at, -1, `${marker} not found in ${file}`);
  return source.slice(at, at + length);
}

test('AC-010 (K13-03): „Rückgängig“ keeps the day the dialog saved, and the head stays „Termin“', () => {
  const card = 'ai-agent/agent-draft-card.tsx';
  assert.match(read(card), /\| \{ phase: 'undone'; detail\?: string \}/);
  assert.match(
    after(card, 'const undoAllRows = () => {'),
    /state\.phase === 'done' \? \{ phase: 'undone', detail: state\.detail \} : state/,
  );
  assert.match(
    after(card, 'const movedDay ='),
    /\(state\.phase === 'done' \|\| state\.phase === 'undone'\)/,
  );
  assert.match(
    read(card),
    /\(state\.phase === 'done' \|\| state\.phase === 'undone'\) && state\.detail/,
  );
});

test('AC-011 (K13-04): a loaded card no longer asks to ask again for what may be applied', () => {
  for (const file of ['ai-agent/agent-proposal-card.tsx', 'ai-agent/agent-draft-card.tsx']) {
    assert.doesNotMatch(read(file), /zum Übernehmen frag noch einmal/, file);
    assert.match(
      read(file),
      /Früherer Vorschlag – Übernommenes steht schon in der App\. Für Neues frag noch einmal\./,
      file,
    );
  }
  assert.match(
    read('ai-agent/agent-week-fill-card.tsx'),
    /Früherer Vorschlag – Eingeplantes steht schon im Kalender\. Für Neues frag noch einmal\./,
  );
});

test('AC-012 (K13-05): „Neuer Chat“ out of a chat is a history entry, Back returns to it', () => {
  const screen = 'ai-agent/agent-screen.tsx';
  const fresh = after(screen, 'const newChat = (', 700);
  assert.match(fresh, /if \(back\) address\.open\(\{ chat: undefined \}\);/);
  assert.match(fresh, /else address\.replace\(\{ chat: undefined \}\);/);
  assert.match(
    after(screen, 'const startNewChat ='),
    /newChat\(\{ back: chat\.chatId !== undefined \}\)/,
  );
  // Deleting the open chat leaves no way back to it.
  assert.match(read(screen), /if \(chatId === chat\.chatId\) newChat\(\);/);
});

test('AC-013 (K13-07): only the title of a declined card is cut, never „Abgelehnt“', () => {
  const line = after('ai-agent/agent-decline.tsx', 'line: declined ?', 900);
  assert.match(line, /numberOfLines=\{1\}[^>]*>\s*\{title\}\s*<\/Text>/);
  assert.match(
    line,
    /<Text variant="small" color="muted" style={{ flexShrink: 0 }}>\s*\{' · Abgelehnt'\}\s*<\/Text>/,
  );
});

test('AC-014 (K13-08): the preview of a prompt is a RowLine, so „⋯“ stays in the row', () => {
  const sheet = read('ai-agent/saved-prompts-sheet.tsx');
  assert.match(sheet, /<RowLine>\s*\{\[author, savedPromptPreview\(prompt\.prompt\)\]/);
});

test('AC-015 (Y13-05): each message says who speaks; card titles are headings', () => {
  const messages = read('ai-agent/agent-messages.tsx');
  assert.match(messages, /role="article"\s+aria-label="Du"/);
  assert.match(messages, /role="article"\s+aria-label="KI-Agent"/);
  assert.match(after('ai-agent/agent-results.tsx', '{props.title || switchable ?'), /heading/);
  for (const file of [
    'ai-agent/agent-proposal-card.tsx',
    'ai-agent/agent-draft-card.tsx',
    'ai-agent/agent-week-fill-card.tsx',
    'ai-agent/agent-recipe-change-card.tsx',
  ])
    assert.match(read(file), /<Text variant="bodyStrong" heading level=\{2\}/, file);
});

test('AC-007 (K13-06): a recipe card shows the variant the agent meant', () => {
  assert.match(read('ai-agent/agent-entities.tsx'), /recipeInVariant\(entry, ref\.variant\)/);
});
