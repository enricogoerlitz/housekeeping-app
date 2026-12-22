// Spec 0194 (Review 11, Barrierefreiheit): the pure decisions behind the labels, announcements,
// keyboard moves and page titles. Node strips the types of these dependency-free .ts files.
import assert from 'node:assert/strict';
import { test } from 'node:test';

const src = new URL('../src/', import.meta.url);
const load = (file) => import(new URL(file, src).href);

test('AC-020: the arrows of the calendar read in correct German', async () => {
  const { periodStepLabel } = await load('features/calendar/period-label.ts');
  assert.equal(periodStepLabel('Jahr', -1), 'Voriges Jahr');
  assert.equal(periodStepLabel('Jahr', 1), 'Nächstes Jahr');
  assert.equal(periodStepLabel('Monat', -1), 'Voriger Monat');
  assert.equal(periodStepLabel('Monat', 1), 'Nächster Monat');
  assert.equal(periodStepLabel('Woche', -1), 'Vorige Woche');
  assert.equal(periodStepLabel('Woche', 1), 'Nächste Woche');
});

test('AC-020: the "alle" button is named by its action, not by a singular verb', async () => {
  const { ingredientEmptyLabel } = await load('features/recipes/sections/ingredient-label.ts');
  const label = ingredientEmptyLabel('Gehackte Tomaten');
  assert.ok(label.startsWith('Gehackte Tomaten'));
  assert.ok(!label.includes('ist alle'));
  assert.match(label, /Einkaufsliste/);
});

test('AC-022: only a complete answer is announced', async () => {
  const { answerToAnnounce } = await load('features/ai-agent/live-announce.ts');
  const user = { key: 'a', role: 'user', text: 'Hallo', status: 'done' };
  const streaming = { key: 'b', role: 'assistant', text: 'Hal', status: 'streaming' };
  assert.equal(answerToAnnounce([user, streaming]), undefined);
  assert.equal(answerToAnnounce([user, { ...streaming, status: 'waiting', text: '' }]), undefined);
  assert.equal(
    answerToAnnounce([user, { ...streaming, status: 'done', text: 'Hallo!' }]),
    'Hallo!',
  );
  // A chat opened from "Verlauf" is not news.
  assert.equal(answerToAnnounce([user, { ...streaming, status: 'done', loaded: true }]), undefined);
  assert.equal(answerToAnnounce([]), undefined);
  assert.ok(
    answerToAnnounce([{ ...streaming, status: 'done', text: 'x'.repeat(2000) }]).length <= 401,
  );
});

test('AC-019: the label of a day starts with its visible text', async () => {
  const { dayStripLabel } = await load('features/today/day-strip-label.ts');
  assert.equal(
    dayStripLabel({
      visible: ['Mo', '21', 'Mango-Curry'],
      name: 'Montag, 21. Dezember',
      kinds: 'Rezept',
    }),
    'Mo 21 Mango-Curry, Montag, 21. Dezember: Rezept',
  );
  assert.equal(
    dayStripLabel({ visible: ['Mo', '21', undefined], name: 'Montag, 21. Dezember', kinds: '' }),
    'Mo 21, Montag, 21. Dezember: nichts geplant',
  );
});

test('AC-013: arrows move one day, up and down one week, inside the year', async () => {
  const { yearGridTarget } = await load('features/calendar/year-grid-nav.ts');
  assert.equal(yearGridTarget('ArrowRight', '2026-12-21', 2026), '2026-12-22');
  assert.equal(yearGridTarget('ArrowLeft', '2026-03-01', 2026), '2026-02-28');
  assert.equal(yearGridTarget('ArrowDown', '2026-12-21', 2026), '2026-12-28');
  assert.equal(yearGridTarget('ArrowUp', '2026-01-10', 2026), '2026-01-03');
  assert.equal(yearGridTarget('Home', '2026-05-05', 2026), '2026-01-01');
  assert.equal(yearGridTarget('End', '2026-05-05', 2026), '2026-12-31');
});

test('AC-014: the grid does not leave the year and ignores other keys', async () => {
  const { yearGridTarget } = await load('features/calendar/year-grid-nav.ts');
  assert.equal(yearGridTarget('ArrowLeft', '2026-01-01', 2026), undefined);
  assert.equal(yearGridTarget('ArrowUp', '2026-01-03', 2026), undefined);
  assert.equal(yearGridTarget('ArrowRight', '2026-12-31', 2026), undefined);
  assert.equal(yearGridTarget('ArrowDown', '2026-12-28', 2026), undefined);
  assert.equal(yearGridTarget('a', '2026-05-05', 2026), undefined);
});

test('AC-002: after "nicht da" the focus goes to the next row, else the previous one', async () => {
  const { rowToFocusAfterRemoval } = await load('features/shopping/focus-after-removal.ts');
  assert.equal(rowToFocusAfterRemoval(0, 3), 0);
  assert.equal(rowToFocusAfterRemoval(1, 3), 1);
  assert.equal(rowToFocusAfterRemoval(2, 3), 1);
  assert.equal(rowToFocusAfterRemoval(0, 1), undefined);
});

test('AC-023: every page has its own title', async () => {
  const { documentTitle } = await load('lib/document-title-path.ts');
  assert.equal(documentTitle('/'), 'Übersicht – Housekeeping');
  assert.equal(documentTitle('/liste'), 'Einkaufsliste – Housekeeping');
  assert.equal(documentTitle('/erleben', '?ansicht=restaurants'), 'Restaurants – Housekeeping');
  assert.equal(documentTitle('/erleben', '?ansicht=aktivitaeten'), 'Aktivitäten – Housekeeping');
  assert.equal(documentTitle('/erleben', ''), 'Rezepte – Housekeeping');
  assert.equal(documentTitle('/rezept/abc'), 'Rezept – Housekeeping');
  assert.equal(documentTitle('/rezept/abc/kochen'), 'Kochen – Housekeeping');
  assert.equal(documentTitle('/maerkte'), 'Märkte & Bereiche – Housekeeping');
  assert.equal(documentTitle('/reisen'), 'Urlaub & Reisen – Housekeeping');
  assert.equal(documentTitle('/mitglieder'), 'Haushalt & Mitglieder – Housekeeping');
  assert.equal(documentTitle('/kalender/'), 'Kalender – Housekeeping');
  assert.equal(documentTitle('/gibt-es-nicht'), 'Housekeeping');
});
