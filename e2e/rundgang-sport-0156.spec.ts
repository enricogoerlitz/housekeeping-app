import { randomUUID } from 'node:crypto';

import type { Locator, Page } from '@playwright/test';

import { E2E_SPORT_PORT } from './global-setup';
import { expect, isPhone, settle, sql, test, tid, TODAY, unique } from './helpers';
import { seedIds } from './seed-ids';

// Spec 0156 on the Sport build: deleting asks without the accent and without ✕, „Geräte“ as one
// list, the circuit templates with ⋯ and the chosen one marked, „Fortschritt“ tidied, the bar
// marking where one is, the switch to Zuhause in the same tab, ⊕ as a plus, „Übung anlegen“.
// What it creates is named „Sport0156 …“ and deleted again, so it runs on a shared local database.

const SPORT = process.env.E2E_SPORT_URL ?? `http://127.0.0.1:${E2E_SPORT_PORT}`;
const PREFIX = 'Sport0156';
const SHOTS = process.env.E2E_SHOTS;
const HOUSEHOLD = seedIds['hh-demo'];

/**
 * A training of today with an exercise of eight sets: since spec 0233 „Fortschritt“ offers only
 * Sportarten someone did (REQ-001), with only the exercises trained in them (REQ-011).
 */
function insertTraining(): void {
  const exercises = [
    {
      id: randomUUID(),
      exerciseId: null,
      name: `${PREFIX} Rudern`,
      logType: 'weight_reps',
      sets: Array.from({ length: 8 }, () => ({
        id: randomUUID(),
        reps: 12,
        weightKg: 40,
        doneAt: `${TODAY}T08:00:00.000Z`,
      })),
    },
  ];
  sql(
    `insert into public.workouts
       (household_id, member_id, sport_key, name, date, duration_s, exercises, edited_at)
     values ('${HOUSEHOLD}', '${seedIds['m-enrico']}', 'strength', '${PREFIX} Kraft', '${TODAY}',
       2700, '${JSON.stringify(exercises)}'::jsonb, '${TODAY}T10:00:00Z');`,
  );
}

function removeTraining(): void {
  sql(
    `delete from public.workouts
     where household_id = '${HOUSEHOLD}' and name = '${PREFIX} Kraft';`,
  );
}

test.beforeAll(() => {
  removeTraining();
  insertTraining();
});
test.afterAll(removeTraining);

async function signIn(page: Page): Promise<void> {
  await page.goto(`${SPORT}/`);
  await tid(page, 'login-dev-enrico').click();
  await expect(tid(page, 'sport-today')).toBeVisible({ timeout: 60_000 });
}

async function shot(page: Page, name: string): Promise<void> {
  if (SHOTS) {
    const scheme = await page.evaluate(() =>
      matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light',
    );
    await page.screenshot({
      path: `${SHOTS}/${isPhone(page) ? 'phone' : 'desk'}-${scheme}-${name}.png`,
    });
  }
}

/** The colour a button shows its label or its fill in, to compare it with the accent. */
async function look(button: Locator): Promise<{ color: string; fill: string }> {
  return button.evaluate((element) => {
    const label = element.querySelector('div[dir="auto"], span') ?? element;
    let fill = 'rgba(0, 0, 0, 0)';
    for (let node: Element | null = element; node; node = node.parentElement) {
      const background = getComputedStyle(node).backgroundColor;
      if (background !== 'rgba(0, 0, 0, 0)') {
        fill = background;
        break;
      }
      if (node === element) continue;
      break;
    }
    return { color: getComputedStyle(label).color, fill };
  });
}

/**
 * Phones show the named button as text in the window's head, in the ink of the title instead of
 * the accent; wider screens as a button at its bottom, filled unlike the main button (`accent`).
 */
async function expectNotAccent(
  page: Page,
  dialog: string,
  accent: { color: string; fill: string },
): Promise<void> {
  const deleting = await look(tid(page, `${dialog}-confirm`));
  if (isPhone(page)) {
    const title = await tid(page, `${dialog}-title`).evaluate(
      (element) => getComputedStyle(element).color,
    );
    expect(deleting.color).toBe(title);
  } else expect(deleting.fill).not.toBe(accent.fill);
}

