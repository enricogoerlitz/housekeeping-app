import { randomUUID } from 'node:crypto';

import {
  accessToken,
  createTestHousehold,
  deleteTestHousehold,
  expect,
  openInHousehold,
  rpc,
  supabaseFetch,
  test,
  tid,
} from './helpers';
import { seedIds } from './seed-ids';

// Spec 0109: a comment of a member who left stays as "Ehemaliges Mitglied", and every current member
// may delete it (never edit it). In a household of its own; Nadja writes, then leaves.

const SYNC = { timeout: 30_000 };

test('AC-001, AC-003: a comment of a member who left can be deleted, not edited', async ({
  page,
}) => {
  test.setTimeout(120_000);
  const household = { id: '', name: `Ehemalige ${String(Date.now())}` };
  household.id = await createTestHousehold(household.name, { withNadja: true });
  const token = await accessToken('enrico');
  const nadja = await accessToken('nadja');
  const [lasagne, hers] = [randomUUID(), randomUUID()];
  try {
    await rpc(token, 'apply_changes', {
      p_household_id: household.id,
      p_ops: [
        { kind: 'insert', table: 'recipes', row: { id: lasagne, title: 'Lasagne', tags: [] } },
      ],
    });
    await rpc(nadja, 'apply_changes', {
      p_household_id: household.id,
      p_ops: [
        {
          kind: 'insert',
          table: 'item_comments',
          row: { id: hers, recipe_id: lasagne, text: 'Lecker wie immer' },
        },
      ],
    });
    // Nadja leaves: her comment stays, without an author.
    await rpc(token, 'remove_member', {
      household_id: household.id,
      profile_id: seedIds['m-nadja'],
    });

    await openInHousehold(page, household);
    await page.goto(`/rezept/${lasagne}`);
    await expect(tid(page, 'recipe-comments-0-text')).toHaveText('Lecker wie immer', SYNC);
    await expect(tid(page, 'recipe-comments-0-author')).toHaveText('Ehemaliges Mitglied');

    // AC-003: only "Löschen", no "Bearbeiten".
    await tid(page, 'recipe-comments-0-more').click();
    await expect(tid(page, 'recipe-comments-0-more-edit')).toHaveCount(0);
    // AC-001: deleting asks first, then it is gone, also at the server.
    await tid(page, 'recipe-comments-0-more-delete').click();
    await tid(page, 'confirm-delete-comment-confirm').click();
    await expect(page.getByText('Lecker wie immer')).toHaveCount(0);
    await expect
      .poll(async () => {
        const response = await supabaseFetch(`/rest/v1/item_comments?id=eq.${hers}`, { token });
        return ((await response.json()) as unknown[]).length;
      }, SYNC)
      .toBe(0);
  } finally {
    await deleteTestHousehold(household.id);
  }
});
