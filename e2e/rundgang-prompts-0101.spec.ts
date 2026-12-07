import type { Page } from '@playwright/test';

import { callsOf, fakeAgent, pushEvents } from './agent-fake';
import {
  accessToken,
  expect,
  goOffline,
  isPhone,
  open,
  secondDevice,
  supabaseFetch,
  test,
  tid,
  unique,
} from './helpers';
import { seedIds } from './seed-ids';

// Spec 0101 "Gespeicherte Prompts": "+" in the AI Agent with "Fotos oder Dateien anhängen" and
// "Prompts", the household's list with its filter by author, inserting into the field (never
// sending), creating, editing and deleting for everyone, and "Als Prompt speichern" at a message.
// The agent is answered inside the page (agent-fake.ts); the prompts are real rows.

const HOUSEHOLD = seedIds['hh-demo'];
const NADJA_ID = seedIds['m-nadja'];
const CHAT = 'cccccccc-0000-4000-8000-000000000101';

interface PromptRow {
  id: string;
  title: string;
  prompt: string;
  author_id: string | null;
}

const created: string[] = [];

/** A prompt of the demo household written by `who` (the server sets the author). */
async function insertPrompt(
  who: 'enrico' | 'nadja',
  title: string,
  prompt: string,
): Promise<string> {
  const id = crypto.randomUUID();
  const response = await supabaseFetch('/rest/v1/saved_prompts', {
    method: 'POST',
    token: await accessToken(who),
    body: { id, household_id: HOUSEHOLD, title, prompt },
  });
  expect(response.ok, await response.text()).toBe(true);
  created.push(id);
  return id;
}

