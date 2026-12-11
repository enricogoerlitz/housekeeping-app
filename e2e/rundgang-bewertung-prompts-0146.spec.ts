import { randomUUID } from 'node:crypto';

import type { Page } from '@playwright/test';

import { fakeAgent } from './agent-fake';
import {
  accessToken,
  createTestHousehold,
  day,
  deleteTestHousehold,
  expect,
  goOffline,
  open,
  openInHousehold,
  rpc,
  secondDevice,
  setNetwork,
  supabaseFetch,
  test,
  tid,
  toastMessage,
} from './helpers';
import { seedIds } from './seed-ids';

// Spec 0146: a set rating is never deleted in the app (no ×, the stars still change), and every
// member pins prompts for herself; pinned ones stand on top of her list only. The ratings happen in
// a household of their own; the prompts are real rows of the demo household with the prefix
// "P0146", deleted afterwards.

const SYNC = { timeout: 30_000 };
const HOUSEHOLD = seedIds['hh-demo'];
const ENRICO = seedIds['m-enrico'];

// ---------- REQ-001: ratings ----------

test('AC-001, AC-002, AC-003, AC-005: no × beside the own stars; they still change, offline greyed', async ({
  page,
}) => {
  test.setTimeout(150_000);
  const household = { id: '', name: `P0146 Bewertung ${Date.now()}` };
  household.id = await createTestHousehold(household.name);
  const token = await accessToken('enrico');
  const [pizza, visit, ostsee] = [randomUUID(), randomUUID(), randomUUID()];
  try {
    const pulled = await rpc<{
      small: { households: { id: string; meal_slots: { id: string }[] }[] };
    }>(token, 'sync_pull', { p_request: { households: {} } });
    const slotId = pulled.small.households
      .find((row) => row.id === household.id)
      ?.meal_slots.at(-1)?.id;
    await rpc(token, 'apply_changes', {
      p_household_id: household.id,
      p_ops: [
        { kind: 'insert', table: 'restaurants', row: { id: pizza, name: 'P0146 Pizza', tags: [] } },
        {
          kind: 'insert',
          table: 'meal_plan_entries',
          row: {
            id: visit,
            date: day(-1),
            slot_id: slotId,
            kind: 'restaurant',
            restaurant_id: pizza,
            eater_ids: [],
            sort: 0,
          },
        },
        {
          kind: 'insert',
          table: 'trips',
          row: { id: ostsee, from_on: day(-6), to_on: day(-2), note: 'P0146 Ostsee', draft: false },
        },
        {
          kind: 'insert',
          table: 'trip_members',
          row: { id: randomUUID(), trip_id: ostsee, member_id: ENRICO },
        },
      ],
    });
    await rpc(token, 'set_trip_rating', { trip_id: ostsee, stars: 5, comment: null });
    await openInHousehold(page, household);

    // AC-001: rated in the entry window: the stars and "Kommentar" stand there, but no ×.
    await page.goto(`/kalender?tag=${day(-1)}&eintrag=${visit}`);
    await tid(page, 'entry-visit-stars-4').click(SYNC);
    await expect(tid(page, 'entry-visit-stars')).toHaveAttribute('aria-valuenow', '4');
    await expect(tid(page, 'entry-visit-comment')).toBeVisible();
    await expect(tid(page, 'entry-visit-clear')).toHaveCount(0);

    // AC-002: the stars still change, on the server too.
    await tid(page, 'entry-visit-stars-2').click();
    await expect(tid(page, 'entry-visit-stars')).toHaveAttribute('aria-valuenow', '2');
    await expect
      .poll(async () => {
        const response = await supabaseFetch(
          `/rest/v1/visit_ratings?entry_id=eq.${visit}&select=stars`,
          { token },
        );
        return response.json();
      }, SYNC)
      .toEqual([{ stars: 2 }]);
    await tid(page, 'entry-done').click();

    // AC-004: "Besuche" of the restaurant has no × either.
    await page.goto(`/restaurant/${pizza}`);
    await expect(tid(page, 'restaurant-history-0-stars')).toHaveAttribute(
      'aria-valuenow',
      '2',
      SYNC,
    );
    await expect(tid(page, 'restaurant-history-0-clear')).toHaveCount(0);

    // AC-003: the trip shows no ×, and 3 stars can be set.
    await page.goto(`/reisen?reise=${ostsee}`);
    await expect(tid(page, 'trip-rating-stars')).toHaveAttribute('aria-valuenow', '5', SYNC);
    await expect(tid(page, 'trip-rating-clear')).toHaveCount(0);
    await tid(page, 'trip-rating-stars-3').click();
    await expect(tid(page, 'trip-rating-stars')).toHaveAttribute('aria-valuenow', '3');
    await expect
      .poll(async () => {
        const response = await supabaseFetch(
          `/rest/v1/trip_ratings?trip_id=eq.${ostsee}&select=stars`,
          { token },
        );
        return response.json();
      }, SYNC)
      .toEqual([{ stars: 3 }]);

    // AC-005: offline the stars are greyed out, still without ×.
    await setNetwork(page.context(), false);
    await expect(tid(page, 'trip-rating-stars')).toHaveAttribute('aria-disabled', 'true');
    await expect(tid(page, 'trip-rating-stars')).toHaveAttribute(
      'aria-description',
      'Offline – zum Bearbeiten brauchst du Netz',
    );
    await expect(tid(page, 'trip-rating-clear')).toHaveCount(0);
  } finally {
    await page.context().setOffline(false);
    await deleteTestHousehold(household.id);
  }
});

