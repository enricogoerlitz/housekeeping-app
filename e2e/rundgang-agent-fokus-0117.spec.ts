import { fakeAgent } from './agent-fake';
import { expect, only, open, test, tid } from './helpers';

// Spec 0117, REQ-012 (Enrico 10.12.): whenever the agent opens with a new, empty chat, its field has
// the cursor at once; on the computer always. The phone side (keyboard within the tap) is in
// `rundgang-tastatur-0117.spec.ts`.

only('desktop');

test('AC-018: "AI Agent" in the sidebar opens a new chat with the cursor in the field', async ({
  page,
}) => {
  await fakeAgent(page);
  await open(page, '/kalender');
  await tid(page, 'nav-manage-agent').click();
  await expect(tid(page, 'agent-screen')).toBeVisible();
  await expect(tid(page, 'agent-input')).toBeFocused();
});

test('AC-018: back to the new chat from another page, the field has the cursor again', async ({
  page,
}) => {
  await fakeAgent(page);
  await open(page, '/ki-agent');
  await expect(tid(page, 'agent-input')).toBeFocused();
  await tid(page, 'nav-kalender').click();
  await expect(tid(page, 'calendar-screen')).toBeVisible();
  await page.goBack();
  await expect(tid(page, 'agent-input')).toBeFocused();
});
