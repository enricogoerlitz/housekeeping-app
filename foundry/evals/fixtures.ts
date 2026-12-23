// Spec 0112: the test data of the catalogue in the seeded local test household. Created as the
// test person through the API (RLS), every row it creates is written to the state file at once,
// and `--cleanup` deletes exactly those rows again. A row that already exists with the same name
// is used as it is and never deleted.
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';

import { normalizeText } from '@housekeeping/core';

import { daysFrom, type FixtureKey, type SeedKey } from './cases';
import type { Local } from './local';

type Amount = [article: string, text: string, qty?: number, unit?: string];

interface RecipeFixture {
  title: string;
  servings: number;
  ingredients: Amount[];
  steps: string[];
}

/** Spec 0128: the rows of the change cases K18 and K19, not recipes; spec 0165: a collection. */
type ChangeFixture =
  | 'zahnarzt'
  | 'zahnarztTermin'
  | 'kaiserbad'
  | 'grundmann'
  | 'burgermeister'
  | 'silvester'
  | PlanFixture
  | ChoreFixture;

/** Spec 0214: K44, K46 and K47. */
type ChoreFixture = 'treppe';

/** Spec 0210: Termine of K40 and K42. */
type PlanFixture = 'kaiserbadTermin' | 'pancakesThursday' | 'pancakesSaturday' | 'kochtHeute';

const RESTAURANTS: Record<'kaiserbad' | 'grundmann' | 'burgermeister', [string, string]> = {
  kaiserbad: ['Kaiserbad', 'Karl-Heine-Str. 93, 04229 Leipzg'],
  grundmann: ['Café Grundmann', 'August-Bebel-Str. 2, 04275 Leipizg'],
  burgermeister: ['Burgermeister Kreuzberg', 'Oberbaumstr. 8, 10997 Berlin'],
};

