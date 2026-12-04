import { randomUUID } from 'node:crypto';

import {
  accessToken,
  createTestHousehold,
  day,
  deleteTestHousehold,
  expect,
  openInHousehold,
  settle,
  rpc,
  supabaseFetch,
  test,
  tid,
  unique,
} from './helpers';

// Spec 0082, REQ-001: a calendar entry with a title image, opened from the Übersicht, shows the
// image's frame in its final size from the first frame on, like the recipe page (spec 0071,
// REQ-012); nothing below it moves when the image arrives. A household of its own with an
// activity "Zoo" and its own photo, planned today; the photo is uploaded by the test.

const household = { id: '', name: `E2E Kalenderbild ${unique()}` };
const zoo = randomUUID();
const entryId = randomUUID();

test.beforeAll(async ({ browser }) => {
  household.id = await createTestHousehold(household.name);
  const token = await accessToken('enrico');
  const photo = `${household.id}/activities/${zoo}/${randomUUID()}.jpg`;
  const drawer = await browser.newPage();
  const dataUrl = await drawer.evaluate(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 640;
    canvas.height = 360;
    const context = canvas.getContext('2d');
    if (context) {
      context.fillStyle = '#3a7bc0';
      context.fillRect(0, 0, 640, 360);
    }
    return canvas.toDataURL('image/jpeg');
  });
  await drawer.close();
  const bytes = new Uint8Array(Buffer.from(dataUrl.split(',')[1] ?? '', 'base64'));
  for (const object of [photo, photo.replace(/\.jpg$/, '.thumb.jpg')]) {
    const response = await supabaseFetch(`/storage/v1/object/household-media/${object}`, {
      method: 'POST',
      token,
      body: bytes,
      headers: { 'content-type': 'image/jpeg' },
    });
    if (!response.ok) throw new Error(`upload failed: ${response.status}`);
  }
  const pulled = await rpc<{
    small: { households: { id: string; meal_slots: { id: string }[] }[] };
  }>(token, 'sync_pull', { p_request: { households: {} } });
  const slot = pulled.small.households
    .find((row) => row.id === household.id)
    ?.meal_slots.at(-1)?.id;
  await rpc(token, 'apply_changes', {
    p_household_id: household.id,
    p_ops: [
      {
        kind: 'insert',
        table: 'activities',
        row: { id: zoo, name: 'Zoo E2E', name_key: 'zoo e2e', photo_path: photo },
      },
      {
        kind: 'insert',
        table: 'meal_plan_entries',
        row: {
          id: entryId,
          date: day(0),
          slot_id: slot,
          kind: 'activity',
          activity_id: zoo,
          sort: 0,
        },
      },
    ],
  });
});

test.afterAll(async () => {
  if (household.id) await deleteTestHousehold(household.id);
});

test('AC-001: the title image stands in its final size at once; nothing below it moves when it loads', async ({
  page,
}) => {
  // A device that has not stored the photo; the photo itself waits until the test lets it go
  // (the card's preview passes).
  let release = () => {};
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route('**/storage/v1/object/**', async (route) => {
    if (!route.request().url().includes('.thumb.')) await held;
    await route.continue();
  });
  await openInHousehold(page, household);
  await tid(page, `today-entry-${entryId}`).click();
  await expect(tid(page, 'entry-sheet')).toBeVisible();

  const frame = tid(page, 'entry-photo');
  await expect(frame.getByRole('progressbar', { name: 'Foto wird geladen' })).toBeVisible();
  // Frame and button in one go, so both come from the same frame of the page.
  const layout = () =>
    frame.evaluate((node) => {
      const box = node.getBoundingClientRect();
      const below = node
        .closest('[data-testid="entry-sheet"]')
        ?.querySelector('[data-testid="entry-open-activity"]')
        ?.getBoundingClientRect();
      if (!below) throw new Error('"Aktivität öffnen" missing');
      return { top: box.top, width: box.width, height: box.height, gap: below.top - box.top };
    });
  // On the phone the sheet slides up first: measure once it stands still.
  let before = await layout();
  await expect(async () => {
    await settle(page);
    const now = await layout();
    const was = before;
    before = now;
    expect(now).toEqual(was);
  }).toPass();
  expect(before.height).toBeGreaterThan(100);

  release();
  await expect(frame.locator('img').first()).toHaveAttribute('src', /^blob:/, {
    timeout: 30_000,
  });
  await expect(frame.getByRole('progressbar')).toHaveCount(0);
  expect(await layout()).toEqual(before);
});
