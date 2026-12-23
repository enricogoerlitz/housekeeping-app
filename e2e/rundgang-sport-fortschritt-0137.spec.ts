import { randomUUID } from 'node:crypto';

import {
  addDays,
  isoWeekday,
  isoWeekNumber,
  minutesText,
  startOfWeek,
  weekChangeText,
} from '@housekeeping/core';
import type { Page } from '@playwright/test';

import { E2E_SPORT_PORT } from './global-setup';
import { expect, isPhone, sql, test, tid, TODAY } from './helpers';
import { seedIds } from './seed-ids';

// Spec 0137 „Heute mit Duell und Fortschritt“ on the Sport build. The trainings are named
// „Sport0137 …“ and inserted straight into the database (the walk-through reads, it writes nothing),
// with one weight entry of its own; all of it is deleted again, so it runs on a shared local
// database too. E2E_SPORT_URL points it at another Sport server (the self-test of the spec).

const SPORT = process.env.E2E_SPORT_URL ?? `http://127.0.0.1:${E2E_SPORT_PORT}`;
const PREFIX = 'Sport0137';
const ENRICO = seedIds['m-enrico'];
const NADJA = seedIds['m-nadja'];
const HOUSEHOLD = seedIds['hh-demo'];
const BENCH = `${PREFIX} Bankdrücken`;
const WEIGHT_ID = randomUUID();

/** Monday of the current week. */
const W = startOfWeek(TODAY);
const at = (offset: number) => addDays(W, offset);

function exercise(name: string, sets: [reps: number, kg: number][]) {
  return {
    id: randomUUID(),
    exerciseId: null,
    name,
    logType: 'weight_reps',
    sets: sets.map(([reps, weightKg]) => ({
      id: randomUUID(),
      reps,
      weightKg,
      doneAt: `${TODAY}T08:00:00.000Z`,
    })),
  };
}

interface Seed {
  member: string;
  date: string;
  minutes: number;
  sport?: string;
  bench?: [number, number][];
}

/** Enrico: bench press from 70 to 80 kg over four weeks in a row; Nadja: running and bench press. */
const TRAININGS: Seed[] = [
  { member: ENRICO, date: at(-140), minutes: 40, bench: [[8, 60]] },
  { member: ENRICO, date: at(-21), minutes: 50, bench: [[8, 70]] },
  { member: ENRICO, date: at(-14), minutes: 55, bench: [[8, 72.5]] },
  { member: ENRICO, date: at(-11), minutes: 50, bench: [[8, 75]] },
  { member: ENRICO, date: at(-7), minutes: 60, bench: [[5, 80]] },
  { member: ENRICO, date: W, minutes: 58 },
  {
    member: ENRICO,
    date: TODAY,
    minutes: 45,
    bench: [
      [8, 80],
      [8, 80],
    ],
  },
  { member: NADJA, date: at(-10), minutes: 40, bench: [[8, 45]] },
  { member: NADJA, date: at(-3), minutes: 40, bench: [[8, 47.5]] },
  { member: NADJA, date: W, minutes: 30, sport: 'running' },
];

function removeData(): void {
  sql(
    `delete from public.workouts where household_id = '${HOUSEHOLD}' and name like '${PREFIX}%';
     delete from public.weight_entries where id = '${WEIGHT_ID}';`,
  );
}

function insertData(): void {
  const rows = TRAININGS.map((seed, index) => {
    const exercises = JSON.stringify(seed.bench ? [exercise(BENCH, seed.bench)] : []);
    return `('${HOUSEHOLD}', '${seed.member}', '${seed.sport ?? 'strength'}', '${PREFIX} ${index}',
      '${seed.date}', ${seed.minutes * 60}, '${exercises}'::jsonb, '${seed.date}T10:00:00Z')`;
  });
  sql(
    `insert into public.workouts
       (household_id, member_id, sport_key, name, date, duration_s, exercises, edited_at)
     values ${rows.join(',\n')};
     insert into public.weight_entries (id, household_id, member_id, measured_on, weight_kg)
     values ('${WEIGHT_ID}', '${HOUSEHOLD}', '${ENRICO}', '${at(-8)}', 80);`,
  );
}

async function signIn(page: Page): Promise<void> {
  await page.goto(`${SPORT}/`);
  await tid(page, 'login-dev-enrico').click();
  await expect(tid(page, 'sport-today')).toBeVisible({ timeout: 60_000 });
}

