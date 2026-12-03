import type { AgentHandover, AgentMessage } from '@housekeeping/core';
import type { Page } from '@playwright/test';

import {
  callsOf,
  endStream,
  fakeAgent,
  holdLoads,
  message,
  pushEvents,
  releaseLoads,
  storeChat,
  storeHandover,
} from './agent-fake';
import { deleteAiChatRow, expect, insertAiChat, open, test, tid } from './helpers';
import { seedIds } from './seed-ids';

// Spec 0075, REQ-018: a long chat goes on in a new one. What the handover holds is proven in core and
// in the edge function; here: the hint, the card, changing it, both links, and a failure.

const PHONE = {
  viewport: { width: 390, height: 844 },
  screen: { width: 390, height: 844 },
  hasTouch: true,
  isMobile: true,
};
const DESKTOP = { viewport: { width: 1440, height: 900 } };

const rows: string[] = [];
test.afterEach(() => {
  for (const id of rows.splice(0)) deleteAiChatRow(id);
});

function chatRow(title: string): string {
  const id = insertAiChat({
    householdId: seedIds['hh-demo'],
    title,
    createdBy: seedIds['m-enrico'],
  });
  rows.push(id);
  return id;
}

const RULES = 'Jedes Rezept endet auf „(Henssler)“.\nSchlagwort ist IMMER „Henssler“.';
const handoverFrom = (chatId: string): AgentHandover => ({
  from: { chatId, title: 'Henssler 0075' },
  task: 'Kochbuch abtippen, 58 von 100 sind angelegt.',
  instructions: [RULES, 'ab jetzt ohne Beilage'],
  created: Array.from({ length: 58 }, (_, n) => ({
    kind: 'recipe' as const,
    id: `dddddddd-0000-4000-8000-${String(n).padStart(12, '0')}`,
    name: `Gericht ${n + 1} (Henssler)`,
  })),
  open: [
    { kind: 'recipe', text: 'Curry (Henssler)' },
    { kind: 'recipe', text: 'Suppe (Henssler)' },
  ],
});

const photoChat = (photos: number, last?: Partial<AgentMessage>): AgentMessage[] =>
  Array.from({ length: 4 }, (_, n) => [
    { ...message('user', `Seiten ${n + 1}`), id: `msg_u${n}`, attachments: photos },
    { ...message('assistant', `Vorschläge ${n + 1}`), ...(n === 3 ? last : {}) },
  ]).flat();

async function openAgent(page: Page): Promise<void> {
  await fakeAgent(page);
  await open(page, '/ki-agent');
  await expect(tid(page, 'agent-input')).toBeVisible();
}

async function openFromHistory(page: Page, chatId: string): Promise<void> {
  await tid(page, 'agent-history-open').click();
  await tid(page, `agent-history-${chatId}-open`).click();
  await expect(tid(page, 'agent-history')).toHaveCount(0);
}