// ---------- REQ-002, REQ-003: pinned prompts ----------

const created: string[] = [];

async function insertPrompt(who: 'enrico' | 'nadja', title: string): Promise<string> {
  const id = randomUUID();
  const response = await supabaseFetch('/rest/v1/saved_prompts', {
    method: 'POST',
    token: await accessToken(who),
    body: { id, household_id: HOUSEHOLD, title, prompt: `Text von ${title}` },
  });
  expect(response.ok, await response.text()).toBe(true);
  created.push(id);
  return id;
}

test.afterAll(async () => {
  const token = await accessToken('enrico');
  for (const id of created.splice(0)) {
    await supabaseFetch(`/rest/v1/saved_prompts?id=eq.${id}`, { method: 'DELETE', token });
  }
});

async function openPrompts(page: Page): Promise<void> {
  await tid(page, 'agent-attach').click();
  await tid(page, 'agent-attach-prompts').click();
  await expect(tid(page, 'agent-prompts')).toBeVisible();
}

/** The P0146 rows of the list from top to bottom. */
async function order(page: Page, ids: Record<string, string>): Promise<string[]> {
  const rows = await page
    .locator('[data-testid="agent-prompts-list"] [data-testid^="agent-prompt-"]')
    .evaluateAll((nodes) => nodes.map((node) => node.getAttribute('data-testid') ?? ''));
  const names = Object.fromEntries(
    Object.entries(ids).map(([name, id]) => [`agent-prompt-${id}`, name]),
  );
  return rows.flatMap((testId) => (names[testId] ? [names[testId]] : []));
}

async function pin(page: Page, id: string, label: 'Anpinnen' | 'Nicht mehr anpinnen') {
  await tid(page, `agent-prompt-${id}-more`).click();
  await expect(tid(page, `agent-prompt-${id}-more-pin`)).toHaveText(label);
  await tid(page, `agent-prompt-${id}-more-pin`).click();
}