/** The person filter: the chips on wide screens, the menu „Alle ▾“ on phones. */
async function choosePeople(page: Page, value: 'all' | string): Promise<void> {
  if (isPhone(page)) {
    await tid(page, 'sport-person-filter').click();
    await tid(page, `sport-person-filter-${value}`).click();
  } else {
    await tid(page, `sport-person-filter-${value}`).click();
  }
}

const KW = `KW ${isoWeekNumber(TODAY)}`;

/**
 * Finished trainings of others' walk-throughs on a shared database (none on a fresh one): their
 * count and minutes for a person from `from` to `to`, so the numbers below stay exact. Without a
 * Dauer a training counts its first to last tick, 1 min to 4 h (spec 0155, REQ-009).
 */
function others(
  member: string,
  from: string,
  to: string,
  sport?: string,
): { trainings: number; minutes: number } {
  const [count = '0', seconds = '0'] = sql(
    `select count(*), coalesce(sum(coalesce(w.duration_s, (
       select case when spread between 60 and 14400 then spread else 0 end from (
         select round(extract(epoch from max((st ->> 'doneAt')::timestamptz)
           - min((st ->> 'doneAt')::timestamptz))) as spread
         from jsonb_array_elements(w.exercises) ex, jsonb_array_elements(ex -> 'sets') st
         where st ->> 'doneAt' is not null) ticks))), 0)
     from public.workouts w
     where household_id = '${HOUSEHOLD}' and member_id = '${member}' and status = 'done'
       and date between '${from}' and '${to}' and coalesce(name, '') not like '${PREFIX}%'
       ${sport ? `and sport_key = '${sport}'` : ''};`,
  ).split('|');
  return { trainings: Number(count), minutes: Number(seconds) / 60 };
}

const week = (trainings: number, minutes: number) => ({
  trainings,
  minutes,
  volumeKg: 0,
  days: [],
});

test.describe.configure({ mode: 'serial' });
test.beforeAll(() => {
  removeData();
  insertData();
});
test.afterAll(removeData);