const RECIPES: Record<Exclude<FixtureKey, 'dbFahrt' | ChangeFixture>, RecipeFixture> = {
  pancakes: {
    title: 'Pancakes',
    servings: 2,
    ingredients: [
      ['Mehl', '200 g', 200, 'g'],
      ['Milch', '300 ml', 300, 'ml'],
      ['Eier', '2', 2],
      ['Butter', '3 EL', 3, 'EL'],
      ['Zucker', '1 EL', 1, 'EL'],
      ['Backpulver', '2 TL', 2, 'TL'],
      ['Salz', '1 Prise', 1, 'Prise'],
    ],
    steps: ['Alles verrühren.', 'In der Pfanne portionsweise ausbacken.'],
  },
  focaccia: {
    title: 'Focaccia genovese',
    servings: 4,
    ingredients: [
      ['Mehl', '500 g', 500, 'g'],
      ['Hefe', '7 g', 7, 'g'],
      ['Olivenöl', '60 ml', 60, 'ml'],
      ['Salz', '10 g', 10, 'g'],
    ],
    steps: [
      'Teig kneten und über Nacht gehen lassen.',
      'Aufs Blech drücken, Mulden formen, backen.',
    ],
  },
  olivensalat: {
    title: 'Olivensalat',
    servings: 4,
    ingredients: [
      ['Oliven', '200 g', 200, 'g'],
      ['Tomaten', '2', 2],
      ['Rosmarin', '1 Zweig', 1, 'Zweig'],
      ['Olivenöl', '2 EL', 2, 'EL'],
    ],
    steps: ['Oliven halbieren, Tomaten würfeln, mit Öl und Rosmarin mischen.'],
  },
  olivenDip: {
    title: 'Oliven-Parmesan-Dip',
    servings: 4,
    ingredients: [
      ['Oliven', '100 g', 100, 'g'],
      ['Parmesan', '50 g', 50, 'g'],
      ['Joghurt', '150 g', 150, 'g'],
      ['Knoblauch', '1 Zehe', 1, 'Zehe'],
    ],
    steps: ['Alles fein pürieren.'],
  },
  thaiCurry: {
    title: 'Grünes Thai-Curry',
    servings: 2,
    ingredients: [
      ['Kokosmilch', '400 ml', 400, 'ml'],
      ['Currypaste', '2 EL', 2, 'EL'],
      ['Paprika', '1', 1],
      ['Reis', '200 g', 200, 'g'],
    ],
    steps: ['Paste anrösten, Kokosmilch und Gemüse dazu, köcheln lassen.'],
  },
  kichererbsenCurry: {
    title: 'Kichererbsen-Curry',
    servings: 2,
    ingredients: [
      ['Kichererbsen', '1 Dose', 1, 'Dose'],
      ['Kokosmilch', '400 ml', 400, 'ml'],
      ['Currypaste', '1 EL', 1, 'EL'],
      ['Tomaten', '2', 2],
    ],
    steps: ['Alles zusammen 20 Minuten köcheln lassen.'],
  },
  spinatQuiche: {
    title: 'Spinat-Quiche',
    servings: 4,
    ingredients: [
      ['Spinat', '1 Packung', 1, 'Packung'],
      ['Eier', '3', 3],
      ['Sahne', '200 ml', 200, 'ml'],
      ['Mehl', '200 g', 200, 'g'],
      ['Butter', '100 g', 100, 'g'],
    ],
    steps: ['Mürbeteig backen, Füllung darauf, 40 Minuten backen.'],
  },
  rahmspinat: {
    title: 'Rahmspinat',
    servings: 2,
    ingredients: [
      ['Spinat', '2 Packungen', 2, 'Packung'],
      ['Sahne', '100 ml', 100, 'ml'],
      ['Knoblauch', '1 Zehe', 1, 'Zehe'],
    ],
    steps: ['Spinat dünsten, Sahne dazu, abschmecken.'],
  },
  spinatTaschen: {
    title: 'Spinat-Feta-Taschen',
    servings: 4,
    ingredients: [
      ['Spinat', '1 Packung', 1, 'Packung'],
      ['Feta', '200 g', 200, 'g'],
      ['Mehl', '300 g', 300, 'g'],
    ],
    steps: ['Teig ausrollen, füllen, falten, backen.'],
  },
  spinatSmoothie: {
    title: 'Grüner Smoothie',
    servings: 1,
    ingredients: [
      ['Spinat', '1 Handvoll', 1, 'Handvoll'],
      ['Joghurt', '150 g', 150, 'g'],
    ],
    steps: ['Alles mixen.'],
  },
  spinatSalat: {
    title: 'Spinatsalat',
    servings: 2,
    ingredients: [
      ['Spinat', '150 g', 150, 'g'],
      ['Tomaten', '2', 2],
      ['Feta', '100 g', 100, 'g'],
    ],
    steps: ['Spinat waschen, mit Tomaten und Feta anrichten.'],
  },
};

const ARTICLES = [
  ...new Set(Object.values(RECIPES).flatMap((recipe) => recipe.ingredients.map(([name]) => name))),
];

export interface Created {
  table: 'recipes' | 'activities' | 'restaurants' | 'meal_plan_entries' | 'chores';
  id: string;
}

const headers = (local: Local) => ({
  apikey: local.anon,
  Authorization: `Bearer ${local.jwt}`,
  'Content-Type': 'application/json',
});

async function get<T>(local: Local, path: string): Promise<T[]> {
  const res = await fetch(`${local.base}/rest/v1/${path}`, { headers: headers(local) });
  if (!res.ok) throw new Error(`read ${path.split('?')[0]} ${res.status}`);
  return (await res.json()) as T[];
}

async function insert(local: Local, table: string, row: Record<string, unknown>): Promise<void> {
  const res = await fetch(`${local.base}/rest/v1/${table}`, {
    method: 'POST',
    headers: { ...headers(local), Prefer: 'return=minimal' },
    body: JSON.stringify(row),
  });
  if (!res.ok)
    throw new Error(`insert ${table} ${res.status}: ${(await res.text()).slice(0, 300)}`);
}