test('AC-006, AC-007, AC-009, AC-010, AC-011: pins put prompts on top, only for the one who pinned', async ({
  page,
  browser,
}) => {
  test.setTimeout(120_000);
  const stamp = Date.now();
  const ids = {
    alpha: await insertPrompt('enrico', `P0146 Alpha ${stamp}`),
    beta: await insertPrompt('nadja', `P0146 Beta ${stamp}`),
    gamma: await insertPrompt('enrico', `P0146 Gamma ${stamp}`),
  };
  await fakeAgent(page);
  await open(page, '/ki-agent');
  await openPrompts(page);
  await expect(tid(page, `agent-prompt-${ids.gamma}`)).toBeVisible(SYNC);
  expect(await order(page, ids)).toEqual(['alpha', 'beta', 'gamma']);

  // AC-006, AC-009: Gamma first, then Nadja's Beta: the latest pin on top.
  await pin(page, ids.gamma, 'Anpinnen');
  await expect(toastMessage(page)).toHaveText(`„P0146 Gamma ${stamp}“ angepinnt`);
  await expect(tid(page, `agent-prompt-${ids.gamma}-pinned`)).toBeVisible();
  await pin(page, ids.beta, 'Anpinnen');
  await expect(tid(page, `agent-prompt-${ids.beta}-pinned`)).toBeVisible();
  await expect.poll(() => order(page, ids)).toEqual(['beta', 'gamma', 'alpha']);
  await expect
    .poll(async () => {
      const response = await supabaseFetch(
        `/rest/v1/saved_prompt_pins?prompt_id=in.(${ids.beta},${ids.gamma})&select=prompt_id`,
        { token: await accessToken('enrico') },
      );
      return ((await response.json()) as unknown[]).length;
    }, SYNC)
    .toBe(2);

  // AC-011: under "Meine" Gamma stays on top of Enrico's own.
  await tid(page, 'agent-prompts-filter-mine').click();
  await expect.poll(() => order(page, ids)).toEqual(['gamma', 'alpha']);
  await tid(page, 'agent-prompts-filter-all').click();

  // AC-010: Nadja's list is untouched by Enrico's pins, and she reads none of them.
  const nadja = await secondDevice(browser, 'nadja', { beforeLoad: fakeAgent });
  try {
    await open(nadja.page, '/ki-agent', 'nadja');
    await openPrompts(nadja.page);
    await expect(tid(nadja.page, `agent-prompt-${ids.gamma}`)).toBeVisible(SYNC);
    expect(await order(nadja.page, ids)).toEqual(['alpha', 'beta', 'gamma']);
    await expect(tid(nadja.page, `agent-prompt-${ids.gamma}-pinned`)).toHaveCount(0);
    const response = await supabaseFetch(
      `/rest/v1/saved_prompt_pins?prompt_id=eq.${ids.gamma}&select=member_id`,
      { token: await accessToken('nadja') },
    );
    expect(await response.json()).toEqual([]);
  } finally {
    await nadja.context.close();
  }

  // AC-007: unpinning puts Gamma back at its place by title.
  await pin(page, ids.gamma, 'Nicht mehr anpinnen');
  await expect(toastMessage(page)).toHaveText(`„P0146 Gamma ${stamp}“ nicht mehr angepinnt`);
  await expect(tid(page, `agent-prompt-${ids.gamma}-pinned`)).toHaveCount(0);
  await expect.poll(() => order(page, ids)).toEqual(['beta', 'alpha', 'gamma']);
});

test('AC-008: offline the pins stay on top, pinning is greyed out with the hint', async ({
  page,
}) => {
  const stamp = Date.now();
  const ids = {
    alpha: await insertPrompt('enrico', `P0146 Alpha offline ${stamp}`),
    zeta: await insertPrompt('enrico', `P0146 Zeta offline ${stamp}`),
  };
  await rpc(await accessToken('enrico'), 'set_saved_prompt_pin', {
    prompt_id: ids.zeta,
    pinned: true,
  });
  await fakeAgent(page);
  await open(page, '/ki-agent');
  await openPrompts(page);
  await expect(tid(page, `agent-prompt-${ids.zeta}-pinned`)).toBeVisible(SYNC);
  await page.keyboard.press('Escape');
  await expect(tid(page, 'agent-prompts')).toBeHidden();
  await goOffline(page);
  await openPrompts(page);
  await expect(tid(page, `agent-prompt-${ids.zeta}-pinned`)).toBeVisible();
  await expect.poll(() => order(page, ids)).toEqual(['zeta', 'alpha']);
  await tid(page, `agent-prompt-${ids.zeta}-more`).click();
  await expect(tid(page, `agent-prompt-${ids.zeta}-more-pin`)).toHaveAttribute(
    'aria-disabled',
    'true',
  );
  await expect(page.getByText('Offline – zum Bearbeiten brauchst du Netz').first()).toBeVisible();
});

test('AC-012, AC-013: a deleted prompt takes its pin along; signed out nobody reads pins', async () => {
  const token = await accessToken('enrico');
  const id = await insertPrompt('enrico', `P0146 Weg ${Date.now()}`);
  await rpc(token, 'set_saved_prompt_pin', { prompt_id: id, pinned: true });
  const anonymous = await supabaseFetch(`/rest/v1/saved_prompt_pins?prompt_id=eq.${id}`);
  expect(anonymous.ok ? await anonymous.json() : []).toEqual([]);
  await supabaseFetch(`/rest/v1/saved_prompts?id=eq.${id}`, { method: 'DELETE', token });
  const pins = await supabaseFetch(`/rest/v1/saved_prompt_pins?prompt_id=eq.${id}`, { token });
  expect(await pins.json()).toEqual([]);
});
