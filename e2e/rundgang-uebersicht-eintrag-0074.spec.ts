import { randomUUID } from 'node:crypto';

import {
  accessToken,
  ACTIVE,
  contentReady,
  createTestHousehold,
  day,
  deleteTestHousehold,
  expect,
  freshSeed,
  isPhone,
  open,
  openInHousehold,
  rpc,
  settle,
  test,
  tid,
  unique,
  uprightTouch,
} from './helpers';

// Spec 0074, REQ-002: a planned entry on the Übersicht opens its calendar entry, and a Notiz shows
// as a symbol that reveals it; the photo and title still open the recipe.

// Spec 0166: the shards no longer run files in name order; the seeded calendar must be pristine.
freshSeed();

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

// Nachtrag 04.12. (Enrico): the row of the planned starts at its beginning on every day, and the
// entry button names itself ("Eintrag") only where the card has room for it. A household of its
// own: four entries today and tomorrow, one the day after, two the day after that.
test.describe('Nachtrag 04.12.: the row and the entry button', () => {
  const household = { id: '', name: `Galerie ${unique()}` };
  const ids = { today: [] as string[], tomorrow: [] as string[], single: '', pair: [] as string[] };

  test.beforeAll(async () => {
    household.id = await createTestHousehold(household.name);
    const token = await accessToken('enrico');
    const pulled = await rpc<{
      small: { households: { id: string; meal_slots: { id: string }[] }[] };
    }>(token, 'sync_pull', { p_request: { households: {} } });
    const slot = pulled.small.households
      .find((row) => row.id === household.id)
      ?.meal_slots.at(-1)?.id;
    const entry = (offset: number, sort: number) => {
      const id = randomUUID();
      const row = {
        id,
        date: day(offset),
        slot_id: slot,
        kind: 'text',
        text: `Gericht ${sort + 1}`,
        sort,
      };
      return { id, op: { kind: 'insert', table: 'meal_plan_entries', row } };
    };
    const today = [0, 1, 2, 3].map((sort) => entry(0, sort));
    const tomorrow = [0, 1, 2, 3].map((sort) => entry(1, sort));
    const single = entry(2, 0);
    const pair = [0, 1].map((sort) => entry(3, sort));
    ids.today = today.map((one) => one.id);
    ids.tomorrow = tomorrow.map((one) => one.id);
    ids.single = single.id;
    ids.pair = pair.map((one) => one.id);
    await rpc(token, 'apply_changes', {
      p_household_id: household.id,
      p_ops: [...today, ...tomorrow, single, ...pair].map((one) => one.op),
    });
  });

  test.afterAll(async () => {
    if (household.id) await deleteTestHousehold(household.id);
  });

  test('AC-015: after a swipe to the next day the row starts at its beginning, at once', async ({
    page,
  }) => {
    test.skip(!isPhone(page), 'the row scrolls sideways only on the phone');
    await openInHousehold(page, household);
    await contentReady(page);
    const row = tid(page, 'today-meals-row');
    await expect(tid(page, `today-meal-${ids.today[3]}`)).toBeAttached();
    await row.evaluate((node) => {
      node.scrollLeft = node.scrollWidth;
    });
    await expect.poll(() => row.evaluate((node) => node.scrollLeft)).toBeGreaterThan(100);

    // A finger swipes the page to the left on the section title: the next day.
    const cdp = await uprightTouch(page);
    const title = await tid(page, 'today-meals').boundingBox();
    const y = (title?.y ?? 0) + 12;
    const send = (type: 'touchStart' | 'touchMove' | 'touchEnd', x?: number) =>
      cdp.send('Input.dispatchTouchEvent', {
        type,
        touchPoints: x === undefined ? [] : [{ x, y, id: 1 }],
      });
    await send('touchStart', 320);
    for (let step = 1; step <= 8; step += 1) await send('touchMove', 320 - step * 30);
    await send('touchEnd');
    await expect(page).toHaveURL(new RegExp(`tag=${day(1)}`));
    await expect(tid(page, `today-meal-${ids.tomorrow[0]}`)).toBeVisible();
    // At once, not scrolled back: two frames later the row already stands at 0.
    await settle(page);
    expect(await tid(page, 'today-meals-row').evaluate((node) => node.scrollLeft)).toBe(0);
  });

  test('AC-016: "Eintrag" as text only where the card has room, else the symbol', async ({
    page,
  }) => {
    await openInHousehold(page, household);
    const button = (id: string) => tid(page, `today-entry-${id}`);
    const first = ids.today[0] ?? '';
    // 44 pt to tap, with or without the word.
    const tappable = async (id: string) =>
      expect((await button(id).boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44);
    await expect(button(first)).toHaveAccessibleName('Eintrag öffnen');
    await tappable(first);
    if (isPhone(page)) {
      // Four cards of 156 pt in a row: the symbol alone.
      await expect(button(first)).not.toContainText('Eintrag');
      await page.goto(`/?tag=${day(2)}`);
      // One card over the whole width: room for the word.
      await expect(button(ids.single)).toContainText('Eintrag');
      await expect(button(ids.single)).toHaveAccessibleName('Eintrag öffnen');
      await tappable(ids.single);
      // Two cards side by side (~170 pt each): the symbol alone again.
      await page.goto(`/?tag=${day(3)}`);
      await expect(button(ids.pair[0] ?? '')).toBeVisible();
      await expect(button(ids.pair[0] ?? '')).not.toContainText('Eintrag');
    } else {
      // Three columns beside the right column at 1440 px.
      await expect(button(first)).toContainText('Eintrag');
    }
  });
});