test('REQ-001, REQ-008: „Übung anlegen“, and deleting asks without accent and without ✕', async ({
  page,
}) => {
  await signIn(page);
  const phone = isPhone(page);
  const name = `${PREFIX} Übung ${unique()}`;

  // AC-016, AC-017: „Übung anlegen“ in the head, the window „Übung anlegen“ with „Anlegen“.
  await page.goto(`${SPORT}/sport/uebungen`);
  await expect(tid(page, 'sport-exercises')).toBeVisible({ timeout: 60_000 });
  await expect(tid(page, 'sport-exercises-new')).toHaveAttribute('aria-label', /Übung anlegen/);
  if (!phone) await expect(tid(page, 'sport-exercises-new')).toContainText('Übung anlegen');
  await tid(page, 'sport-exercises-new').click();
  await expect(tid(page, 'exercise-sheet-title')).toHaveText('Übung anlegen');
  const create = tid(page, 'exercise-save');
  await expect(create).toHaveText(/Anlegen/);
  await tid(page, 'exercise-name').fill(name);
  await tid(page, 'exercise-log-type-reps').click();
  const accent = await look(create);
  await create.click();
  await expect(tid(page, 'exercise-sheet')).toHaveCount(0);

  // AC-002 (phone) / AC-001 (desktop) for „Übung löschen“: no ✕, „Löschen“ not in the accent.
  await tid(page, 'sport-exercises-search-input').fill(name);
  await tid(page, 'sport-exercises-search').getByText(name, { exact: true }).first().click();
  await expect(tid(page, 'exercise-page')).toBeVisible();
  await tid(page, 'exercise-page-edit').click();
  await expect(tid(page, 'exercise-sheet-title')).toHaveText('Übung bearbeiten');
  await expect(tid(page, 'exercise-save')).toHaveText(/Speichern/);
  await tid(page, 'exercise-delete').click();
  const confirm = tid(page, 'exercise-delete-confirm-confirm');
  await expect(confirm).toHaveText('Löschen');
  await expect(tid(page, 'exercise-delete-confirm-close')).toHaveCount(0);
  await expect(tid(page, 'exercise-delete-confirm-cancel')).toBeVisible();
  await expectNotAccent(page, 'exercise-delete-confirm', accent);
  await shot(page, 'uebung-loeschen');
  await confirm.click();
  await expect(tid(page, 'exercise-page')).toHaveCount(0);

  // AC-001: „Vorlage löschen“ says the trainings stay.
  const template = `${PREFIX} Vorlage ${unique()}`;
  await page.goto(`${SPORT}/sport/trainings`);
  await expect(tid(page, 'sport-trainings')).toBeVisible({ timeout: 60_000 });
  await tid(page, 'sport-templates-add').click();
  await tid(page, 'template-create-name').fill(template);
  const save = tid(page, 'template-create-save');
  const main = await look(save);
  await save.click();
  await expect(tid(page, 'template-page')).toBeVisible();
  await tid(page, 'template-page-delete').click();
  await expect(tid(page, 'template-delete-message')).toHaveText(
    'Trainings aus dieser Vorlage bleiben erhalten.',
  );
  await expect(tid(page, 'template-delete-close')).toHaveCount(0);
  await expectNotAccent(page, 'template-delete', main);
  await shot(page, 'vorlage-loeschen');
  await tid(page, 'template-delete-confirm').click();
  await expect(tid(page, 'template-page')).toHaveCount(0);
});

test('REQ-002, REQ-003, REQ-008: „Geräte“ as one list, circuit templates with ⋯', async ({
  page,
}) => {
  await signIn(page);
  const phone = isPhone(page);

  // AC-016, AC-004.
  await page.goto(`${SPORT}/sport/uebungen?reiter=geraete`);
  await expect(tid(page, 'sport-equipment')).toBeVisible({ timeout: 60_000 });
  await expect(tid(page, 'sport-equipment-new')).toHaveAttribute('aria-label', /Gerät anlegen/);
  if (!phone) await expect(tid(page, 'sport-equipment-new')).toContainText('Gerät anlegen');
  const rows = tid(page, 'sport-equipment-list').locator('[data-testid^="sport-equipment-row-"]');
  await expect(rows.first()).toBeVisible();
  const first = await rows.nth(0).boundingBox();
  const second = await rows.nth(1).boundingBox();
  expect(first && second && second.y > first.y + first.height - 2).toBe(true);
  expect(first && first.height <= 72).toBe(true);
  await shot(page, 'geraete');

  // AC-005, AC-006: no trash in the row; ⋯ › „Löschen“ asks; the chosen template is marked.
  await page.goto(`${SPORT}/sport/timer`);
  await expect(tid(page, 'circuit-setup')).toBeVisible({ timeout: 60_000 });
  await expect(page.locator('[data-testid^="circuit-template-remove-"]')).toHaveCount(0);
  await tid(page, 'circuit-template-tabata-open').click();
  await expect(tid(page, 'circuit-template-tabata-chosen')).toBeVisible();
  await expect(tid(page, 'circuit-template-bauch-chosen')).toHaveCount(0);
  await tid(page, 'circuit-template-bauch-open').click();
  await expect(tid(page, 'circuit-template-bauch-chosen')).toBeVisible();
  await expect(tid(page, 'circuit-template-tabata-chosen')).toHaveCount(0);
  await tid(page, 'circuit-rounds-plus').click();
  await expect(page.locator('[data-testid$="-chosen"]:visible')).toHaveCount(0);
  await shot(page, 'zirkel-vorlagen');
  await tid(page, 'circuit-template-bauch-more').click();
  await tid(page, 'circuit-template-bauch-more-delete').click();
  await expect(tid(page, 'circuit-template-delete-close')).toHaveCount(0);
  await tid(page, 'circuit-template-delete-cancel').click();
  await expect(tid(page, 'circuit-template-bauch')).toBeVisible();
  await tid(page, 'circuit-template-bauch-more').click();
  await tid(page, 'circuit-template-bauch-more-delete').click();
  await tid(page, 'circuit-template-delete-confirm').click();
  await expect(tid(page, 'circuit-template-bauch')).toHaveCount(0);
});

