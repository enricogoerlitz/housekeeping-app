import type { AgentStreamEvent } from '@housekeeping/core';
import type { Page } from '@playwright/test';

import { endStream, fakeAgent, pushEvents } from './agent-fake';
import {
  createTestHousehold,
  deleteTestHousehold,
  expect,
  openInHousehold,
  test,
  tid,
  unique,
} from './helpers';

// Spec 0069, REQ-017 (AC-017, AC-020): the hint about pasted text shows only where there was some;
// a page left out stands in the step row. In a household of its own, the agent is stubbed.

const household = { id: '', name: `Schutzfilter ${unique()}` };

test.beforeAll(async () => {
  household.id = await createTestHousehold(household.name);
});
test.afterAll(async () => {
  if (household.id) await deleteTestHousehold(household.id);
});

async function ask(page: Page, text: string, at: number, events: AgentStreamEvent[]) {
  await tid(page, 'agent-input').fill(text);
  await tid(page, 'agent-send').click();
  await pushEvents(page, at, events);
  await endStream(page, at);
}

test('AC-017, AC-020: pasted text is named only where there was some; the page left out is in the step', async ({
  page,
}) => {
  await fakeAgent(page);
  await openInHousehold(page, household);
  await page.goto('/ki-agent');
  await ask(page, 'Restaurant-Ideen Berlin Mitte, romantisch', 0, [
    { type: 'error', error: 'blocked' },
  ]);
  await expect(tid(page, 'agent-turn-1-error')).toContainText('Schutzfilter');
  await expect(tid(page, 'agent-turn-1-error')).not.toContainText('eingefügt');

  await ask(page, '400 g Mehl\n2 Eier\n1 l Milch', 1, [{ type: 'error', error: 'blocked' }]);
  await expect(tid(page, 'agent-turn-3-error')).toContainText('eingefügten Text');

  await ask(page, 'Curry-Ideen', 2, [
    {
      type: 'step',
      step: {
        id: 'web',
        kind: 'web_search',
        label: 'Sucht im Web',
        detail: 'boese-rezepte.example nicht lesbar',
        details: [],
        status: 'done',
      },
    },
    { type: 'text', delta: 'Zwei Ideen. Schick mir gern einen Screenshot der Seite.' },
    { type: 'done' },
  ]);
  await expect(tid(page, 'agent-turn-5-steps')).toContainText('boese-rezepte.example nicht lesbar');
  await expect(tid(page, 'agent-turn-5-text')).toContainText('Screenshot');
});