test('AC-001, AC-006, AC-010, AC-014, AC-018 to AC-020: the duel on „Heute“', async ({ page }) => {
  await signIn(page);
  await choosePeople(page, 'all');
  const duel = tid(page, 'sport-duel');
  await expect(tid(page, 'sport-duel-title')).toHaveText(`Duell · ${KW}`);
  // Enrico this week: Monday 58 min and today 45 min with 2 × 8 × 80 kg.
  // Others may add or remove trainings meanwhile: each try reads them again.
  await expect(async () => {
    const mine = others(ENRICO, W, TODAY);
    const before = others(ENRICO, at(-7), addDays(TODAY, -7));
    const minutes = Math.round(103 + mine.minutes);
    expect(await tid(page, `sport-duel-${ENRICO}-count`).textContent()).toBe(
      String(2 + mine.trainings),
    );
    expect(await tid(page, `sport-duel-${ENRICO}-numbers`).textContent()).toMatch(
      new RegExp(`^${minutesText(minutes)} · Volumen \\d`),
    );
    // AC-010: last week up to today's weekday: Monday's 60 min.
    expect(await tid(page, `sport-duel-${ENRICO}-change`).textContent()).toBe(
      weekChangeText(
        week(2 + mine.trainings, minutes),
        week(1 + before.trainings, Math.round(60 + before.minutes)),
      ),
    );
  }).toPass({ timeout: 30_000 });
  await expect(tid(page, `sport-duel-${ENRICO}-streak`)).toHaveText('4 Wochen in Folge');
  await expect(tid(page, `sport-duel-day-${ENRICO}-1-on`)).toBeVisible();
  await expect(tid(page, `sport-duel-day-${ENRICO}-${isoWeekday(TODAY)}-on`)).toBeVisible();
  const hers = others(NADJA, W, TODAY);
  await expect(tid(page, `sport-duel-${NADJA}-count`)).toHaveText(String(1 + hers.trainings));
  await expect(tid(page, `sport-duel-${NADJA}-numbers`)).toHaveText(
    new RegExp(`^${minutesText(Math.round(30 + hers.minutes))}`),
  );
  await expect(tid(page, `sport-duel-day-${NADJA}-1-on`)).toBeVisible();
  await expect(duel).not.toContainText('Vorsprung');

  // AC-014: the newest Bestwerte, Enrico's 80 kg × 8 today first.
  const bests = tid(page, 'sport-bests');
  await expect(bests).toContainText(BENCH);
  await expect(bests).toContainText('80 kg × 8 · Enrico (Test)');
  await expect(bests).toContainText('47,5 kg × 8 · Nadja (Test)');

  if (isPhone(page)) {
    // AC-020: one column, no bars.
    await expect(tid(page, 'sport-today-weeks')).toHaveCount(0);
    const duelBox = await duel.boundingBox();
    // Spec 0150, REQ-010: the timer section is gone; „Training starten“ stands above the duel and
    // „Zuletzt“ below it.
    await expect(tid(page, 'sport-timer-section')).toHaveCount(0);
    const quickBox = await tid(page, 'sport-quick').boundingBox();
    expect(quickBox!.y).toBeLessThan(duelBox!.y);
    const recentBox = await tid(page, 'sport-recent').boundingBox();
    expect(recentBox!.y).toBeGreaterThan(duelBox!.y);
  } else {
    // AC-018: the duel with the training time beside it in one row.
    // Spec 0150, REQ-010: Bestwerte and „Zuletzt“ now stand below the row, no longer beside it.
    const duelBox = await duel.boundingBox();
    const weeksBox = await tid(page, 'sport-today-weeks').boundingBox();
    expect(Math.abs(duelBox!.y - weeksBox!.y)).toBeLessThan(4);
    expect(weeksBox!.x).toBeGreaterThan(duelBox!.x + duelBox!.width - 4);
    const bestsBox = await bests.boundingBox();
    expect(bestsBox!.y).toBeGreaterThan(duelBox!.y + duelBox!.height - 4);
    await expect(tid(page, 'sport-timer-section')).toHaveCount(0);
    // AC-019
    const e8 = others(ENRICO, at(-49), TODAY);
    const n8 = others(NADJA, at(-49), TODAY);
    // Spec 0155, REQ-009: „Trainings“ first, „Minuten“ on a tap.
    await expect(tid(page, 'sport-today-weeks-bars')).toHaveAttribute(
      'aria-label',
      `Trainings je Woche: Enrico (Test) ${6 + e8.trainings} Trainings, Nadja (Test) ${3 + n8.trainings} Trainings in 8 Wochen`,
    );
    await tid(page, 'sport-today-weeks-measure-minutes').click();
    await expect(tid(page, 'sport-today-weeks-bars')).toHaveAttribute(
      'aria-label',
      `Minuten je Woche: Enrico (Test) ${minutesText(Math.round(318 + e8.minutes))}, Nadja (Test) ${minutesText(Math.round(110 + n8.minutes))} in 8 Wochen`,
    );
  }
});

test('AC-022, AC-023: „Nur ich“ is kept, also after a reload', async ({ page }) => {
  await signIn(page);
  await choosePeople(page, ENRICO);
  await expect(tid(page, 'sport-duel-title')).toHaveText(`Meine Woche · ${KW}`);
  await expect(tid(page, `sport-duel-${NADJA}`)).toHaveCount(0);
  await expect(tid(page, 'sport-bests')).not.toContainText('Nadja');
  await page.reload();
  await expect(tid(page, 'sport-duel-title')).toHaveText(`Meine Woche · ${KW}`, {
    timeout: 60_000,
  });
  // Spec 0233, AC-003, REQ-011: the exercises and their table stand under „Krafttraining“.
  await page.goto(`${SPORT}/sport/fortschritt?sportart=strength`);
  await expect(tid(page, 'progress-table')).toBeVisible({ timeout: 60_000 });
  await expect(tid(page, 'progress-table')).not.toContainText('Person');
  await choosePeople(page, 'all');
  await expect(tid(page, 'progress-table')).toContainText('Person');
});

