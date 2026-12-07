import { describe, expect, it } from 'vitest';

import {
  AGENT_LIMITS,
  AgentRequestSchema,
  AgentStatusReplySchema,
  AgentStreamEventSchema,
  agentEnvironment,
  changeOutput,
  extraForApp,
  extraOfCall,
  longChat,
  messagesFromItems,
  weekFillOutput,
} from './ai-agent';
import { ErrorCodeSchema } from './ai-contract';

// Spec 0067, step C: the variant from the chat, "Füll die Woche", bulk passes and the operation of
// the agent (one answer per chat, long chats, the environment of a conversation).

const RECIPE = '11111111-2222-4333-8444-555555555555';
const HOUSEHOLD = '22222222-2222-4333-8444-555555555555';
const week = {
  from: '2026-11-30',
  to: '2026-12-06',
  slot: null,
  vegetarian: 2,
  quick_days: ['2026-12-02'],
  guest_days: [{ date: '2026-12-05', count: 2 }],
  skip_days: [],
};

describe('change_recipe and fill_week as cards', () => {
  it('a variant of an existing recipe comes back from the output (the recipe the function found)', () => {
    const output = changeOutput({ id: RECIPE, title: 'Lasagne' }, 'vegetarische Variante');
    expect(
      extraOfCall(
        'change_recipe',
        'call_1',
        JSON.stringify({ id: null, name: 'Lasagne', wish: 'vegetarische Variante' }),
        output,
        '',
      ),
    ).toEqual({
      kind: 'recipe_change',
      id: 'call_1',
      recipeId: RECIPE,
      title: 'Lasagne',
      wish: 'vegetarische Variante',
    });
  });

  it('a recipe the function did not find gives no card, whatever the model sent', () => {
    expect(
      extraOfCall(
        'change_recipe',
        'call_1',
        JSON.stringify({ id: RECIPE, name: 'Lasagne', wish: 'vegan' }),
        JSON.stringify({ error: 'recipe_not_found' }),
        '',
      ),
    ).toBeUndefined();
  });

  it('REQ-014: the week to fill is the checked wishes; the dishes are the app’s', () => {
    const extra = extraOfCall('fill_week', 'call_2', JSON.stringify(week), weekFillOutput(), '');
    expect(extra).toEqual({
      kind: 'week_fill',
      id: 'call_2',
      wishes: {
        from: '2026-11-30',
        to: '2026-12-06',
        vegetarian: 2,
        quick: ['2026-12-02'],
        guests: [{ date: '2026-12-05', count: 2 }],
        skip: [],
      },
    });
    expect(AgentStreamEventSchema.safeParse({ type: 'extra', extra }).success).toBe(true);
    expect(
      extraOfCall('fill_week', 'call_2', '{"from":"x"}', weekFillOutput(), ''),
    ).toBeUndefined();
  });

  it('a stored chat shows both cards again', () => {
    const items = [
      {
        type: 'message',
        role: 'user',
        content: [
          { type: 'input_text', text: '[KONTEXT]\n[/KONTEXT]' },
          { type: 'input_text', text: 'Füll die Woche' },
        ],
      },
      { type: 'function_call', name: 'fill_week', call_id: 'c1', arguments: JSON.stringify(week) },
      { type: 'function_call_output', call_id: 'c1', output: weekFillOutput() },
    ];
    expect(messagesFromItems(items)[1]?.extras.map((extra) => extra.kind)).toEqual(['week_fill']);
  });
});

describe('operation (REQ-015)', () => {
  it('AC-024: the app asks whether an answer runs; the answer is only yes or no', () => {
    expect(
      AgentRequestSchema.parse({ action: 'status', householdId: HOUSEHOLD, chatId: RECIPE }),
    ).toEqual({ action: 'status', householdId: HOUSEHOLD, chatId: RECIPE });
    expect(AgentRequestSchema.safeParse({ action: 'status', householdId: HOUSEHOLD }).success).toBe(
      false,
    );
    expect(AgentStatusReplySchema.parse({ answering: true })).toEqual({ answering: true });
    expect(ErrorCodeSchema.parse('chat_busy')).toBe('chat_busy');
  });

  it('from about 30 messages the chat suggests a new one; the hard end comes much later', () => {
    expect(longChat(29, 0)).toBe(false);
    expect(longChat(30, 0)).toBe(true);
    // Model runs, not answers: one answer takes up to five (the row keeps at most 100).
    expect(AGENT_LIMITS.turns).toBe(95);
  });

  it('spec 0069, decision 8: 150,000 characters are a long chat too, however few messages', () => {
    expect(longChat(4, 149_999)).toBe(false);
    expect(longChat(4, 150_000)).toBe(true);
  });

  it('decision 13: the environment of a conversation comes from the agent’s name', () => {
    expect(agentEnvironment('household-agent-preview')).toBe('preview');
    expect(agentEnvironment('household-agent-prod')).toBe('prod');
    expect(agentEnvironment('household-agent-local')).toBe('local');
    expect(agentEnvironment('my-agent')).toBeUndefined();
  });
});

