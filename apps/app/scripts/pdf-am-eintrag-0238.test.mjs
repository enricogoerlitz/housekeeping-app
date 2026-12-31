// Spec 0238 (PDFs am Kalendereintrag): what the calendar's windows and lines must carry. The rules
// behind it are tested in packages/core, packages/api and supabase/tests; the viewer in
// pdf-0238.test.mjs.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const src = new URL('../src/', import.meta.url);
const source = (file) => readFileSync(new URL(file, src), 'utf8');
const section = () => source('features/documents/entry-files-section.tsx');

test('spec 0238, AC-001, AC-005: the window of an entry and of a Termin take PDFs', () => {
  const entry = source('features/meal-plan/entry-sheet.tsx');
  assert.match(entry, /useEntryFiles\(/);
  const termin = source('features/activities/series-occurrence-sheet.tsx');
  assert.match(termin, /useEntryFiles\(/);
  // A typed Notiz of the Termin goes with it onto its entry, and the window goes on as that entry's.
  assert.match(termin, /saveFirst=\{notesFirst\}|saveFirst: notesFirst/);
  assert.match(termin, /<EntrySheet\s+entryId=\{entryId\}/);
});

test('spec 0238, AC-001, decision 11: a small paperclip beside „Notiz“, no button with a text', () => {
  assert.match(section(), /<IconButton\s+icon="paperclip"\s+label="PDF hinzufügen"/);
  assert.doesNotMatch(section(), /<Button[^>]*paperclip/);
  // Beside the label of the Notiz in both windows; the PDFs themselves near the top.
  const entry = source('features/meal-plan/entry-sheet.tsx');
  assert.match(entry, /label="Notiz"\s+labelRight=\{[^}]*<EntryFilesButton/);
  assert.ok(entry.indexOf('<EntryFilesList') < entry.indexOf('label="Notiz"'));
  const notes = source('features/activities/occurrence-notes.tsx');
  assert.equal(notes.match(/props\.beside/g)?.length, 3);
  assert.match(
    source('features/activities/series-occurrence-sheet.tsx'),
    /beside=\{[^}]*<EntryFilesButton/,
  );
});

test('spec 0238, AC-001: the picker offers PDFs, several at once, in the tap itself', () => {
  assert.match(section(), /onPress=\{pick\}/);
  assert.match(section(), /pickImageFiles\(/);
  assert.match(section(), /accept: 'application\/pdf,\.pdf'/);
});

test('spec 0238, AC-004: „Erneut versuchen“ sends exactly what did not arrive', () => {
  assert.match(section(), /label="Erneut versuchen"/);
  assert.match(section(), /actionLabel: 'Erneut versuchen'/);
  assert.match(section(), /unsent/);
});

test('spec 0238, AC-013: removing offers „Rückgängig“ and is closed offline', () => {
  assert.match(section(), /undoAction\(removeEntryFile\(/);
  assert.match(section(), /disabled=\{online\.disabled/);
});

test('spec 0238, AC-017: paperclip in the calendar and in the overview, only with a PDF', () => {
  assert.match(source('features/calendar/calendar-parts.tsx'), /files=\{files > 0\}/);
  const today = source('features/today/today-meals.tsx');
  assert.match(today, /\{files\.length > 0 \? \([\s\S]{0,900}<CircleButton\s+icon="paperclip"/);
});
