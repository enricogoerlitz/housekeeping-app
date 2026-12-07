import { randomUUID } from 'node:crypto';

import {
  accessToken,
  createTestHousehold,
  day,
  deleteTestHousehold,
  expect,
  openInHousehold,
  rpc,
  supabaseFetch,
  test,
  tid,
  toastMessage,
  unique,
} from './helpers';
import { seedIds } from './seed-ids';

// Spec 0099 "Reisen bewerten": "Wie war's?" asks for a trip that ended, the trip window shows the
// average and everyone's stars and comment; before the end only the hint, a draft nothing.
// Everything happens in a household of its own; Nadja rates through the API.

const SYNC = { timeout: 30_000 };

test('AC-001 to AC-007: "Mallorca" in "Wie war\'s?" and in the trip window', async ({ page }) => {
  test.setTimeout(150_000);
  const household = { id: '', name: `Reisen ${unique()}` };
  household.id = await createTestHousehold(household.name, { withNadja: true });
  const token = await accessToken('enrico');
  const nadja = await accessToken('nadja');
  const [mallorca, hamburg, draft] = [randomUUID(), randomUUID(), randomUUID()];
  const trip = (
    id: string,
    from: number,
    to: number,
    note: string,
    members: string[],
    more = {},
  ) => [
    {
      kind: 'insert',
      table: 'trips',
      row: { id, from_on: day(from), to_on: day(to), note, draft: false, ...more },
    },
    ...members.map((member) => ({
      kind: 'insert',
      table: 'trip_members',
      row: { id: randomUUID(), trip_id: id, member_id: member },
    })),
  ];
  try {
    const both = [seedIds['m-enrico'], seedIds['m-nadja']];
    await rpc(token, 'apply_changes', {
      p_household_id: household.id,
      p_ops: [
        ...trip(mallorca, -9, -2, 'Mallorca', both),
        ...trip(hamburg, 3, 5, 'Hamburg', both),
        ...trip(draft, -6, -3, 'Ostsee', [seedIds['m-enrico']], { draft: true }),
      ],
    });
    await rpc(nadja, 'set_trip_rating', { trip_id: mallorca, stars: 4, comment: 'Schön warm' });
    await openInHousehold(page, household);

    // AC-006: "Mallorca" with "Reise · bis vorgestern" in the stack; the draft is not asked.
    const row = `recap-trip:${mallorca}`;
    await expect(tid(page, row)).toBeVisible(SYNC);
    await expect(tid(page, `${row}-kind`)).toHaveText('Reise');
    await expect(tid(page, `${row}-day`)).toHaveText('bis vorgestern');
    await expect(tid(page, `recap-trip:${draft}`)).toHaveCount(0);

    // AC-001, AC-007: stars and comment in the window; the trip leaves the stack.
    await tid(page, `${row}-open`).click();
    await expect(tid(page, 'recap-sheet-title')).toHaveText('Mallorca');
    await tid(page, 'recap-sheet-stars-5').click();
    await tid(page, 'recap-sheet-comment').fill('Traumhaft');
    await tid(page, 'recap-sheet-save').click();
    await expect(toastMessage(page)).toHaveText('★ 5 für Mallorca');
    await expect(tid(page, row)).toHaveCount(0);

    // AC-001: the trip shows the average and everyone's stars and comment.
    await page.goto(`/reisen?reise=${mallorca}`);
    await expect(tid(page, 'trip-rating-average')).toHaveText('4,5', SYNC);
    await expect(tid(page, 'trip-rating-stars')).toHaveAttribute('aria-valuenow', '5');
    await expect(tid(page, `trip-rating-comment-${seedIds['m-enrico']}`)).toHaveText('Traumhaft');
    await expect(tid(page, `trip-rating-comment-${seedIds['m-nadja']}`)).toHaveText('Schön warm');

    // "Kommentar" changes the own comment, the stars stay.
    await tid(page, 'trip-rating-comment').click();
    await tid(page, 'trip-rating-comment-field-input').fill('Traumhaft, gerne wieder');
    await tid(page, 'trip-rating-comment-field-save').click();
    await expect(tid(page, `trip-rating-comment-${seedIds['m-enrico']}`)).toHaveText(
      'Traumhaft, gerne wieder',
    );
    const stored = async (): Promise<unknown> => {
      const response = await supabaseFetch(
        `/rest/v1/trip_ratings?trip_id=eq.${mallorca}&member_id=eq.${seedIds['m-enrico']}&select=stars,comment`,
        { token: nadja },
      );
      return response.json();
    };
    await expect.poll(stored, SYNC).toEqual([{ stars: 5, comment: 'Traumhaft, gerne wieder' }]);

    // AC-002: a trip ahead has only the hint.
    await page.goto(`/reisen?reise=${hamburg}`);
    await expect(tid(page, 'trip-rating-later')).toHaveText('Bewerten nach der Reise', SYNC);
    await expect(tid(page, 'trip-rating-stars')).toHaveCount(0);

    // AC-004: a draft has no stars.
    await page.goto(`/reisen?reise=${draft}`);
    await expect(tid(page, 'trip-window')).toBeVisible(SYNC);
    await expect(tid(page, 'trip-rating')).toHaveCount(0);
  } finally {
    await supabaseFetch('/rest/v1/rpc/remove_member', {
      method: 'POST',
      token,
      body: { household_id: household.id, profile_id: seedIds['m-nadja'] },
    });
    await deleteTestHousehold(household.id);
  }
});