const household = (local: Local) => `household_id=eq.${local.householdId}`;
const quoted = (value: string) => `"${value.replace(/"/g, '\\"')}"`;

async function recipeId(local: Local, title: string): Promise<string | undefined> {
  const rows = await get<{ id: string }>(
    local,
    `recipes?${household(local)}&title=eq.${encodeURIComponent(title)}&select=id&limit=1`,
  );
  return rows[0]?.id;
}

async function activityId(local: Local, name: string): Promise<string | undefined> {
  const rows = await get<{ id: string }>(
    local,
    `activities?${household(local)}&name_key=eq.${encodeURIComponent(normalizeText(name))}&select=id&limit=1`,
  );
  return rows[0]?.id;
}

/** The seeded rows the cases name (scripts/gen-seed.ts); a missing one stops the run. */
export async function seedIds(local: Local): Promise<Record<SeedKey, string>> {
  const found = {
    mangoCurry: await recipeId(local, 'Mango-Curry'),
    lasagne: await recipeId(local, 'Lasagne'),
    bouldern: await activityId(local, 'Bouldern'),
    spieleabend: await activityId(local, 'Spieleabend'),
    linsenDal: await recipeId(local, 'Linsen-Dal'),
    chiliSinCarne: await recipeId(local, 'Chili sin Carne'),
  };
  const missing = Object.entries(found).filter(([, id]) => !id);
  if (missing.length > 0)
    throw new Error(`Testhaushalt ohne ${missing.map(([key]) => key).join(', ')} (pnpm db:reset?)`);
  return found as Record<SeedKey, string>;
}

/** The DB-Fahrt activity (K1–K3); `record` is called before the row is written. */
async function ensureDbFahrt(local: Local, record: (created: Created) => void): Promise<string> {
  const existing = await activityId(local, 'DB Fahrt');
  if (existing) return existing;
  const id = randomUUID();
  record({ table: 'activities', id });
  await insert(local, 'activities', {
    id,
    household_id: local.householdId,
    name: 'DB Fahrt',
    name_key: normalizeText('DB Fahrt'),
    description: 'Deutsche Bahn Fahrt',
  });
  return id;
}

