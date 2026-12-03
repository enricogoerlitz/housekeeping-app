import { describe, expect, it } from 'vitest';

import { storedAnswer } from './agent-resume';
import type { AgentMessage } from './ai-agent';

const message = (role: AgentMessage['role'], text: string): AgentMessage => ({
  role,
  text,
  cards: [],
  followUps: [],
  sources: [],
  steps: [],
  extras: [],
});
const asked = (text: string) => message('user', text);
const answer = (text: string) => message('assistant', text);

describe('spec 0069, REQ-019: the answer to the last message in the chat as stored', () => {
  it('AC-023: the question and its answer are there', () => {
    const messages = [asked('A'), answer('a'), asked('B'), answer('b')];
    expect(storedAnswer(messages, 'B', 1)).toEqual({
      arrived: true,
      before: [asked('A'), answer('a')],
    });
  });

  it('AC-024: nothing of the message was stored', () => {
    const messages = [asked('A'), answer('a')];
    expect(storedAnswer(messages, 'B', 1)).toEqual({ arrived: false, before: messages });
    expect(storedAnswer([], 'B', 1)).toEqual({ arrived: false, before: [] });
  });

  it('AC-024: the question was stored, its answer not: it is replaced by the next attempt', () => {
    const messages = [asked('A'), answer('a'), asked('B')];
    expect(storedAnswer(messages, 'B', 1)).toEqual({
      arrived: false,
      before: [asked('A'), answer('a')],
    });
  });

  it('the same words twice: the answer to the first is not the one to the second', () => {
    const once = [asked('Ja'), answer('a')];
    expect(storedAnswer(once, 'Ja', 2)).toEqual({ arrived: false, before: once });
    const twice = [...once, asked('Ja'), answer('b')];
    expect(storedAnswer(twice, 'Ja', 2)).toEqual({ arrived: true, before: once });
  });
});
