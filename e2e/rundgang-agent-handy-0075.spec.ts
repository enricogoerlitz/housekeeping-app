import { callsOf, fakeAgent, message, storeChat } from './agent-fake';
import {
  deleteAiChatRow,
  expect,
  insertAiChat,
  open,
  openManaged,
  switchHousehold,
  test,
  tid,
} from './helpers';
import { seedIds } from './seed-ids';

// Spec 0075: what a click-through of the chat on the phone found (03.12.2026).

const rows: string[] = [];
test.afterEach(() => {
  for (const id of rows.splice(0)) deleteAiChatRow(id);
});

test('AC-006: a second tap while "Verlauf" closes does not leave the chat', async ({ page }) => {
  const id = insertAiChat({
    householdId: seedIds['hh-demo'],
    title: 'Verlauf 0075',
    createdBy: seedIds['m-enrico'],
  });
  rows.push(id);
  await fakeAgent(page);
  await open(page, '/ki-agent');
  await storeChat(page, id, [message('user', 'Hallo'), message('assistant', 'Guten Tag')]);
  await tid(page, 'agent-history-open').click();
  await expect(tid(page, `agent-history-${id}`)).toBeVisible();
  // Both taps before the browser went back; a click of Playwright comes too late for that.
  await page.evaluate((row) => {
    for (const name of [`agent-history-${row}-open`, 'agent-history-scrim'])
      document.querySelector<HTMLElement>(`[data-testid="${name}"]`)?.click();
  }, id);
  await expect(tid(page, 'agent-turn-1-text')).toHaveText('Guten Tag');
  await expect(page).toHaveURL(`/ki-agent?chat=${id}`);
  await tid(page, 'agent-history-open').click();
  await expect(tid(page, `agent-history-${id}`)).toBeVisible();
});

test('AC-021: a link to a chat of another own household switches to it; switching back leaves the chat', async ({
  page,
}) => {
  const id = insertAiChat({
    householdId: seedIds['hh-test'],
    title: 'Teilen 0075',
    createdBy: seedIds['m-enrico'],
  });
  rows.push(id);
  await fakeAgent(page);
  await open(page, '/');
  await switchHousehold(page, seedIds['hh-demo']);
  await page.goto(`/ki-agent?chat=${id}`);
  await expect(page.getByText('Haushalt „Test“ ist jetzt aktiv')).toBeVisible();
  await expect(tid(page, 'agent-title-subtitle')).toHaveText('Teilen 0075');
  await expect(tid(page, 'agent-load-error')).toHaveCount(0);
  const loads = await callsOf(page, 'load');
  expect(loads.map((call) => call.householdId)).toEqual([seedIds['hh-test']]);

  // Whoever changes the household herself leaves the chat: its address does not change it back.
  await tid(page, 'agent-close').click();
  await switchHousehold(page, seedIds['hh-demo']);
  await page.waitForTimeout(500);
  await open(page, '/');
  await openManaged(page, 'members');
  await expect(tid(page, `household-${seedIds['hh-demo']}-active`)).toBeVisible();
});
