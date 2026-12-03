// Spec 0075, REQ-018: "im neuen Chat weitermachen" through ai-agent. The new chat's row is in the
// history when the call is done; a failure leaves the old chat as it was and says what to do.
import type { AgentHandover } from '@housekeeping/core';
import { describe, expect, it } from 'vitest';

import { changeAgentHandover, continueInNewChat } from './agent-handover';
import { AiError } from './ai';
import { sendAgentMessage } from './ai-agent';
import { H, withBackend } from './backend-test-helpers';
import { getData, OfflineError } from './store';
import { TransportError } from './transport';

const fx = withBackend();

const OLD = 'cccccccc-0000-4000-8000-000000000001';
const NEW = 'cccccccc-0000-4000-8000-000000000002';
const texts = { task: 'Weiter', instructions: ['ohne Beilage'], open: [] };
const handover: AgentHandover = { ...texts, from: { chatId: OLD, title: 'Alt' }, created: [] };
const titles = () => getData().aiChats.map((chat) => chat.title);

async function withOldChat() {
  const engine = await fx.startEnrico();
  fx.server.setAi({
    agent: () => [{ type: 'chat', chatId: OLD, title: 'Alt' }, { type: 'done' }],
    agentHandover: () => ({ chatId: NEW, title: 'Alt · Teil 2' }),
    agentHandoverEdit: (_chatId, next) => ({ ...handover, ...next }),
  });
  await sendAgentMessage(
    { message: 'x', place: { source: 'device', label: 'Ohne Ort', radius: 'walk' } },
    () => undefined,
    new AbortController().signal,
  );
  return engine;
}

describe('continueInNewChat', () => {
  it('AC-036: gives the new chat back once its row is in the history', async () => {
    await withOldChat();
    await expect(continueInNewChat(OLD)).resolves.toBe(NEW);
    expect(titles()).toEqual(expect.arrayContaining(['Alt', 'Alt · Teil 2']));
  });

  it('AC-039: a failure adds no chat and says that the old one goes on', async () => {
    await withOldChat();
    for (const [code, reason, message] of [
      [
        'ai_unavailable',
        'unavailable',
        'Übergabe hat nicht geklappt – du bist weiter im alten Chat',
      ],
      ['ai_overloaded', 'overloaded', 'Der KI-Dienst ist gerade ausgelastet'],
      ['chat_busy', 'busy', 'Der Agent antwortet hier noch'],
    ] as const) {
      fx.server.failNext('ai-agent', new TransportError('transient', code, 503));
      const failed = await continueInNewChat(OLD).catch((error: unknown) => error);
      expect(failed).toBeInstanceOf(AiError);
      expect((failed as AiError).reason).toBe(reason);
      expect((failed as AiError).message).toContain(message);
      expect(titles()).toEqual(['Alt']);
    }
  });

  it('AC-041: a chat of a foreign household says "Chat nicht gefunden"', async () => {
    await withOldChat();
    const failed = await continueInNewChat(NEW).catch((error: unknown) => error);
    expect((failed as AiError).message).toBe('Chat nicht gefunden');
    const edited = await changeAgentHandover(NEW, texts).catch((error: unknown) => error);
    expect((edited as AiError).message).toBe('Chat nicht gefunden');
  });

  it('offline nothing is sent', async () => {
    const engine = await withOldChat();
    engine.setSimulatedOffline(true);
    await expect(continueInNewChat(OLD)).rejects.toBeInstanceOf(OfflineError);
    await expect(changeAgentHandover(OLD, texts)).rejects.toBeInstanceOf(OfflineError);
    expect(fx.server.rows(H, 'ai_chats')).toHaveLength(1);
  });

  it('"Ändern" gives the handover back as it is stored', async () => {
    await withOldChat();
    await expect(changeAgentHandover(OLD, { ...texts, task: 'Neu' })).resolves.toEqual({
      ...handover,
      task: 'Neu',
    });
  });
});