test('REQ-004: „Fortschritt“ with whole sets, one line of heads and periods', async ({ page }) => {
  await signIn(page);
  await page.goto(`${SPORT}/sport/fortschritt?sportart=strength`);
  await expect(tid(page, 'sport-progress')).toBeVisible({ timeout: 60_000 });
  await tid(page, 'progress-exercise')
    .getByRole('radio', { name: `${PREFIX} Rudern` })
    .click();

  // AC-008: title and „Alle Übungen“ share their middle.
  const head = tid(page, 'progress-exercises').getByRole('heading').first();
  const all = tid(page, 'progress-all-exercises');
  const a = await head.boundingBox();
  const b = await all.boundingBox();
  expect(a && b && Math.abs(a.y + a.height / 2 - (b.y + b.height / 2)) <= 2).toBe(true);

  // AC-009: the periods on one line.
  const four = await tid(page, 'progress-range-4').boundingBox();
  const year = await tid(page, 'progress-range-52').boundingBox();
  expect(four && year && Math.abs(four.y - year.y) < 2).toBe(true);

  // AC-007: no cell of „Wdh. je Satz“ is cut with „…“ (text-overflow).
  const cells = page.locator('[data-testid="progress-table"] [data-testid$="-sets"]:visible');
  await expect(cells.first()).toContainText('12 · 12');
  for (let at = 0; at < (await cells.count()); at += 1) {
    const cut = await cells
      .nth(at)
      .evaluate((element) => element.scrollWidth > element.clientWidth + 1);
    expect(cut).toBe(false);
  }
  await shot(page, 'fortschritt');
});

test('REQ-005 to REQ-007: marks, the switch, ⊕', async ({ page, context }) => {
  await signIn(page);
  const phone = isPhone(page);
  const marked = phone
    ? page.locator('[data-testid^="tab-"][aria-current="page"]:visible')
    : page.locator('[data-testid^="nav-"][aria-current="page"]:visible');

  // AC-015: a plus, not ▶.
  if (phone) {
    const svg = await tid(page, 'tab-starten').innerHTML();
    expect(svg).toContain('M5 12h14');
  }

  // AC-010: the timer marks nothing.
  await page.goto(`${SPORT}/sport/timer`);
  await expect(tid(page, 'circuit-setup')).toBeVisible({ timeout: 60_000 });
  await settle(page);
  await expect(marked).toHaveCount(0);

  if (phone) {
    // AC-011: „Fortschritt“ › „Alle Übungen“ › an exercise keeps „Fortschritt“.
    await page.goto(`${SPORT}/sport/fortschritt?sportart=strength`);
    await expect(tid(page, 'sport-progress')).toBeVisible({ timeout: 60_000 });
    await tid(page, 'progress-all-exercises').click();
    await expect(tid(page, 'sport-exercises')).toBeVisible();
    await expect(tid(page, 'tab-fortschritt')).toHaveAttribute('aria-current', 'page');
    await tid(page, 'sport-exercises')
      .locator('[data-testid^="sport-exercises-row-"]')
      .first()
      .click();
    await expect(tid(page, 'exercise-page')).toBeVisible();
    await expect(tid(page, 'tab-fortschritt')).toHaveAttribute('aria-current', 'page');
    await shot(page, 'uebung-tab');
    // AC-012: opened directly.
    const url = page.url();
    await page.goto(url);
    await expect(tid(page, 'exercise-page')).toBeVisible({ timeout: 60_000 });
    await expect(tid(page, 'tab-fortschritt')).toHaveAttribute('aria-current', 'page');
  }

  // AC-013 (spec 0157): „Zu Zuhause“ is only in the settings, not in the head or the sidebar.
  await expect(tid(page, 'experience-switch')).toHaveCount(0);
  await page.goto(`${SPORT}/sport/einstellungen`);
  await tid(page, 'settings-other-experience').click();
  // It may open in a new tab or the same one: some tab of the context has left Sport.
  await expect
    .poll(() => context.pages().some((tab) => !tab.url().startsWith(SPORT)), { timeout: 30_000 })
    .toBe(true);
});
