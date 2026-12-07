import { expect, day, freshSeed, open, test, tid } from './helpers';
import { seedIds } from './seed-ids';

// Spec 0096: "bis" beside the time of an entry, smaller time selects, the Notiz in Markdown on the
// Übersicht, and "Duplizieren" of an entry. The seed plans "Eislaufen (Hohenschönhausen)" today
// in the morning, without a time.

freshSeed();

const EISLAUFEN = seedIds['plan-eislaufen-1'];

test('AC-001, AC-004, AC-007: "Eislaufen" 10:00–12:00 in the week and on the Übersicht; small selects; ✕ removes "bis"', async ({
  page,
}) => {
  await open(page, '/kalender');
  await tid(page, `entry-${EISLAUFEN}`).click();
  await expect(tid(page, 'entry-sheet')).toBeVisible();
  for (const id of ['hour', 'minute', 'until-hour', 'until-minute']) {
    const box = await tid(page, `entry-time-${id}`).boundingBox();
    expect(box?.height ?? 99).toBeLessThanOrEqual(40.5);
  }
  await tid(page, 'entry-time-hour').selectOption('10');
  await tid(page, 'entry-time-until-hour').selectOption('12');
  await tid(page, 'entry-done').click();
  await expect(tid(page, 'entry-sheet')).toBeHidden();
  await expect(tid(page, `entry-${EISLAUFEN}`)).toContainText('10:00–12:00');

  await open(page, '/');
  await expect(tid(page, `today-meal-${EISLAUFEN}`)).toContainText('Vormittag · 10:00–12:00');

  await open(page, '/kalender');
  await tid(page, `entry-${EISLAUFEN}`).click();
  await tid(page, 'entry-time-until-clear').click();
  await tid(page, 'entry-done').click();
  await expect(tid(page, 'entry-sheet')).toBeHidden();
  await expect(tid(page, `entry-${EISLAUFEN}`)).not.toContainText('–12:00');
  await expect(tid(page, `entry-${EISLAUFEN}`)).toContainText('10:00');
});

test('AC-008: the Notiz is typed as Markdown and reads formatted on the Übersicht', async ({
  page,
}) => {
  await open(page, '/');
  await tid(page, `today-entry-${EISLAUFEN}`).click();
  await tid(page, 'entry-notes-input').fill('**Tisch 4** reserviert\n\n- Ausweis mitnehmen');
  await tid(page, 'entry-done').click();
  await expect(tid(page, 'entry-sheet')).toBeHidden();

  await tid(page, `today-note-${EISLAUFEN}`).click();
  const text = tid(page, 'today-note-sheet-text');
  await expect(text).toContainText('Tisch 4 reserviert');
  await expect(text).toContainText('Ausweis mitnehmen');
  await expect(text).not.toContainText('**');
  const bold = text.getByText('Tisch 4', { exact: true });
  const look = (node: Element) => {
    const style = getComputedStyle(node);
    return `${style.fontFamily}|${style.fontWeight}`;
  };
  const paragraph = bold.locator('xpath=..');
  expect(await bold.evaluate(look)).not.toBe(await paragraph.evaluate(look));
});

test('AC-011 – AC-013: "Duplizieren" opens "Hinzufügen" with the values; another day plans a second "Eislaufen"', async ({
  page,
}) => {
  await open(page, '/kalender');
  await tid(page, `entry-${EISLAUFEN}`).click();
  await tid(page, 'entry-time-hour').selectOption('10');
  await tid(page, 'entry-duplicate').click();
  await expect(tid(page, 'entry-sheet')).toBeHidden();
  await expect(tid(page, 'add-entry-sheet')).toBeVisible();
  await expect(tid(page, 'add-entry-activity-chosen')).toContainText('Eislaufen');
  await expect(tid(page, 'add-entry-time-hour')).toHaveValue('10');
  await expect(tid(page, 'add-entry-note')).toHaveValue('Hohenschönhausen');

  // AC-013: closed without "Einplanen", nothing is added; the time saved on "Duplizieren" stays.
  await page.keyboard.press('Escape');
  await expect(tid(page, 'add-entry-sheet')).toBeHidden();
  await expect(tid(page, `entry-${EISLAUFEN}`)).toContainText('10:00');
  const tomorrow = tid(page, `day-block-${day(1)}`);
  await open(page, `/kalender?tag=${day(1)}`);
  await expect(tomorrow).toBeVisible();
  await expect(tomorrow).not.toContainText('Eislaufen');

  // AC-012: the duplicate on another day.
  await open(page, `/kalender?tag=${day(0)}`);
  await tid(page, `entry-${EISLAUFEN}`).click();
  await tid(page, 'entry-duplicate').click();
  await tid(page, `add-entry-day-${day(1)}`).click();
  await tid(page, 'add-entry-save').click();
  await expect(tid(page, 'add-entry-sheet')).toBeHidden();
  await open(page, `/kalender?tag=${day(1)}`);
  await expect(tomorrow).toContainText('Eislaufen (Hohenschönhausen) · 10:00');
  await open(page, `/kalender?tag=${day(0)}`);
  await expect(tid(page, `entry-${EISLAUFEN}`)).toBeVisible();
});
