import { randomUUID } from 'node:crypto';

import type { AgentStreamEvent } from '@housekeeping/core';
import type { Page } from '@playwright/test';

import { endStream, fakeAgent, pushEvents } from './agent-fake';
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
  unique,
} from './helpers';

// Spec 0127: trips, chores, Dauerposten and articles as drafts of the agent. One row opens the
// real window with the draft ("Vorschlag prüfen"); several rows go in with "n übernehmen" as the
// windows' "Anlegen" would write them. A household of its own; the answer is written by the test.

const suffix = unique();
const household = { id: '', name: `Agent4 Formulare ${suffix}` };
const ROW = 'agent-turn-1-extra-0';

test.beforeAll(async () => {
  household.id = await createTestHousehold(household.name, { withNadja: true });
});
test.afterAll(async () => {
  if (!household.id) return;
  // Only the last member deletes a household: Nadja goes first.
  const nadja = (await (
    await supabaseFetch('/auth/v1/user', { token: await accessToken('nadja') })
  ).json()) as { id: string };
  await rpc(await accessToken('enrico'), 'remove_member', {
    household_id: household.id,
    profile_id: nadja.id,
  });
  await deleteTestHousehold(household.id);
});

const draft = (line: number, form: string, values: Record<string, unknown>) => ({
  form,
  line,
  problems: [],
  assumed: [],
  [form]: values,
});

async function answer(page: Page, drafts: unknown[]): Promise<void> {
  await fakeAgent(page);
  await openInHousehold(page, household);
  await page.goto('/ki-agent');
  await expect(tid(page, 'agent-input')).toBeVisible();
  await tid(page, 'agent-input').fill('Leg das an');
  await tid(page, 'agent-send').click();
  const events: AgentStreamEvent[] = [
    { type: 'chat', chatId: randomUUID(), title: 'Vorschläge' },
    { type: 'text', delta: 'Hier zum Prüfen:' },
    { type: 'extra', extra: { kind: 'drafts', id: 'call_f', drafts } as never },
    { type: 'done' },
  ];
  await pushEvents(page, 0, events);
  await endStream(page, 0);
}

const read = async <T>(path: string): Promise<T> =>
  (await (await supabaseFetch(path, { token: await accessToken('enrico') })).json()) as T;
const rows = <T>(table: string, select: string, filter = '') =>
  read<T[]>(`/rest/v1/${table}?household_id=eq.${household.id}&select=${select}${filter}`);

test('AC-013, AC-017: a trip draft opens "Reise eintragen" as "Vorschlag prüfen"; "Speichern" creates exactly it', async ({
  page,
}) => {
  const note = `Rom ${suffix}`;
  await answer(page, [
    draft(1, 'trip', {
      kind: 'trip',
      from: '2027-03-03',
      to: '2027-03-07',
      people: ['Nadja'],
      note,
    }),
  ]);
  await expect(tid(page, `${ROW}-row-0`)).toContainText(note);
  await expect(tid(page, `${ROW}-row-0`)).toContainText(
    'Reise · Mi 3.3.–So 7.3. · Nadja (Test) · neu',
  );
  await expect(tid(page, `${ROW}-open`)).toHaveText('Prüfen und anlegen');
  await tid(page, `${ROW}-open`).click();
  await expect(tid(page, 'trip-sheet')).toContainText('Vorschlag prüfen');
  await tid(page, 'trip-save').click();
  await expect(tid(page, 'trip-sheet')).toHaveCount(0);
  await expect(tid(page, `${ROW}-row-0-status`)).toContainText('Angelegt');
  await expect
    .poll(async () =>
      rows<{ from_on: string; to_on: string; note: string }>('trips', 'from_on,to_on,note'),
    )
    .toEqual([{ from_on: '2027-03-03', to_on: '2027-03-07', note }]);
  const nadja = (await (
    await supabaseFetch('/auth/v1/user', { token: await accessToken('nadja') })
  ).json()) as { id: string };
  // Only Nadja is away (the draft's people), not the person who asked.
  expect(await rows<{ member_id: string }>('trip_members', 'member_id')).toEqual([
    { member_id: nadja.id },
  ]);
});

test('AC-014, AC-015: a chore and a Dauerposten with a new article go in at once; "Rückgängig" takes them back', async ({
  page,
}) => {
  const title = `Fenster putzen ${suffix}`;
  const article = `Hafermilch ${suffix}`;
  await answer(page, [
    draft(1, 'chore', { title, rhythm: 'alle 28 Tage', who: 'Nadja' }),
    draft(2, 'recurring', { article, amount: '2', rhythm: 'wöchentlich Sa' }),
  ]);
  await expect(tid(page, `${ROW}-row-0`)).toContainText(
    'Aufgabe · alle 28 Tage · Nadja (Test) · neu',
  );
  await expect(tid(page, `${ROW}-row-1`)).toContainText('Dauerposten · 2 · wöchentlich Sa · neu');
  await expect(tid(page, `${ROW}-row-1`)).toContainText(`Artikel „${article}“ wird neu angelegt`);
  await expect(tid(page, `${ROW}-apply`)).toHaveText('2 übernehmen');
  await tid(page, `${ROW}-apply`).click();
  await expect(tid(page, `${ROW}-row-0-status`)).toContainText('Angelegt');
  await expect(tid(page, `${ROW}-row-1-status`)).toContainText('Angelegt');

  await expect
    .poll(async () =>
      rows<{ title: string; recurrence: unknown }>(
        'chores',
        'title,recurrence',
        `&title=eq.${encodeURIComponent(title)}`,
      ),
    )
    .toEqual([{ title, recurrence: { type: 'flexible', everyDays: 28 } }]);
  const articles = await rows<{ id: string }>(
    'articles',
    'id',
    `&name=eq.${encodeURIComponent(article)}`,
  );
  expect(articles).toHaveLength(1);
  await expect
    .poll(async () => rows<{ article_id: string }>('recurring_items', 'article_id'))
    .toEqual([{ article_id: articles[0]!.id }]);

  await tid(page, `${ROW}-undo`).click();
  await expect(tid(page, `${ROW}-row-0-status`)).toContainText('Zurückgenommen');
  await expect.poll(async () => (await rows('recurring_items', 'id')).length).toBe(0);
  await expect
    .poll(async () => (await rows('chores', 'id', `&title=eq.${encodeURIComponent(title)}`)).length)
    .toBe(0);
});

