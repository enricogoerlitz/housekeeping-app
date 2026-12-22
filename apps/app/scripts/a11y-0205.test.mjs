// Spec 0205 (Review 12: Barrierefreiheit, Desktop, Layout-Reste): the pure decisions behind the
// day names, tab titles and trip hint, and the few attributes the screens must carry. Node strips
// the types of these dependency-free .ts files.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const src = new URL('../src/', import.meta.url);
const load = (file) => import(new URL(file, src).href);
const source = (file) => readFileSync(new URL(file, src), 'utf8');

test('AC-008: a day names its trips and its date once', async () => {
  const { dayStripLabel } = await load('features/today/day-strip-label.ts');
  assert.equal(
    dayStripLabel({
      head: 'Fr',
      day: '25',
      month: 'Dezember',
      title: 'Bouldern',
      more: 0,
      kinds: 'Aktivität',
      trips: ['Ganzer Haushalt unterwegs'],
    }),
    'Fr 25. Dezember, Bouldern: Aktivität; Ganzer Haushalt unterwegs',
  );
});

test('AC-009: further entries are words, a free day says so, the phone column has no title', async () => {
  const { dayStripLabel } = await load('features/today/day-strip-label.ts');
  const day = { head: 'Do', day: '24', month: 'Dezember', trips: [] };
  assert.equal(
    dayStripLabel({ ...day, title: 'Mango-Curry', more: 1, kinds: 'Rezept, Restaurant' }),
    'Do 24. Dezember, Mango-Curry, 1 weiterer: Rezept, Restaurant',
  );
  assert.equal(
    dayStripLabel({ ...day, title: 'Lasagne', more: 2, kinds: 'Rezept' }),
    'Do 24. Dezember, Lasagne, 2 weitere: Rezept',
  );
  assert.equal(
    dayStripLabel({ ...day, head: 'So', day: '27', title: 'frei', more: 0, kinds: '' }),
    'So 27. Dezember, frei: nichts geplant',
  );
  // Spec 0194, AC-019 still holds: the name starts with the visible "Mo 21".
  assert.ok(
    dayStripLabel({ ...day, head: 'Mo', day: '21', more: 0, kinds: 'Rezept' }).startsWith('Mo 21'),
  );
});

test('AC-020: a page of something named carries its name in the tab', async () => {
  const { documentTitle } = await load('lib/document-title-path.ts');
  assert.equal(documentTitle('/rezept/abc', '', 'Lasagne'), 'Lasagne – Housekeeping');
  assert.equal(documentTitle('/rezept/abc/kochen', '', 'Lasagne'), 'Lasagne kochen – Housekeeping');
  assert.equal(
    documentTitle('/restaurant/x', '', 'Brooklyn Burger Bar'),
    'Brooklyn Burger Bar – Housekeeping',
  );
  assert.equal(documentTitle('/markt/x', '', 'Rewe Südstadt'), 'Rewe Südstadt – Housekeeping');
});

test('AC-021: without a known name the page title stays', async () => {
  const { documentTitle, namedPage } = await load('lib/document-title-path.ts');
  assert.equal(documentTitle('/rezept/abc', '', undefined), 'Rezept – Housekeeping');
  assert.equal(documentTitle('/liste', '', 'Lasagne'), 'Einkaufsliste – Housekeeping');
  assert.deepEqual(namedPage('/rezept/abc/kochen'), { kind: 'recipe', id: 'abc' });
  assert.deepEqual(namedPage('/reisetasche/b1'), { kind: 'bag', id: 'b1' });
  assert.equal(namedPage('/liste'), undefined);
});

test('AC-025, AC-027: what is planned on the trip days counts only for the whole household', async () => {
  const { plannedOnTripDays } = await load('features/trips/trip-saved.ts');
  const entries = [
    { id: '1', date: '2026-12-24' },
    { id: '2', date: '2026-12-25' },
    { id: '3', date: '2026-12-26' },
    { id: '4', date: '2026-12-26' },
    { id: '5', date: '2026-12-27' },
  ];
  const title = (entry) =>
    ({ 2: 'Bouldern', 3: 'Pizza Margherita', 4: 'Pizza Margherita' })[entry.id];
  const trip = { from: '2026-12-25', to: '2026-12-26', household: true, draft: false };
  assert.deepEqual(plannedOnTripDays(entries, trip, title), ['Bouldern', 'Pizza Margherita']);
  assert.deepEqual(plannedOnTripDays(entries, { ...trip, household: false }, title), []);
  assert.deepEqual(plannedOnTripDays(entries, { ...trip, draft: true }, title), []);
});

test('AC-001: the card „Wie war‘s?“ is no tab stop', () => {
  const recap = source('features/today/today-recap.tsx');
  const card = recap.slice(recap.indexOf('<Pressable', recap.indexOf('openLabel')));
  assert.match(card.slice(0, card.indexOf('testID={`recap-${id}-card`}')), /tabIndex=\{-1\}/);
});

test('AC-002: the days of the year are pressed, not selected', () => {
  assert.doesNotMatch(source('features/calendar/year-view.tsx'), /aria-selected/);
  assert.match(source('features/calendar/year-view.tsx'), /aria-pressed=\{props\.selected\}/);
});

test('AC-022: „Erleben“ keeps one line like the other tab titles', () => {
  const screen = source('features/recipes/recipes-screen.tsx');
  assert.match(screen, /title="Erleben"[^>]{0,200}titleOneLine/);
});

test('AC-028: chores under „Diese Woche“ say their day', () => {
  assert.match(source('features/chores/chores-screen.tsx'), /detailed=\{bucket === 'thisWeek'\}/);
});

test('AC-029: a dish in „Aus diesen Gerichten“ opens its recipe', () => {
  const sheets = source('features/shopping/list-sheets.tsx');
  assert.match(sheets, /useOpenRecipe/);
  assert.match(sheets, /onPress=/);
});

test('AC-014: „Jetzt abgleichen“ announces its end', () => {
  assert.match(source('features/settings/settings-screen.tsx'), /announce\(syncDoneAnnouncement\(/);
});