test('AC-025 to AC-030, AC-032 to AC-036: „Fortschritt“', async ({ page }) => {
  await signIn(page);
  // AC-035, AC-036: the way there.
  if (isPhone(page)) {
    await tid(page, 'tab-fortschritt').click();
    await expect(tid(page, 'tab-fortschritt')).toHaveAttribute('aria-current', 'page');
  } else {
    // Spec 0152, AC-001: one of the five entries of the sidebar.
    await tid(page, 'nav-fortschritt').click();
  }
  await expect(tid(page, 'sport-progress')).toBeVisible();
  await choosePeople(page, 'all');

  // Spec 0233, REQ-001, REQ-002: it opens with „Überblick“, every Sportart per person; the
  // exercises stand under theirs.
  await expect(tid(page, 'progress-exercises')).toHaveCount(0);
  await expect(tid(page, `progress-sports-${ENRICO}-strength`)).toBeVisible();
  await expect(tid(page, `progress-sports-${NADJA}-running`)).toBeVisible();
  await tid(page, 'progress-sport-strength').click();

  // AC-025: Bankdrücken is chosen, Enrico from 70 to 80 kg in 12 weeks.
  await tid(page, 'progress-exercise').getByRole('radio', { name: BENCH }).click();
  await expect(tid(page, 'progress-chart-title')).toHaveText('Bestes Gewicht je Training');
  await expect(tid(page, `progress-value-${ENRICO}`)).toHaveText('80 kg');
  await expect(tid(page, `progress-change-${ENRICO}`)).toHaveText(/^\+10 kg seit /);
  await expect(tid(page, `progress-value-${NADJA}`)).toHaveText('47,5 kg');
  // AC-030: two lines on one axis, the table with the person.
  await expect(tid(page, 'progress-chart')).toHaveAttribute(
    'aria-label',
    'Gewicht: Enrico (Test) von 70 kg auf 80 kg; Nadja (Test) von 45 kg auf 47,5 kg',
  );
  await expect(tid(page, 'progress-table')).toContainText('Person');
  // Spec 0152, AC-029: „8 · 8“ under „Wdh. je Satz“.
  await expect(tid(page, 'progress-table')).toContainText('Wdh. je Satz');
  await expect(tid(page, 'progress-table')).toContainText('8 · 8');

  // AC-026
  await tid(page, 'progress-metric-oneRm').click();
  await expect(tid(page, 'progress-chart-title')).toContainText('geschätzt nach Epley');
  await expect(tid(page, `progress-value-${ENRICO}`)).toHaveText('≈ 101,5 kg');
  // AC-028
  await tid(page, 'progress-metric-volume').click();
  await expect(tid(page, `progress-value-${ENRICO}`)).toHaveText('3,4 t');
  // AC-029
  await tid(page, 'progress-metric-relative').click();
  await expect(tid(page, `progress-value-${ENRICO}`)).toHaveText('1,27 ×');
  await expect(tid(page, 'progress-chart-empty')).toHaveCount(0);

  // AC-033: the training 20 weeks ago only in „6 Monate“.
  await tid(page, 'progress-metric-weight').click();
  await expect(tid(page, `progress-change-${ENRICO}`)).toHaveText(/^\+10 kg seit /);
  await tid(page, 'progress-range-26').click();
  await expect(tid(page, `progress-change-${ENRICO}`)).toHaveText(/^\+20 kg seit /);
  await tid(page, 'progress-range-12').click();

  // AC-032: the sums of the range per person; since spec 0233 those of the Sportart, said by
  // „Je Woche“ (Nadja's run does not count here).
  const e12 = others(ENRICO, at(-77), TODAY, 'strength');
  const n12 = others(NADJA, at(-77), TODAY, 'strength');
  await expect(tid(page, 'progress-weeks-bars')).toHaveAttribute(
    'aria-label',
    `Trainings je Woche: Enrico (Test) ${6 + e12.trainings} Trainings, Nadja (Test) ${2 + n12.trainings} Trainings in 12 Wochen`,
  );
  await tid(page, 'progress-weeks-measure-minutes').click();
  await expect(tid(page, 'progress-weeks-bars')).toHaveAttribute(
    'aria-label',
    `Minuten je Woche: Enrico (Test) ${minutesText(Math.round(318 + e12.minutes))}, Nadja (Test) ${minutesText(Math.round(80 + n12.minutes))} in 12 Wochen`,
  );

  // AC-034: spec 0233, Entscheidung 4: no card „Körper“ any more, the tab stands right above.
  await expect(tid(page, `progress-body-${ENRICO}`)).toHaveCount(0);
  await tid(page, 'sport-progress-tab-koerper').click();
  await expect(tid(page, 'sport-body')).toBeVisible();
  await expect(page).toHaveURL(/\/sport\/fortschritt\?(.*&)?reiter=koerper(&|$)/);
  await expect(tid(page, 'body-weight-last')).toHaveText('80 kg');
});