/** The day after `today` that is a Monday (the Zahnarzt's Termin, K18). */
function nextMonday(today: string): string {
  const date = new Date(`${today}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + ((8 - date.getUTCDay()) % 7 || 7));
  return date.toISOString().slice(0, 10);
}

/** Spec 0128: the activity „Zahnarzt“ with a Termin next Monday 10:00, and three restaurants. */
async function ensureChangeFixtures(
  local: Local,
  record: (created: Created) => void,
  today: string,
): Promise<Record<Exclude<ChangeFixture, 'silvester' | PlanFixture | ChoreFixture>, string>> {
  let zahnarzt = await activityId(local, 'Zahnarzt');
  if (!zahnarzt) {
    zahnarzt = randomUUID();
    record({ table: 'activities', id: zahnarzt });
    await insert(local, 'activities', {
      id: zahnarzt,
      household_id: local.householdId,
      name: 'Zahnarzt',
      name_key: normalizeText('Zahnarzt'),
    });
  }
  const [own] = await get<{ meal_slots: { id: string; name: string }[] }>(
    local,
    `households?id=eq.${local.householdId}&select=meal_slots`,
  );
  const slots = own?.meal_slots ?? [];
  const slot = slots.find((entry) => /vormittag|morgen/i.test(entry.name)) ?? slots[0];
  if (!slot) throw new Error('Testhaushalt ohne Tageszeiten');
  const termin = randomUUID();
  record({ table: 'meal_plan_entries', id: termin });
  await insert(local, 'meal_plan_entries', {
    id: termin,
    household_id: local.householdId,
    date: nextMonday(today),
    slot_id: slot.id,
    kind: 'activity',
    activity_id: zahnarzt,
    starts_at: '10:00',
  });
  const restaurants: Partial<Record<keyof typeof RESTAURANTS, string>> = {};
  for (const [key, [name, address]] of Object.entries(RESTAURANTS) as [
    keyof typeof RESTAURANTS,
    [string, string],
  ][]) {
    const [existing] = await get<{ id: string }>(
      local,
      `restaurants?${household(local)}&name=eq.${encodeURIComponent(name)}&select=id&limit=1`,
    );
    if (existing) {
      restaurants[key] = existing.id;
      continue;
    }
    const id = randomUUID();
    record({ table: 'restaurants', id });
    await insert(local, 'restaurants', { id, household_id: local.householdId, name, address });
    restaurants[key] = id;
  }
  return {
    zahnarzt,
    zahnarztTermin: termin,
    ...(restaurants as Record<keyof typeof RESTAURANTS, string>),
  };
}

/**
 * Spec 0210: Kaiserbad next Wednesday evening (K40, review 13 K13-01: an evening with a restaurant
 * called „frei“) and Pancakes on the coming Thursday and Saturday evening (K42, Z13-03).
 */
async function ensurePlanFixtures(
  local: Local,
  record: (created: Created) => void,
  today: string,
  ids: { kaiserbad: string; pancakes: string; enrico: string },
): Promise<Record<PlanFixture, string>> {
  const [own] = await get<{ meal_slots: { id: string; name: string }[] }>(
    local,
    `households?id=eq.${local.householdId}&select=meal_slots`,
  );
  const evening = (own?.meal_slots ?? []).find((entry) => /abend/i.test(entry.name));
  const noon = (own?.meal_slots ?? []).find((entry) => /mittag/i.test(entry.name));
  if (!evening || !noon) throw new Error('Testhaushalt ohne Mittag und Abend');
  const days = daysFrom(today);
  const entry = async (date: string, fields: Record<string, unknown>) => {
    const id = randomUUID();
    record({ table: 'meal_plan_entries', id });
    await insert(local, 'meal_plan_entries', {
      id,
      household_id: local.householdId,
      date,
      slot_id: evening.id,
      ...fields,
    });
    return id;
  };
  return {
    kaiserbadTermin: await entry(days.nextWednesday, {
      kind: 'restaurant',
      restaurant_id: ids.kaiserbad,
      starts_at: '19:00',
    }),
    pancakesThursday: await entry(days.thursday, { kind: 'recipe', recipe_id: ids.pancakes }),
    pancakesSaturday: await entry(days.saturday, { kind: 'recipe', recipe_id: ids.pancakes }),
    // Spec 0214, K47: today at noon the person who writes cooks.
    kochtHeute: await entry(today, {
      kind: 'recipe',
      recipe_id: ids.pancakes,
      slot_id: noon.id,
      cook_id: ids.enrico,
    }),
  };
}

/**
 * Spec 0214: „F0214 Treppe putzen“ weekly on Monday from next week, alternating Enrico 2×, then
 * Nadja 1× (spec 0206), Enrico up, no history (K44, K46). Also gives Enrico's member id.
 */
async function ensureChoreFixtures(
  local: Local,
  record: (created: Created) => void,
  today: string,
): Promise<Record<ChoreFixture | 'enrico', string>> {
  const people = await get<{ profile_id: string }>(
    local,
    `household_members?${household(local)}&select=profile_id`,
  );
  const profiles = await get<{ id: string; name: string }>(
    local,
    `profiles?id=in.(${people.map((row) => row.profile_id).join(',')})&select=id,name`,
  );
  const enrico = profiles.find((profile) => /enrico/i.test(profile.name))?.id;
  const nadja = profiles.find((profile) => /nadja/i.test(profile.name))?.id;
  if (!enrico || !nadja) throw new Error('Testhaushalt ohne Enrico und Nadja');
  const treppe = randomUUID();
  record({ table: 'chores', id: treppe });
  await insert(local, 'chores', {
    id: treppe,
    household_id: local.householdId,
    title: 'F0214 Treppe putzen',
    recurrence: { type: 'weekly', every: 1, weekdays: [1] },
    assignment: { type: 'rotating', memberIds: [enrico, nadja], turns: { [enrico]: 2 } },
    next_due_on: daysFrom(today).nextMonday,
    next_assignee_id: enrico,
  });
  return { treppe, enrico };
}

/** Spec 0165: the empty collection „Silvester“ of K25–K28. */
async function ensureSilvester(local: Local, record: (created: Created) => void): Promise<string> {
  const existing = await recipeId(local, 'Silvester');
  if (existing) return existing;
  const id = randomUUID();
  record({ table: 'recipes', id });
  await insert(local, 'recipes', {
    id,
    household_id: local.householdId,
    kind: 'collection',
    title: 'Silvester',
    servings: 4,
    // recipes_kind_fields: a collection has no course (the column's default is one).
    course: null,
  });
  return id;
}

/** Every fixture of the catalogue: ids by key; created rows go to `record` before the insert. */
export async function ensureFixtures(
  local: Local,
  record: (created: Created) => void,
  today: string,
): Promise<Record<FixtureKey, string>> {
  const articles = await get<{ id: string; name: string }>(
    local,
    `articles?${household(local)}&name=in.(${ARTICLES.map(quoted).join(',')})&select=id,name`,
  );
  const articleId = new Map(articles.map((article) => [article.name, article.id]));
  const missing = ARTICLES.filter((name) => !articleId.has(name));
  if (missing.length > 0) throw new Error(`Artikel fehlen: ${missing.join(', ')}`);
  const ids: Partial<Record<FixtureKey, string>> = {
    dbFahrt: await ensureDbFahrt(local, record),
    ...(await ensureChangeFixtures(local, record, today)),
    silvester: await ensureSilvester(local, record),
  };
  const { enrico, ...chores } = await ensureChoreFixtures(local, record, today);
  Object.assign(ids, chores);
  for (const [key, recipe] of Object.entries(RECIPES) as [keyof typeof RECIPES, RecipeFixture][]) {
    const existing = await recipeId(local, recipe.title);
    if (existing) {
      ids[key] = existing;
      continue;
    }
    const id = randomUUID();
    record({ table: 'recipes', id });
    await insert(local, 'recipes', {
      id,
      household_id: local.householdId,
      title: recipe.title,
      servings: recipe.servings,
      course: 'main',
      ingredients: recipe.ingredients.map(([name, text, qty, unit]) => ({
        id: randomUUID(),
        articleId: articleId.get(name),
        ...(qty === undefined ? {} : { amount: { qty, text, ...(unit ? { unit } : {}) } }),
        shoppingRule: 'count',
      })),
      steps: recipe.steps.map((text) => ({ id: randomUUID(), text })),
    });
    ids[key] = id;
  }
  Object.assign(
    ids,
    await ensurePlanFixtures(local, record, today, {
      kaiserbad: ids.kaiserbad!,
      pancakes: ids.pancakes!,
      enrico,
    }),
  );
  return ids as Record<FixtureKey, string>;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/**
 * Deletes rows the runner created, in the local database itself: the app's delete keeps an undo
 * copy (private.deletions), which would leave test data behind. Returns the ones that failed.
 */
export function deleteCreated(local: Local, rows: readonly Created[]): Created[] {
  const failed: Created[] = [];
  // Newest first: a Termin goes before its activity.
  for (const row of [...rows].reverse()) {
    if (!UUID.test(row.id) || !UUID.test(local.householdId)) {
      failed.push(row);
      continue;
    }
    try {
      execFileSync(
        'docker',
        [
          'exec',
          '-i',
          'supabase_db_housekeeping-app',
          'psql',
          '-U',
          'postgres',
          '-d',
          'postgres',
          '-At',
          '-v',
          'ON_ERROR_STOP=1',
          '-c',
          `delete from public.${row.table} where id = '${row.id}' and household_id = '${local.householdId}'`,
        ],
        { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] },
      );
    } catch {
      failed.push(row);
    }
  }
  return failed;
}
