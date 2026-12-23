import { randomUUID } from 'node:crypto';

import {
  accessToken,
  ACTIVE,
  createTestHousehold,
  day,
  deleteTestHousehold,
  expect,
  goOffline,
  openInHousehold,
  rpc,
  supabaseFetch,
  test,
  tid,
  unique,
} from './helpers';
import { seedIds } from './seed-ids';

// Spec 0098 "Kommentare": a comment beside the own stars of a visit, "Wie war's?" with stars and
// comment in one window, and "Kommentare" at the bottom of a recipe with the badge at the top.
// Everything happens in a household of its own; Nadja writes through the API.

const SYNC = { timeout: 30_000 };

test('AC-001 to AC-014: comments at a visit, in "Wie war\'s?" and at the recipe', async ({
  page,
}) => {
  test.setTimeout(180_000);
  const household = { id: '', name: `Kommentare ${unique()}` };
  household.id = await createTestHousehold(household.name, { withNadja: true });
  const token = await accessToken('enrico');
  const nadja = await accessToken('nadja');
  const [lasagne, mario, cooked, visited, hers] = [
    randomUUID(),
    randomUUID(),
    randomUUID(),
    randomUUID(),
    randomUUID(),
  ];
  try {
    const pulled = await rpc<{
      small: { households: { id: string; meal_slots: { id: string }[] }[] };
    }>(token, 'sync_pull', { p_request: { households: {} } });
    const slots = pulled.small.households.find((row) => row.id === household.id)?.meal_slots ?? [];
    const entry = (id: string, offset: number, target: Record<string, unknown>) => ({
      kind: 'insert',
      table: 'meal_plan_entries',
      row: { id, date: day(offset), slot_id: slots.at(-1)?.id, eater_ids: [], sort: 0, ...target },
    });
    await rpc(token, 'apply_changes', {
      p_household_id: household.id,
      p_ops: [
        { kind: 'insert', table: 'recipes', row: { id: lasagne, title: 'Lasagne', tags: [] } },
        { kind: 'insert', table: 'restaurants', row: { id: mario, name: 'Mario', tags: [] } },
        entry(cooked, -2, { kind: 'recipe', recipe_id: lasagne, portions: 2 }),
        entry(visited, -1, { kind: 'restaurant', restaurant_id: mario }),
      ],
    });
    // Nadja's own comment at the recipe; the server makes her its author.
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
    await openInHousehold(page, household);

    // AC-006, AC-007: a tap on "Mario" opens stars and comment; "Speichern" stays grey without
    // stars, then rates and comments in one go and the entry leaves the stack.
    await expect(tid(page, `recap-${visited}`)).toBeVisible(SYNC);
    // Vorschau-Feedback 07.12.: the free space of the card opens the window too (the bottom left
    // corner; the top right holds "Eintrag öffnen" since spec 0106).
    const card = tid(page, `recap-${visited}-card`);
    const box = await card.boundingBox();
    if (!box) throw new Error('card');
    await page.mouse.click(box.x + 12, box.y + box.height - 6);
    await expect(tid(page, 'recap-sheet')).toBeVisible();
    await expect(tid(page, 'recap-sheet-save')).toHaveAttribute('aria-disabled', 'true');
    await tid(page, 'recap-sheet-stars-4').click();
    await tid(page, 'recap-sheet-comment').fill('Super');
    await tid(page, 'recap-sheet-save').click();
    await expect(tid(page, `recap-${visited}`)).toHaveCount(0);
    // Stars and comment are two calls in a row; a reload would drop one still on its way.
    const comments = async (entryId: string): Promise<unknown> => {
      const response = await supabaseFetch(
        `/rest/v1/visit_ratings?entry_id=eq.${entryId}&select=member_id,stars,comment`,
        { token: nadja },
      );
      return response.json();
    };
    await expect
      .poll(() => comments(visited), SYNC)
      .toEqual([{ member_id: seedIds['m-enrico'], stars: 4, comment: 'Super' }]);
    await page.goto(`/restaurant/${mario}`);
    // Spec 0215, REQ-019: a visit's comment stands once, under "Kommentare".
    await expect(tid(page, 'restaurant-comments')).toContainText('Super', SYNC);
    await expect(tid(page, `restaurant-history-0-comment-${seedIds['m-enrico']}`)).toHaveCount(0);

    // Vorschau-Feedback 07.12.: a tap on the average brings the visits into view.
    await tid(page, 'restaurant-average-jump').click();
    await expect(tid(page, 'restaurant-history')).toBeInViewport();

    // AC-002: without own stars there is no "Kommentar".
    await page.goto(`/rezept/${lasagne}`);
    await expect(tid(page, 'recipe-history-0')).toBeVisible(SYNC);
    await expect(tid(page, 'recipe-history-0-comment')).toHaveCount(0);

    // AC-001: stars, then "Kommentar" with "Etwas zu salzig" under the stars.
    await tid(page, 'recipe-history-0-stars-4').click();
    await tid(page, 'recipe-history-0-comment').click();
    // AC-005: too long is said before anything is sent.
    await tid(page, 'recipe-history-0-comment-field-input').fill('a'.repeat(1001));
    await expect(page.getByText('Höchstens 1000 Zeichen')).toBeVisible();
    await expect(tid(page, 'recipe-history-0-comment-field-save')).toHaveAttribute(
      'aria-disabled',
      'true',
    );
    await tid(page, 'recipe-history-0-comment-field-input').fill('Etwas zu salzig');
    await tid(page, 'recipe-history-0-comment-field-save').click();
    await expect(tid(page, 'recipe-comments')).toContainText('Etwas zu salzig');
    await expect(tid(page, `recipe-history-0-comment-${seedIds['m-enrico']}`)).toHaveCount(0);

    // AC-001 for Nadja's device: the comment arrived at the server.
    await expect
      .poll(() => comments(cooked), SYNC)
      .toEqual([{ member_id: seedIds['m-enrico'], stars: 4, comment: 'Etwas zu salzig' }]);

    // AC-008: a comment at the recipe stands on top with "heute".
    await tid(page, 'recipe-comments-new-input').fill('Mit mehr Käse noch besser');
    await tid(page, 'recipe-comments-new-send').click();
    await expect(tid(page, 'recipe-comments-0-text')).toHaveText('Mit mehr Käse noch besser');
    await expect(tid(page, 'recipe-comments-0-meta')).toHaveText('heute');

    // AC-013: the direct ones newest first, then the visit's with its day and stars.
    await expect(tid(page, 'recipe-comments-1-text')).toHaveText('Lecker wie immer', SYNC);
    await expect(tid(page, 'recipe-comments-2-meta')).toContainText('Gekocht am');
    await expect(tid(page, 'recipe-comments-2-meta')).toContainText('★ 4');

    // AC-014: three comments: "3" at the top, a tap brings "Kommentare" into view.
    const atRecipe = async (): Promise<number> => {
      const response = await supabaseFetch(`/rest/v1/item_comments?recipe_id=eq.${lasagne}`, {
        token: nadja,
      });
      return ((await response.json()) as unknown[]).length;
    };
    await expect.poll(atRecipe, SYNC).toBe(2);
    await page.reload();
    await expect(tid(page, 'recipe-average-comments-count')).toHaveText('3', SYNC);
    await tid(page, 'recipe-average-comments').click();
    await expect(tid(page, 'recipe-comments')).toBeInViewport();

    // AC-011: Nadja's comment has no ⋯.
    await expect(tid(page, 'recipe-comments-1-more')).toHaveCount(0);

    // AC-009: editing shows the new text with "bearbeitet".
    await tid(page, 'recipe-comments-0-more').click();
    await tid(page, 'recipe-comments-0-more-edit').click();
    await tid(page, 'recipe-comments-0-edit-input').fill('Mit noch mehr Käse');
    await tid(page, 'recipe-comments-0-edit-save').click();
    await expect(tid(page, 'recipe-comments-0-text')).toHaveText('Mit noch mehr Käse');
    await expect(tid(page, 'recipe-comments-0-meta')).toHaveText('heute · bearbeitet', SYNC);

    // AC-010: deleting asks first.
    await tid(page, 'recipe-comments-0-more').click();
    await tid(page, 'recipe-comments-0-more-delete').click();
    await tid(page, 'confirm-delete-comment-confirm').click();
    await expect(page.getByText('Mit noch mehr Käse')).toHaveCount(0);

    // Spec 0146, REQ-001: the stars are no longer taken back here (no ×), the comment stays.
    await expect(tid(page, 'recipe-history-0-clear')).toHaveCount(0);

    // Offline: reading stays, writing is grey.
    await goOffline(page);
    await expect(page.locator(`[data-testid="recipe-comments-0-text"]${ACTIVE}`)).toHaveText(
      'Lecker wie immer',
    );
    await expect(tid(page, 'recipe-comments-new-input')).not.toBeEditable();
    await page.context().setOffline(false);
  } finally {
    await page.context().setOffline(false);
    await supabaseFetch('/rest/v1/rpc/remove_member', {
      method: 'POST',
      token,
      body: { household_id: household.id, profile_id: seedIds['m-nadja'] },
    });
    await deleteTestHousehold(household.id);
  }
});
