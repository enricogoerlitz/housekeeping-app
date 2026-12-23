import { randomUUID } from 'node:crypto';

import type { Page } from '@playwright/test';

import {
  accessToken,
  createTestHousehold,
  day,
  deleteTestHousehold,
  expect,
  only,
  openInHousehold,
  rpc,
  settle,
  test,
  tid,
  toastMessage,
  unique,
} from './helpers';

// Spec 0082 — the overview on the phone and the desktop: a long title with its Zusatz keeps its
// lines while swiping between days (REQ-002), a Termin of a series opens from its symbol like a
// single entry (REQ-003) and is rated there (AC-008). Everything in a household of its own.

const SYNC = { timeout: 30_000 };
/** Words that fit the card: two lines, never cut to one. */
const SERIES_NOTE = 'Fitnessstudio Prenzlauer Berg mit Krafttraining';
/**
 * "(Schwimmsportleistungszentrum" is wider than a card's line: "Sport" on line 1, the rest cut
 * with "…" on line 2 (spec 0205, REQ-014).
 */
const SINGLE_NOTE = 'Schwimmsportleistungszentrum Friedrichshain';
const SERIES_TITLE = `Sport (${SERIES_NOTE})`;
const SINGLE_TITLE = `Sport (${SINGLE_NOTE})`;

interface Setup {
  household: { id: string; name: string };
  series: string;
  /** A single Termin of "Sport" today and tomorrow. */
  singles: [string, string];
}

/** A household with "Sport": a daily series from the day before yesterday and two single Termine. */
async function setUp(): Promise<Setup> {
  const household = { id: '', name: `Übersicht-Serie ${unique()}` };
  household.id = await createTestHousehold(household.name);
  const token = await accessToken('enrico');
  const [sport, series, today, tomorrow] = [randomUUID(), randomUUID(), randomUUID(), randomUUID()];
  const pulled = await rpc<{
    small: { households: { id: string; meal_slots: { id: string }[] }[] };
  }>(token, 'sync_pull', { p_request: { households: {} } });
  const slots = pulled.small.households.find((row) => row.id === household.id)?.meal_slots ?? [];
  const single = (id: string, offset: number) => ({
    kind: 'insert',
    table: 'meal_plan_entries',
    row: {
      id,
      date: day(offset),
      slot_id: slots[0]?.id,
      kind: 'activity',
      activity_id: sport,
      note: SINGLE_NOTE,
      eater_ids: [],
      sort: 0,
    },
  });
  await rpc(token, 'apply_changes', {
    p_household_id: household.id,
    p_ops: [
      { kind: 'insert', table: 'activities', row: { id: sport, name: 'Sport', name_key: 'sport' } },
      {
        kind: 'insert',
        table: 'activity_series',
        row: {
          id: series,
          activity_id: sport,
          rule: { type: 'weekly', every: 1, weekdays: [1, 2, 3, 4, 5, 6, 7] },
          starts_on: day(-2),
          slot_id: slots.at(-1)?.id,
          note: SERIES_NOTE,
          eater_ids: [],
          guests: 0,
        },
      },
      single(today, 0),
      single(tomorrow, 1),
    ],
  });
  return { household, series, singles: [today, tomorrow] };
}

/**
 * AC-004, AC-005, AC-008: the symbol of a Termin of the series opens that Termin, the one of a
 * single Termin its entry window; yesterday's Termin is rated there and stands in the calendar.
 */
async function opensAndRates(page: Page, setup: Setup) {
  const { series, singles } = setup;
  // AC-004: the Termin of the series today.
  await tid(page, `today-entry-${series}:${day(0)}`).click();
  await expect(tid(page, 'occurrence-sheet')).toBeVisible();
  await expect(tid(page, 'occurrence-sheet')).toContainText(SERIES_TITLE);
  await tid(page, 'occurrence-sheet-close').click();
  await expect(tid(page, 'occurrence-sheet')).toBeHidden();

  // AC-005: a single Termin opens as before.
  await tid(page, `today-entry-${singles[0]}`).click();
  await expect(tid(page, 'entry-sheet')).toBeVisible();
  await tid(page, 'entry-done').click();
  await expect(tid(page, 'entry-sheet')).toBeHidden();

  // AC-008: yesterday's Termin of the series, rated in its window, is an entry with the stars.
  await page.goto(`/?tag=${day(-1)}`);
  await tid(page, `today-entry-${series}:${day(-1)}`).click();
  await expect(tid(page, 'occurrence-sheet')).toBeVisible();
  await tid(page, 'occurrence-visit-stars-4').click();
  await expect(tid(page, 'occurrence-sheet')).toBeHidden();
  await expect(toastMessage(page)).toHaveText('★ 4 für Sport');
  await page.goto(`/kalender?tag=${day(-1)}`);
  await expect(
    page.locator('[data-testid^="entry-stars-"]').filter({ hasText: '4,0' }),
  ).toHaveCount(1, SYNC);

  // The other way on the overview: "Wie war's?" asks the Termin of the day before yesterday.
  await page.goto('/');
  await tid(page, `recap-${series}:${day(-2)}-stars-3`).click();
  await expect(toastMessage(page)).toContainText('★ 3 für Sport', SYNC);
  await page.goto(`/kalender?tag=${day(-2)}`);
  await expect(
    page.locator('[data-testid^="entry-stars-"]').filter({ hasText: '3,0' }),
  ).toHaveCount(1, SYNC);
}

