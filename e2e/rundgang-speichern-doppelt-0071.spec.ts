import { randomUUID } from 'node:crypto';

import {
  accessToken,
  createTestHousehold,
  deleteTestHousehold,
  expect,
  openInHousehold,
  rpc,
  test,
  tid,
  unique,
} from './helpers';

// Spec 0071, REQ-004: what a hurried finger does to saving and going back (03.12.2026).

test('AC-003: a second tap on "Speichern" does not open the editor again', async ({ page }) => {
  const household = { id: '', name: `Speichern ${unique()}` };
  household.id = await createTestHousehold(household.name);
  const recipe = randomUUID();
  try {
    await rpc(await accessToken('enrico'), 'apply_changes', {
      p_household_id: household.id,
      p_ops: [
        {
          kind: 'insert',
          table: 'recipes',
          row: { id: recipe, kind: 'recipe', title: 'Suppe', servings: 2 },
        },
      ],
    });
    await openInHousehold(page, household);
    await page.goto(`/rezept/${recipe}`);
    await tid(page, 'recipe-edit').click();
    await tid(page, 'recipe-edit-save').click();
    // ✎ comes to where "Speichern" was; the second tap meets it.
    await tid(page, 'recipe-edit').click();
    await page.waitForTimeout(300);
    await expect(tid(page, 'recipe-edit-save')).toHaveCount(0);
    // Meant a moment later it opens as always.
    await page.waitForTimeout(500);
    await tid(page, 'recipe-edit').click();
    await expect(tid(page, 'recipe-edit-save')).toBeVisible();
    // "Abbrechen" is no second tap: ✎ opens at once again.
    await tid(page, 'recipe-edit-cancel').click();
    await tid(page, 'recipe-edit').click();
    await expect(tid(page, 'recipe-edit-save')).toBeVisible();
  } finally {
    await deleteTestHousehold(household.id);
  }
});
