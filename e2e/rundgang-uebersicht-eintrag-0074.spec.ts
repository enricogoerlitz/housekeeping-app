import { ACTIVE, expect, open, test, tid } from './helpers';

// Spec 0074, REQ-002: a planned entry on the Übersicht opens its calendar entry, and a Notiz shows
// as a symbol that reveals it; the photo and title still open the recipe.

test('AC-004: the entry button opens the entry window, the note symbol opens the Notiz as a dialog, the card what is planned', async ({
  page,
}) => {
  await open(page, '/');
  // Today's first planned card; what it is depends on the day (recipe, restaurant or activity).
  const card = page.locator(`[data-testid^="today-meal-"]${ACTIVE}`).first();
  await expect(card).toBeVisible();
  const id = ((await card.getAttribute('data-testid')) ?? '').replace('today-meal-', '');
  await expect(tid(page, `today-note-${id}`)).toHaveCount(0);

  await tid(page, `today-entry-${id}`).click();
  await expect(tid(page, 'entry-sheet')).toBeVisible();
  await tid(page, 'entry-notes-input').fill('doppelte Menge');
  await tid(page, 'entry-done').click();
  await expect(tid(page, 'entry-sheet')).toBeHidden();

  // Enrico 01.12.: the Notiz opens as a dialog, on the phone and on the desktop.
  await tid(page, `today-note-${id}`).click();
  await expect(tid(page, 'today-note-sheet')).toBeVisible();
  await expect(tid(page, 'today-note-sheet-text')).toHaveText('doppelte Menge');

  // Spec 0076, AC-004: changed right here; the entry in the calendar has the new text too.
  await tid(page, 'today-note-sheet-edit').click();
  await expect(tid(page, 'today-note-sheet-input')).toBeFocused();
  await tid(page, 'today-note-sheet-input').fill('dreifache Menge');
  await tid(page, 'today-note-sheet-save').click();
  await expect(tid(page, 'today-note-sheet-text')).toHaveText('dreifache Menge');
  await tid(page, 'today-note-sheet-entry').click();
  await expect(tid(page, 'entry-notes-input')).toHaveValue('dreifache Menge');
  await tid(page, 'entry-done').click();
  await tid(page, `today-note-${id}`).click();
  await tid(page, 'today-note-sheet-close').click();
  await expect(tid(page, 'today-note-sheet')).toBeHidden();

  await tid(page, `today-meal-${id}`).click();
  await expect(page).toHaveURL(/rezept\/|(aktivitaet|restaurant)[=/]/);

  // Leave the seed as it was for the other files.
  await open(page, '/');
  await tid(page, `today-entry-${id}`).click();
  await tid(page, 'entry-notes-input').fill('');
  await tid(page, 'entry-done').click();
  await expect(tid(page, `today-note-${id}`)).toHaveCount(0);
});