async function promptsTitled(title: string, token?: string): Promise<PromptRow[]> {
  const response = await supabaseFetch(
    `/rest/v1/saved_prompts?title=eq.${encodeURIComponent(title)}&select=id,title,prompt,author_id`,
    { token: token ?? (await accessToken('enrico')) },
  );
  return (await response.json()) as PromptRow[];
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

test('AC-001: "+" offers "Fotos oder Dateien anhängen" and "Prompts"; the first opens the picker', async ({
  page,
}) => {
  await fakeAgent(page);
  await open(page, '/ki-agent');
  await tid(page, 'agent-attach').click();
  await expect(tid(page, 'agent-attach-files')).toHaveText('Fotos oder Dateien anhängen');
  await expect(tid(page, 'agent-attach-prompts')).toHaveText('Prompts');
  const chooser = page.waitForEvent('filechooser');
  await tid(page, 'agent-attach-files').click();
  await chooser;
  await expect(tid(page, 'agent-attach-menu')).toHaveCount(0);
});

test('AC-002, AC-003, AC-004: "Meine" filters, a tap inserts into the field and sends nothing', async ({
  page,
}) => {
  const mine = `Wochenplan vegetarisch ${unique()}`;
  const hers = `Einkauf sortieren ${unique()}`;
  const text = 'Plane mir eine vegetarische Woche mit drei schnellen Abenden.';
  const enricos = await insertPrompt('enrico', mine, text);
  const nadjas = await insertPrompt('nadja', hers, 'Sortiere meine Einkaufsliste nach Laden.');
  await fakeAgent(page);
  await open(page, '/ki-agent');
  await openPrompts(page);
  await expect(tid(page, `agent-prompt-${enricos}`)).toContainText(mine);
  // The start of the prompt and who wrote it, under the title.
  await expect(tid(page, `agent-prompt-${nadjas}`)).toContainText('Sortiere meine Einkaufsliste');
  await expect(tid(page, `agent-prompt-${nadjas}`)).toContainText('Nadja');

  await tid(page, 'agent-prompts-filter-mine').click();
  await expect(tid(page, `agent-prompt-${enricos}`)).toBeVisible();
  await expect(tid(page, `agent-prompt-${nadjas}`)).toHaveCount(0);
  await tid(page, `agent-prompts-filter-${NADJA_ID}`).click();
  await expect(tid(page, `agent-prompt-${nadjas}`)).toBeVisible();
  await expect(tid(page, `agent-prompt-${enricos}`)).toHaveCount(0);
  await tid(page, 'agent-prompts-filter-all').click();

  // AC-003: an empty field takes the prompt as it is; the window closes, nothing is sent.
  await tid(page, `agent-prompt-${enricos}-open`).click();
  await expect(tid(page, 'agent-prompts')).toHaveCount(0);
  await expect(tid(page, 'agent-input')).toHaveValue(text);
  expect(await callsOf(page, 'send')).toEqual([]);

  // AC-004: after "Hallo" a blank line, then the prompt.
  await tid(page, 'agent-input').fill('Hallo');
  await openPrompts(page);
  await tid(page, `agent-prompt-${enricos}-open`).click();
  await expect(tid(page, 'agent-input')).toHaveValue(`Hallo\n\n${text}`);
  expect(await callsOf(page, 'send')).toEqual([]);
});

test('AC-005, AC-006: "Neuer Prompt" needs a title; "Resteessen" is in the list, also on Nadja\'s device', async ({
  page,
  browser,
}) => {
  const title = `Resteessen ${unique()}`;
  await fakeAgent(page);
  await open(page, '/ki-agent');
  await openPrompts(page);
  const create = page.locator(
    '[data-testid="agent-prompts-new"], [data-testid="agent-prompts-empty-new"]',
  );
  await create.first().click();
  await expect(tid(page, 'agent-prompt-form')).toBeVisible();

  // AC-006: without a title nothing is saved.
  await tid(page, 'agent-prompt-form-text').fill('Was koche ich aus den Resten im Kühlschrank?');
  await tid(page, 'agent-prompt-form-save').click();
  await expect(page.getByText('Bitte einen Titel eintragen')).toBeVisible();
  await expect(tid(page, 'agent-prompt-form')).toBeVisible();

  await tid(page, 'agent-prompt-form-title').fill(title);
  await tid(page, 'agent-prompt-form-save').click();
  await expect(tid(page, 'agent-prompts-list')).toContainText(title);
  await expect.poll(async () => (await promptsTitled(title)).length).toBe(1);
  const [row] = await promptsTitled(title);
  created.push(row!.id);
  expect(row).toMatchObject({ author_id: seedIds['m-enrico'] });

  const nadja = await secondDevice(browser, 'nadja', { beforeLoad: fakeAgent });
  try {
    await open(nadja.page, '/ki-agent', 'nadja');
    await openPrompts(nadja.page);
    await expect(tid(nadja.page, `agent-prompt-${row!.id}`)).toContainText(title);
  } finally {
    await nadja.context.close();
  }
});

test("AC-007: Enrico edits and deletes Nadja's prompt; she stays its author", async ({ page }) => {
  const title = `Von Nadja ${unique()}`;
  const changed = `${title} geändert`;
  const id = await insertPrompt('nadja', title, 'Ein Prompt von Nadja.');
  await fakeAgent(page);
  await open(page, '/ki-agent');
  await openPrompts(page);
  await tid(page, `agent-prompt-${id}-more`).click();
  await tid(page, `agent-prompt-${id}-more-edit`).click();
  await expect(tid(page, 'agent-prompt-form-title')).toHaveValue(title);
  await tid(page, 'agent-prompt-form-title').fill(changed);
  await tid(page, 'agent-prompt-form-save').click();
  await expect(tid(page, `agent-prompt-${id}`)).toContainText(changed);
  await expect.poll(async () => (await promptsTitled(changed))[0]?.author_id).toBe(NADJA_ID);

  await tid(page, `agent-prompt-${id}-more`).click();
  await tid(page, `agent-prompt-${id}-more-delete`).click();
  await tid(page, 'agent-prompt-delete-confirm-confirm').click();
  await expect(tid(page, `agent-prompt-${id}`)).toHaveCount(0);
  await expect.poll(async () => (await promptsTitled(changed)).length).toBe(0);
});

test('AC-008: signed out nobody sees or adds a prompt', async () => {
  const title = `Geheim ${unique()}`;
  await insertPrompt('enrico', title, 'Nur für den Haushalt.');
  const anonymous = await supabaseFetch(
    `/rest/v1/saved_prompts?title=eq.${encodeURIComponent(title)}&select=id`,
  );
  expect(anonymous.ok ? await anonymous.json() : []).toEqual([]);
  const insert = await supabaseFetch('/rest/v1/saved_prompts', {
    method: 'POST',
    body: { household_id: HOUSEHOLD, title: 'Fremd', prompt: 'x' },
  });
  expect(insert.ok).toBe(false);
});

test('AC-009: "Als Prompt speichern" at my message opens the form with its text and an empty title', async ({
  page,
}) => {
  const text = 'Plane drei vegetarische Abende';
  await fakeAgent(page);
  await open(page, '/ki-agent');
  await tid(page, 'agent-input').fill(text);
  await tid(page, 'agent-send').click();
  await pushEvents(page, 0, [
    { type: 'chat', chatId: CHAT, title: 'Vegetarisch' },
    { type: 'text', delta: 'Gern, hier drei Abende.' },
    { type: 'done' },
  ]);
  await tid(page, 'agent-turn-0-save-prompt').click();
  await expect(tid(page, 'agent-prompt-form')).toBeVisible();
  await expect(tid(page, 'agent-prompt-form-text')).toHaveValue(text);
  await expect(tid(page, 'agent-prompt-form-title')).toHaveValue('');
  await expect(tid(page, 'agent-prompt-form-title')).toBeFocused();
});

test('REQ-002, REQ-003: offline the list is readable, creating is greyed out', async ({ page }) => {
  const title = `Offline lesbar ${unique()}`;
  const id = await insertPrompt('enrico', title, 'Auch ohne Netz lesbar.');
  await fakeAgent(page);
  await open(page, '/ki-agent');
  await goOffline(page);
  await openPrompts(page);
  await expect(tid(page, `agent-prompt-${id}`)).toContainText(title);
  await expect(tid(page, 'agent-prompts-new')).toBeDisabled();
});

// Nachtrag Vorschau-Feedback 07.12.

test('AC-015, AC-016: the prompt keeps its line breaks at the end, saved and inserted', async ({
  page,
}) => {
  const title = `Anschauen ${unique()}`;
  const text = 'schau dir das an:\n\n';
  await fakeAgent(page);
  await open(page, '/ki-agent');
  await openPrompts(page);
  const create = page.locator(
    '[data-testid="agent-prompts-new"], [data-testid="agent-prompts-empty-new"]',
  );
  await create.first().click();
  await tid(page, 'agent-prompt-form-title').fill(`  ${title}  `);
  await tid(page, 'agent-prompt-form-text').fill(text);
  await tid(page, 'agent-prompt-form-save').click();
  await expect(tid(page, 'agent-prompts-list')).toContainText(title);
  await expect.poll(async () => (await promptsTitled(title)).length).toBe(1);
  const [row] = await promptsTitled(title);
  created.push(row!.id);
  // Only the title is trimmed; the prompt is stored as typed.
  expect(row).toMatchObject({ title, prompt: text });

  await tid(page, `agent-prompt-${row!.id}-open`).click();
  await expect(tid(page, 'agent-prompts')).toHaveCount(0);
  await expect(tid(page, 'agent-input')).toHaveValue(text);
  expect(await callsOf(page, 'send')).toEqual([]);
});

test('AC-011: the filter chips end before "Neuer Prompt", with room to the list below', async ({
  page,
}) => {
  await insertPrompt('enrico', `Kopf ${unique()}`, 'Ein Prompt für den Fensterkopf.');
  await fakeAgent(page);
  await open(page, '/ki-agent');
  await openPrompts(page);
  // Measured together once the window stands still (on phones it slides up).
  const layout = () =>
    page.evaluate(() => {
      const box = (id: string) =>
        document.querySelector(`[data-testid="${id}"]`)?.getBoundingClientRect();
      const clip = box('agent-prompts-filters-chips');
      const button = box('agent-prompts-new');
      const list = box('agent-prompts-list');
      if (!clip || !button || !list) return false;
      return clip.right <= button.left && list.top >= clip.bottom + 8;
    });
  await expect.poll(layout).toBe(true);
});

test('AC-013: the wheel over the open window does not scroll the chat behind it', async ({
  page,
}) => {
  test.skip(isPhone(page), 'a wheel is a desktop input');
  await fakeAgent(page);
  await open(page, '/ki-agent');
  await tid(page, 'agent-input').fill('Erzähl mir viel');
  await tid(page, 'agent-send').click();
  const long = Array.from({ length: 60 }, (_, i) => `Absatz ${i + 1}.`).join('\n\n');
  await pushEvents(page, 0, [
    { type: 'chat', chatId: CHAT, title: 'Lang' },
    { type: 'text', delta: long },
    { type: 'done' },
  ]);
  await expect(page.getByText('Absatz 60.')).toBeAttached();
  const chatTop = () =>
    page.evaluate(() =>
      [...document.querySelectorAll('#root *')]
        .filter((node) => node.scrollHeight > node.clientHeight + 200)
        .filter((node) => ['auto', 'scroll'].includes(getComputedStyle(node).overflowY))
        .map((node) => node.scrollTop),
    );
  await openPrompts(page);
  const before = await chatTop();
  const box = await tid(page, 'agent-prompts').boundingBox();
  await page.mouse.move(box!.x + box!.width / 2, box!.y + box!.height / 2);
  await page.mouse.wheel(0, 600);
  await page.mouse.move(box!.x - 80, box!.y + 80);
  await page.mouse.wheel(0, 600);
  await page.mouse.wheel(300, 0);
  expect(await chatTop()).toEqual(before);
});