for (const [where, use] of [
  ['phone', PHONE],
  ['desktop', DESKTOP],
] as const) {
  test.describe(where, () => {
    test.use(use);

    test('AC-036, AC-040: a chat with 40 photos goes on in a new one with one tap', async ({
      page,
    }) => {
      const old = chatRow('Henssler 0075');
      const next = chatRow('Henssler 0075 · Teil 2');
      await openAgent(page);
      await storeChat(page, old, photoChat(10));
      await storeHandover(page, next, handoverFrom(old));
      await openFromHistory(page, old);
      await expect(tid(page, 'agent-long-hint')).toHaveText('Langer Chat');

      // What she already typed goes along.
      await tid(page, 'agent-input').fill('Hier die nächsten');
      await holdLoads(page);
      await tid(page, 'agent-continue').click();
      await expect(tid(page, 'agent-long-hint')).toContainText('Übergabe wird geschrieben');
      await expect(tid(page, 'agent-send')).toBeDisabled();
      await releaseLoads(page);

      await expect(tid(page, 'agent-handover')).toContainText('Übergabe aus „Henssler 0075“');
      await expect(page).toHaveURL(new RegExp(`chat=${next}`));
      expect(await callsOf(page, 'handover')).toEqual([
        { action: 'handover', householdId: seedIds['hh-demo'], chatId: old },
      ]);
      await expect(tid(page, 'agent-handover-instruction-0')).toHaveText(RULES);
      await expect(tid(page, 'agent-handover-instruction-1')).toHaveText('ab jetzt ohne Beilage');
      await expect(tid(page, 'agent-handover-body')).toContainText('Angelegt (58)');
      await tid(page, 'agent-handover-all').click();
      await expect(tid(page, 'agent-handover-created')).toContainText('Gericht 58 (Henssler)');
      await expect(tid(page, 'agent-handover-body')).toContainText('Offen (2)');
      await expect(tid(page, 'agent-handover-open-0')).toHaveText(
        'Rezeptvorschlag: Curry (Henssler)',
      );
      await expect(tid(page, 'agent-long-hint')).toHaveCount(0);
      await expect(tid(page, 'agent-input')).toHaveValue('Hier die nächsten');
    });

    test('REQ-018: the card folds and changes until the first message; both chats link to each other', async ({
      page,
    }) => {
      const old = chatRow('Henssler 0075');
      const next = chatRow('Henssler 0075 · Teil 2');
      await openAgent(page);
      await storeChat(page, old, photoChat(10, { continuedIn: next }));
      await storeHandover(page, next, handoverFrom(old));
      await openFromHistory(page, next);

      await tid(page, 'agent-handover-edit').click();
      await tid(page, 'agent-handover-instruction-remove-1').click();
      await tid(page, 'agent-handover-instruction-add').click();
      await tid(page, 'agent-handover-instruction-input-1').fill('mit Nachtisch');
      await tid(page, 'agent-handover-open-input').fill(
        'Rezeptvorschlag: Curry (Henssler)\nSeite 62 noch einmal',
      );
      await tid(page, 'agent-handover-save').click();
      await expect(tid(page, 'agent-handover-sheet')).toHaveCount(0);
      await expect(tid(page, 'agent-handover-instruction-1')).toHaveText('mit Nachtisch');
      expect((await callsOf(page, 'edit_handover'))[0]).toMatchObject({
        chatId: next,
        instructions: [RULES, 'mit Nachtisch'],
        open: [
          { kind: 'recipe', text: 'Curry (Henssler)' },
          { kind: 'note', text: 'Seite 62 noch einmal' },
        ],
      });

      await tid(page, 'agent-input').fill('Los');
      await tid(page, 'agent-send').click();
      await pushEvents(page, 0, [{ type: 'text', delta: 'Gern' }, { type: 'done' }]);
      await endStream(page, 0);
      await expect(tid(page, 'agent-turn-1-text')).toHaveText('Gern');
      expect((await callsOf(page, 'send'))[0]).toMatchObject({ chatId: next, message: 'Los' });
      await expect(tid(page, 'agent-handover-edit')).toHaveCount(0);
      await storeChat(page, next, [
        { ...message('user', 'Los'), id: 'msg_n' },
        message('assistant', 'Gern'),
      ]);

      await tid(page, 'agent-handover-source').click();
      await expect(tid(page, 'agent-continued-7')).toHaveText('Weiter in „Henssler 0075 · Teil 2“');
      await expect(tid(page, 'agent-handover')).toHaveCount(0);
      await tid(page, 'agent-continued-7').click();
      await expect(tid(page, 'agent-turn-1-text')).toHaveText('Gern');
      // Opened again with messages in it the card is folded.
      await expect(tid(page, 'agent-handover-body')).toHaveCount(0);
      await tid(page, 'agent-handover-toggle').click();
      await expect(tid(page, 'agent-handover-instruction-1')).toHaveText('mit Nachtisch');
    });

    test('AC-039: a failure leaves her in the old chat, with another try and nothing lost', async ({
      page,
    }) => {
      const old = chatRow('Henssler 0075');
      await openAgent(page);
      await storeChat(page, old, photoChat(10));
      await openFromHistory(page, old);
      await tid(page, 'agent-input').fill('Noch was');
      await tid(page, 'agent-continue').click();
      await expect(tid(page, 'agent-long-hint')).toContainText(
        'Übergabe hat nicht geklappt – du bist weiter im alten Chat',
      );
      await expect(page).toHaveURL(new RegExp(`chat=${old}`));
      await expect(tid(page, 'agent-turn-7-text')).toHaveText('Vorschläge 4');
      await expect(tid(page, 'agent-send')).toBeEnabled();
      await expect(tid(page, 'agent-input')).toHaveValue('Noch was');
      const next = chatRow('Henssler 0075 · Teil 2');
      await storeHandover(page, next, handoverFrom(old));
      await expect(tid(page, 'agent-continue')).toHaveText('Nochmal versuchen');
      await tid(page, 'agent-continue').click();
      await expect(tid(page, 'agent-handover')).toBeVisible();
    });
  });
}

test('REQ-018: nobody is moved who went elsewhere meanwhile; "Neuer Chat" stays an empty one', async ({
  page,
}) => {
  const old = chatRow('Henssler 0075');
  const next = chatRow('Henssler 0075 · Teil 2');
  await openAgent(page);
  await storeChat(page, old, photoChat(10));
  await storeHandover(page, next, handoverFrom(old));
  await openFromHistory(page, old);
  await holdLoads(page);
  await tid(page, 'agent-continue').click();
  await tid(page, 'agent-new').click();
  await releaseLoads(page);
  await expect(page.getByText('der neue Chat steht im Verlauf')).toBeVisible();
  await expect(tid(page, 'agent-start')).toBeVisible();
  await expect(tid(page, 'agent-handover')).toHaveCount(0);
});

test('AC-040: 36 photos in 8 messages are no long chat', async ({ page }) => {
  const id = chatRow('Kurz 0075');
  await openAgent(page);
  await storeChat(page, id, photoChat(9));
  await openFromHistory(page, id);
  await expect(tid(page, 'agent-turn-7-text')).toHaveText('Vorschläge 4');
  await expect(tid(page, 'agent-long-hint')).toHaveCount(0);
});
