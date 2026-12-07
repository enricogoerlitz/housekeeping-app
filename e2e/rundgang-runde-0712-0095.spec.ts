import type { Page } from '@playwright/test';

import {
  accessToken,
  ACTIVE,
  ENRICO,
  expect,
  forgetAcknowledgedNotices,
  freshSeed,
  NADJA,
  nestedSeedId,
  only,
  open,
  settle,
  supabaseFetch,
  test,
  tid,
} from './helpers';
import { seedIds } from './seed-ids';

// Spec 0095 — "Runde 07.12.: Kleinigkeiten": the plane for "Urlaub & Reisen", a chore of the
// overview that opens, who is there at recipes and restaurants in the week, "Alle bestätigen"
// that closes, long filter groups that fold, portions in the cooking mode and ingredients that
// open in the recipe editor. Every change stays in a draft or is put back.

freshSeed();

const LASAGNE = seedIds['rec-lasagne'];
const LASAGNE_TAGS = ['ofen', 'gäste', 'deftig'];
const MILCH = nestedSeedId('lasagne-i15');

/** The lucide "plane" (lucide-react-native 1.x). */
const PLANE_PATH = 'M17.8 19.2 16 11l3.5-3.5';

test.describe('desktop', () => {
  only('desktop');

  test('AC-001: the sidebar shows a plane in front of „Urlaub & Reisen“', async ({ page }) => {
    await open(page, '/');
    const entry = tid(page, 'nav-manage-trips');
    await expect(entry).toContainText('Urlaub & Reisen');
    const paths = await entry
      .locator('svg path')
      .evaluateAll((nodes) => nodes.map((node) => node.getAttribute('d') ?? ''));
    expect(paths.some((d) => d.startsWith(PLANE_PATH))).toBe(true);
  });
});