describe('spec 0103: values to fix reach only an app that shows them', () => {
  const trip = JSON.stringify({
    title: 'Reise',
    mode: 'create',
    entity: 'trip',
    entries: [
      {
        id: null,
        name: 'München',
        fields: [
          { field: 'from_on', value: '20.12.2026' },
          { field: 'to_on', value: '2026-12-23' },
        ],
      },
    ],
    more: null,
  });
  const servings = JSON.stringify({
    title: 'Portionen',
    mode: 'change',
    entity: 'recipe',
    entries: [{ id: RECIPE, name: 'Lasagne', fields: [{ field: 'servings', value: 'drei' }] }],
    more: null,
  });

  it('AC-001: the card keeps the wrong value with its reason; the stream takes it', () => {
    const extra = extraOfCall('propose_changes', 'call_t', trip, '{}', '');
    expect(extra).toMatchObject({
      kind: 'proposal',
      proposal: {
        actions: [
          {
            fields: [
              {
                field: 'from_on',
                value: '20.12.2026',
                problem: 'Ein Tag wie 2026-12-24 (JJJJ-MM-TT)',
              },
              { field: 'to_on', value: '2026-12-23' },
            ],
          },
        ],
      },
    });
    expect(AgentStreamEventSchema.safeParse({ type: 'extra', extra }).success).toBe(true);
    expect(extraForApp(extra!, { full: true, edits: true })).toEqual(extra);
  });

  it('AC-006: an app without "edits" gets the card as before, without the wrong values', () => {
    const extra = extraOfCall('propose_changes', 'call_t', trip, '{}', '')!;
    expect(extraForApp(extra, { full: true })).toMatchObject({
      proposal: { actions: [{ fields: [{ field: 'to_on', value: '2026-12-23' }] }] },
    });
    const only = extraOfCall('propose_changes', 'call_s', servings, '{}', '')!;
    expect(only).toBeDefined();
    expect(extraForApp(only, { full: true })).toBeUndefined();
    expect(extraForApp(only, {})).toBeUndefined();
  });

  it('AC-006: "edits" is part of send and load', () => {
    const base = {
      householdId: HOUSEHOLD,
      message: 'Hallo',
      place: { source: 'pinned', label: 'Berlin', radius: 'city' },
      timeZone: 'UTC',
    };
    expect(
      AgentRequestSchema.safeParse({
        action: 'send',
        ...base,
        badges: [],
        attachments: [],
        full: true,
        edits: true,
      }).success,
    ).toBe(true);
    expect(
      AgentRequestSchema.safeParse({
        action: 'load',
        householdId: HOUSEHOLD,
        chatId: RECIPE,
        full: true,
        edits: true,
      }).success,
    ).toBe(true);
  });

  it('AC-006: a chat opened later shows the values to fix only with "edits"', () => {
    const items = [
      { type: 'message', role: 'user', content: [{ type: 'input_text', text: 'Reise' }] },
      { type: 'function_call', call_id: 'call_t', name: 'propose_changes', arguments: trip },
      { type: 'function_call_output', call_id: 'call_t', output: '{"shown":true}' },
    ];
    const fieldsOf = (options: { full?: boolean; edits?: boolean }) =>
      messagesFromItems(items, options).flatMap((message) =>
        message.extras.flatMap((extra) =>
          extra.kind === 'proposal' ? (extra.proposal.actions[0]?.fields ?? []) : [],
        ),
      );
    expect(fieldsOf({ full: true, edits: true })).toHaveLength(2);
    expect(fieldsOf({ full: true })).toEqual([{ field: 'to_on', value: '2026-12-23' }]);
  });
});
