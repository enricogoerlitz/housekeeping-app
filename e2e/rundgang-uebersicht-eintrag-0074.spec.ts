import { ACTIVE, expect, open, test, tid } from './helpers';

// Spec 0074, REQ-002: a planned entry on the Übersicht opens its calendar entry, and a Notiz shows
// as a symbol that reveals it; the photo and title still open the recipe.

test('AC-004: the entry button opens the entry window, the note symbol shows the Notiz, the card the recipe', async ({
  page,
}) => {
  await open(page, '/');
  // Today's first recipe (the seed plans one every evening).
  const card = page.locator(`[data-testid^="today-meal-"]${ACTIVE}`).first();
  await expect(card).toBeVisible();
  const id = ((await card.getAttribute('data-testid')) ?? '').replace('today-meal-', '');
  await expect(tid(page, `today-note-${id}`)).toHaveCount(0);

  await tid(page, `today-entry-${id}`).click();
  await expect(tid(page, 'entry-sheet')).toBeVisible();
  await tid(page, 'entry-notes-input').fill('doppelte Menge');
  await tid(page, 'entry-done').click();
  await expect(tid(page, 'entry-sheet')).toBeHidden();

  await tid(page, `today-note-${id}`).click();
  await expect(tid(page, `today-note-${id}-text`)).toContainText('doppelte Menge');
  await tid(page, `today-note-${id}`).click();
  await expect(tid(page, `today-note-${id}-text`)).toHaveCount(0);

  await tid(page, `today-meal-${id}`).click();
  await expect(page).toHaveURL(/\/rezept\//);

  // Leave the seed as it was for the other files.
  await open(page, '/');
  await tid(page, `today-entry-${id}`).click();
  await tid(page, 'entry-notes-input').fill('');
  await tid(page, 'entry-done').click();
  await expect(tid(page, `today-note-${id}`)).toHaveCount(0);
});