test.describe('phone', () => {
  only('phone');

  test('AC-002 / AC-003: a tap on a chore under „Zu tun“ opens its window without checking it', async ({
    page,
  }) => {
    await open(page, '/');
    const id = seedIds['chore-bad'];
    const row = tid(page, `today-chore-${id}`);
    await expect(row).toContainText('Bad putzen');
    await row.getByText('Bad putzen').click();
    const sheet = tid(page, 'chore-sheet');
    await expect(sheet).toBeVisible();
    await expect(sheet).toContainText('Bad putzen');
    await expect(tid(page, `today-chore-${id}-check`)).toHaveAttribute('aria-checked', 'false');

    await page.keyboard.press('Escape');
    await expect(sheet).toBeHidden();
    await expect(page).toHaveURL(/\/$/);
    await expect(tid(page, `today-chore-${id}`)).toBeVisible();
    await expect(tid(page, `today-chore-${id}-check`)).toHaveAttribute('aria-checked', 'false');
  });

  test('AC-004 / AC-005: the week names who is there at the Lasagne, nobody at the leftovers', async ({
    page,
  }) => {
    await open(page, '/kalender');
    const people = tid(page, `entry-people-${seedIds['plan-2']}`).first();
    await expect(people).toHaveText(`${ENRICO}, ${NADJA}`);
    await expect(tid(page, `entry-${seedIds['plan-reste']}`).first()).toBeVisible();
    await expect(tid(page, `entry-people-${seedIds['plan-reste']}`)).toHaveCount(0);
  });

  test.describe('notices', () => {
    // Acknowledging is kept on the server: before and after, the bell is as the seed has it.
    const forget = () => forgetAcknowledgedNotices(seedIds['m-enrico'], seedIds['hh-demo']);
    test.beforeEach(forget);
    test.afterEach(forget);

    test('AC-006: „Alle bestätigen“ closes the notices and the bell shows no number', async ({
      page,
    }) => {
      await open(page, '/');
      const bell = tid(page, 'notices-bell');
      await expect(bell).toBeVisible();
      await bell.click();
      const sheet = tid(page, 'notices-sheet');
      await expect(sheet).toBeVisible();
      await expect(tid(page, 'notices-list')).toBeVisible();
      await tid(page, 'notices-ack-all').click();
      await expect(sheet).toBeHidden();
      // On phones the bell goes when nothing is due (spec 0070, AC-043).
      await expect(tid(page, 'notices-bell')).toHaveCount(0);
    });
  });

  test.describe('long filter groups (REQ-005)', () => {
    const extraTags = Array.from({ length: 11 }, (_, at) => `zz-runde-${String(at + 1)}`);

    async function setLasagneTags(tags: string[]): Promise<void> {
      const response = await supabaseFetch(`/rest/v1/recipes?id=eq.${LASAGNE}`, {
        method: 'PATCH',
        token: await accessToken('enrico'),
        body: { tags },
      });
      expect(response.ok).toBe(true);
    }

    test.afterAll(async () => {
      await setLasagneTags(LASAGNE_TAGS);
    });

    const tagChips = (page: Page) =>
      page.locator(
        `[data-testid^="recipe-filter-tag-"]:not([data-testid="recipe-filter-tag-more"])${ACTIVE}`,
      );

    async function openFilter(page: Page): Promise<void> {
      await tid(page, 'recipe-filters-filter').click();
      await expect(tid(page, 'recipe-filter-tag')).toBeVisible();
    }

    test('AC-007 / AC-008 / AC-009: 25 tags show 20, unfold to 25, a chosen one stands in front', async ({
      page,
    }) => {
      // 14 tags of the demo plus 11 at the Lasagne: 25.
      await setLasagneTags([...LASAGNE_TAGS, ...extraTags]);
      await open(page, '/rezepte');
      await openFilter(page);
      await expect(tagChips(page)).toHaveCount(20);
      const more = tid(page, 'recipe-filter-tag-more');
      await expect(more).toHaveText('Mehr anzeigen (5)');

      await more.click();
      await expect(tagChips(page)).toHaveCount(25);
      await expect(more).toHaveText('Weniger anzeigen');

      // The last one (place 25) chosen: it stands in front of the 20 others.
      const last = tagChips(page).last();
      const lastId = await last.getAttribute('data-testid');
      await last.click();
      await more.click();
      await expect(more).toHaveText('Mehr anzeigen (4)');
      await expect(tagChips(page)).toHaveCount(21);
      await expect(tagChips(page).first()).toHaveAttribute('data-testid', lastId ?? '');
    });

    test('AC-010: with 20 or fewer tags there is no „Mehr anzeigen“', async ({ page }) => {
      await setLasagneTags(LASAGNE_TAGS);
      await open(page, '/rezepte');
      await openFilter(page);
      await expect(tagChips(page)).not.toHaveCount(0);
      await expect(tid(page, 'recipe-filter-tag-more')).toHaveCount(0);
      await expect(tid(page, 'recipe-filter-cuisine-more')).toHaveCount(0);
    });
  });

  test('AC-011 / AC-012: the cooking mode has the portions stepper, amounts and head follow it', async ({
    page,
  }) => {
    await open(page, `/rezept/${LASAGNE}/kochen`);
    const milch = tid(page, `cook-ingredient-${MILCH}`);
    await expect(milch).toContainText('500 ml');
    await expect(tid(page, 'servings-value')).toHaveText('4');
    await tid(page, 'servings-minus').click();
    await tid(page, 'servings-minus').click();
    await expect(tid(page, 'servings-value')).toHaveText('2');
    await expect(milch).toContainText('250 ml');
    await expect(tid(page, 'cook-subtitle')).toContainText('2 Portionen');
    await expect(page).toHaveURL(/portionen=2/);

    await tid(page, 'servings-minus').click();
    await expect(tid(page, 'servings-value')).toHaveText('1');
    await expect(tid(page, 'cook-subtitle')).toContainText('1 Portion');
    await expect(tid(page, 'servings-minus')).toBeDisabled();
  });

  test.describe('ingredients in the editor (REQ-007)', () => {
    async function edit(page: Page): Promise<void> {
      await open(page, `/rezept/${LASAGNE}`);
      await tid(page, 'recipe-edit').click();
      await expect(tid(page, 'recipe-group-Ragù')).toBeVisible();
    }
    const rowOpen = (page: Page, name: string) =>
      page.locator(`[data-testid^="recipe-rows-open-"]${ACTIVE}`).filter({ hasText: name });

    test('AC-013: a tap on „Rote Linsen“ opens „Zutat bearbeiten“ for it', async ({ page }) => {
      await edit(page);
      await rowOpen(page, 'Rote Linsen').click();
      const sheet = tid(page, 'ingredient-sheet');
      await expect(sheet).toBeVisible();
      await expect(sheet).toContainText('Zutat bearbeiten');
      await expect(tid(page, 'ingredient-article-chosen')).toContainText('Rote Linsen');
    });

    test('AC-014: ⋯ of „Béchamel“ → „Zutat hinzufügen“ opens „Zutat anlegen“ in that group', async ({
      page,
    }) => {
      await edit(page);
      await tid(page, 'recipe-group-menu-Béchamel').click();
      await tid(page, 'recipe-group-menu-Béchamel-add').click();
      const sheet = tid(page, 'ingredient-sheet');
      await expect(sheet).toBeVisible();
      await expect(sheet).toContainText('Zutat anlegen');
      await expect(tid(page, 'ingredient-group')).toHaveValue('Béchamel');
    });

    test('AC-015: dragging a row by its handle and letting go opens no window', async ({
      page,
    }) => {
      await edit(page);
      const row = rowOpen(page, 'Rote Linsen');
      const key = (await row.getAttribute('data-testid'))?.replace('recipe-rows-open-', '');
      const handle = tid(page, `recipe-rows-handle-${key ?? ''}`);
      const box = await handle.boundingBox();
      if (!box) throw new Error('no handle');
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
      await page.mouse.down();
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2 + 70, { steps: 10 });
      await page.mouse.up();
      await settle(page);
      await expect(tid(page, 'ingredient-sheet')).toHaveCount(0);
    });
  });
});
