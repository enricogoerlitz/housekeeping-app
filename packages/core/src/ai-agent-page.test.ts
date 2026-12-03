import { describe, expect, it } from 'vitest';

import { AgentRequestSchema, chatPageStart, messagesFromItems } from './ai-agent';

// Spec 0069, REQ-028: a chat opens with its newest messages and pages backwards.

const asked = (id: string, text = id) => ({
  id,
  type: 'message',
  role: 'user',
  content: [{ type: 'input_text', text }],
});
const answered = (id: string) => ({
  id,
  type: 'message',
  role: 'assistant',
  content: [{ type: 'output_text', text: id, annotations: [] }],
});
const call = (id: string) => ({ id, type: 'function_call', call_id: id, name: 'x', arguments: '' });

describe('chatPageStart (spec 0069, AC-037)', () => {
  const chat = Array.from({ length: 5 }, (_, at) => [
    asked(`f${at}`),
    call(`c${at}`),
    answered(`a${at}`),
  ]).flat();

  it('AC-037: the newest messages, beginning with a question', () => {
    expect(chatPageStart(chat, 4)).toBe(9);
    expect(messagesFromItems(chat.slice(9)).map((message) => message.text)).toEqual([
      'f3',
      'a3',
      'f4',
      'a4',
    ]);
    // An odd size takes the whole exchange.
    expect(chatPageStart(chat, 3)).toBe(9);
  });

  it('AC-037: fewer messages than a page: undefined, there may be more to read', () => {
    expect(chatPageStart(chat, 11)).toBeUndefined();
    expect(chatPageStart([], 4)).toBeUndefined();
    // Cut in the middle of an answer: what stands before its question does not count.
    expect(chatPageStart(chat.slice(1), 9)).toBeUndefined();
  });

  it('questions without an answer count as one message', () => {
    expect(chatPageStart([asked('a'), asked('b'), asked('c')], 2)).toBe(1);
  });
});

describe('the ids of the person’s messages (spec 0069, REQ-028)', () => {
  it('only with `ids`: clients without paging get none', () => {
    const items = [asked('m1'), answered('a1')];
    expect(messagesFromItems(items)[0]).not.toHaveProperty('id');
    const withIds = messagesFromItems(items, { ids: true });
    expect(withIds[0]?.id).toBe('m1');
    expect(withIds[1]).not.toHaveProperty('id');
  });
});

describe('the cursor in a request', () => {
  const load = (page: unknown) =>
    AgentRequestSchema.safeParse({
      action: 'load',
      householdId: 'bbbbbbbb-0000-4000-8000-000000000009',
      chatId: 'cccccccc-0000-4000-8000-000000000001',
      page,
    }).success;
  it('takes an item id, nothing that could change the address', () => {
    expect(load({})).toBe(true);
    expect(load({ before: 'msg_07adb-X' })).toBe(true);
    for (const before of ['', '../x', 'a?b=c', 'a&limit=1', 'x'.repeat(201)])
      expect(load({ before })).toBe(false);
  });
});