test('AC-018: a chore draft opens "Aufgabe anlegen" filled; "Anlegen" creates it', async ({
  page,
}) => {
  const title = `Filter wechseln ${suffix}`;
  await answer(page, [draft(1, 'chore', { title, rhythm: 'alle 3 Monate', who: 'zusammen' })]);
  await tid(page, `${ROW}-open`).click();
  await expect(tid(page, 'chore-new-sheet')).toContainText('Vorschlag prüfen');
  await tid(page, 'chore-save').click();
  await expect(tid(page, 'chore-new-sheet')).toHaveCount(0);
  await expect(tid(page, `${ROW}-row-0-status`)).toContainText('Angelegt');
  await expect
    .poll(async () =>
      rows<{ recurrence: unknown; assignment: unknown }>(
        'chores',
        'recurrence,assignment',
        `&title=eq.${encodeURIComponent(title)}`,
      ),
    )
    .toEqual([{ recurrence: { type: 'everyMonths', every: 3 }, assignment: { type: 'together' } }]);
});

test('AC-020: an article draft opens "Artikel anlegen"; "neu anlegen" creates it with the draft values', async ({
  page,
}) => {
  const name = `Gochujang ${suffix}`;
  await answer(page, [draft(1, 'article', { name, diet: 'vegan', synonyms: [], pantry: true })]);
  await expect(tid(page, `${ROW}-row-0`)).toContainText('Artikel · vegan · Vorrat · neu');
  await tid(page, `${ROW}-open`).click();
  await expect(tid(page, 'new-article-sheet')).toContainText('Vorschlag prüfen');
  await page.getByText(`„${name}“ neu anlegen`).click();
  await expect(tid(page, 'article-sheet')).toBeVisible();
  await expect
    .poll(async () =>
      rows<{ diet: string; is_pantry: boolean }>(
        'articles',
        'diet,is_pantry',
        `&name=eq.${encodeURIComponent(name)}`,
      ),
    )
    .toEqual([{ diet: 'vegan', is_pantry: true }]);
});

// REQ-007: "Gibt es das schon?" once for a recipe draft whose title is like a household recipe.
let knownRecipe = false;
async function recipeDraft(page: Page, title: string): Promise<void> {
  if (!knownRecipe) {
    const added = await supabaseFetch('/rest/v1/recipes', {
      method: 'POST',
      token: await accessToken('enrico'),
      body: { household_id: household.id, kind: 'recipe', title: `Olivensalat ${suffix}` },
    });
    expect(added.status).toBe(201);
    knownRecipe = true;
  }
  await fakeAgent(page);
  await openInHousehold(page, household);
  await page.goto('/ki-agent');
  await tid(page, 'agent-input').fill('Erstelle jetzt das Rezept');
  await tid(page, 'agent-send').click();
  await pushEvents(page, 0, [
    { type: 'chat', chatId: randomUUID(), title: 'Focaccia' },
    { type: 'text', delta: 'Hier ist der Entwurf.' },
    {
      type: 'extra',
      extra: {
        kind: 'recipe_draft',
        id: 'call_r',
        reply: {
          draft: {
            title,
            description: 'Focaccia mit dem Olivensalat des Haushalts.',
            servings: 4,
            totalMinutes: 60,
            course: 'main',
            tags: [],
            variants: [{ name: 'Klassisch' }],
            ingredients: [
              { name: 'Mehl', amount: '500 g', group: 'Für den Teig' },
              { name: 'Oliven', amount: '200 g', group: 'Olivensalat' },
            ],
            steps: [{ text: 'Teig kneten, belegen und backen.' }],
          },
          sources: [],
        },
      },
    },
    { type: 'done' },
  ]);
  await endStream(page, 0);
  await tid(page, `${ROW}-check`).click();
  await expect(tid(page, 'known-entries')).toBeVisible();
  await tid(page, 'known-entries-create').click();
  await expect(tid(page, 'recipe-head-title')).toHaveValue(title);
}

test('AC-024: "Gibt es das schon?" comes once; "Speichern" of the same title creates the recipe', async ({
  page,
}) => {
  const title = `Focaccia mit Olivensalat ${suffix}`;
  await recipeDraft(page, title);
  await tid(page, 'recipe-edit-save').click();
  await expect(tid(page, 'recipe-title')).toHaveText(title);
  await expect(tid(page, 'known-entries')).toHaveCount(0);
  await expect
    .poll(
      async () => (await rows('recipes', 'id', `&title=eq.${encodeURIComponent(title)}`)).length,
    )
    .toBe(1);
});

test('AC-024: a title changed in the editor is asked for again', async ({ page }) => {
  await recipeDraft(page, `Brot mit Olivensalat ${suffix}`);
  await tid(page, 'recipe-head-title').fill(`Olivensalat ${suffix}`);
  await tid(page, 'recipe-edit-save').click();
  await expect(tid(page, 'known-entries')).toBeVisible();
  await tid(page, 'known-entries-cancel').click();
  await expect(tid(page, 'recipe-head-title')).toBeVisible();
});