test.describe('phone', () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } });
  only('phone');

  test('AC-003: a long title with Zusatz keeps its lines beside, during and after a day swipe', async ({
    page,
  }) => {
    test.setTimeout(120_000);
    const setup = await setUp();
    try {
      await openInHousehold(page, setup.household);
      await expect(tid(page, `today-meal-${setup.singles[0]}`)).toBeVisible(SYNC);
      await swipeWatched(page, -1, `tag=${day(1)}`);
      await swipeWatched(page, 1, '^(?!.*tag=)');
    } finally {
      await deleteTestHousehold(setup.household.id);
    }
  });

  test('AC-004, AC-005, AC-008: the symbol opens a Termin of the series and rates it', async ({
    page,
  }) => {
    test.setTimeout(120_000);
    const setup = await setUp();
    try {
      await openInHousehold(page, setup.household);
      await expect(tid(page, `today-meal-${setup.singles[0]}`)).toBeVisible(SYNC);
      await opensAndRates(page, setup);
    } finally {
      await deleteTestHousehold(setup.household.id);
    }
  });
});

test.describe('desktop', () => {
  only('desktop');

  test('AC-004, AC-005, AC-008: the symbol opens a Termin of the series and rates it', async ({
    page,
  }) => {
    test.setTimeout(120_000);
    const setup = await setUp();
    try {
      await openInHousehold(page, setup.household);
      await expect(tid(page, `today-meal-${setup.singles[0]}`)).toBeVisible(SYNC);
      await opensAndRates(page, setup);
    } finally {
      await deleteTestHousehold(setup.household.id);
    }
  });
});

interface Frame {
  title: string;
  /** The title as drawn, "\n" where the app breaks it itself. */
  drawn: string;
  preview: boolean;
  lines: string;
  height: number;
}

/**
 * Swipes one day (`direction` -1: to the next) with a finger held half way, so the neighbour is
 * drawn beside the day, then lets go; meanwhile every frame notes how each title is laid out.
 * Each title must show the same lines in every frame: beside, during and after the swipe.
 */
async function swipeWatched(page: Page, direction: -1 | 1, to: string) {
  await page.evaluate(
    (titles) => {
      const store = window as unknown as { __frames?: Frame[]; __recording?: boolean };
      const frames: Frame[] = [];
      store.__frames = frames;
      store.__recording = true;
      const tick = () => {
        if (!store.__recording) return;
        for (const node of document.querySelectorAll('div')) {
          const drawn = node.textContent ?? '';
          const title = drawn.replace(/\s+/g, ' ');
          if (node.childElementCount > 0 || !titles.includes(title)) continue;
          const style = getComputedStyle(node);
          frames.push({
            title,
            drawn,
            preview: node.closest('[data-testid^="tab-swipe-preview"]') !== null,
            lines: `${style.whiteSpace} ${style.getPropertyValue('-webkit-line-clamp')}`,
            height: Math.round(node.getBoundingClientRect().height),
          });
        }
        requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    },
    [SERIES_TITLE, SINGLE_TITLE],
  );
  // On the section's title: the cards below scroll sideways on their own.
  const box = await tid(page, 'today-meals').boundingBox();
  const x = direction < 0 ? 300 : 90;
  const y = (box?.y ?? 0) + 12;
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
  for (const dx of [6, 14, 30, 60, 100, 140, 170, 195, 220]) {
    await cdp.send('Input.dispatchTouchEvent', {
      type: 'touchMove',
      touchPoints: [{ x: x + direction * dx, y }],
    });
    await settle(page);
  }
  await expect(tid(page, `tab-swipe-preview-${direction < 0 ? 'next' : 'prev'}`)).toBeVisible();
  await page.waitForTimeout(300);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await expect(page).toHaveURL(new RegExp(to));
  await page.waitForTimeout(600);
  const frames = await page.evaluate(() => {
    const store = window as unknown as { __frames?: Frame[]; __recording?: boolean };
    store.__recording = false;
    return store.__frames ?? [];
  });
  expect(frames.some((frame) => frame.preview)).toBe(true);
  for (const title of [SERIES_TITLE, SINGLE_TITLE]) {
    const seen = frames.filter((frame) => frame.title === title);
    expect(seen.length, title).toBeGreaterThan(0);
    expect(new Set(seen.map((frame) => `${frame.lines} ${frame.height}`)), title).toEqual(
      new Set([`${seen[0]?.lines} ${seen[0]?.height}`]),
    );
  }
  // The long word goes to the second, cut line of the single Termin; the series breaks by itself.
  const single = frames.find((frame) => frame.title === SINGLE_TITLE);
  expect(single?.drawn).toBe(SINGLE_TITLE.replace(' ', '\n'));
  expect(single?.lines).toMatch(/ 2$/);
  const both = frames.find((frame) => frame.title === SERIES_TITLE);
  expect(both?.drawn).toBe(SERIES_TITLE);
  expect(both?.lines).toMatch(/ 2$/);
}
