import { describe, expect, it } from 'vitest';

import {
  AGENT_RADII,
  AgentRequestSchema,
  extraForApp,
  messagesFromItems,
  type AgentExtra,
} from './ai-agent';

// Spec 0214, REQ-007 (C14-01): a recipe card in a variant (spec 0210) reaches only an app that
// announces `variants`; an older app reads its strict schema and would refuse the whole chat.
const RECIPE = '11111111-2222-4333-8444-555555555555';
const HOUSEHOLD = '22222222-2222-4333-8444-555555555555';
const CHAT = '33333333-2222-4333-8444-555555555555';
const app = { full: true, edits: true, drafts: true, forms: true, collections: true };

const card: AgentExtra = {
  kind: 'entities',
  id: 'call_e',
  title: 'Schnell mit Hähnchen',
  items: [{ kind: 'recipe', id: RECIPE, variant: 'mit Hähnchen' }],
};

const stored = [
  { type: 'message', role: 'user', content: [{ type: 'input_text', text: 'Was mit Hähnchen?' }] },
  {
    type: 'function_call',
    call_id: 'call_e',
    name: 'show_entities',
    arguments: JSON.stringify({ title: 'Schnell mit Hähnchen', items: [] }),
  },
  {
    type: 'function_call_output',
    call_id: 'call_e',
    output: JSON.stringify({
      shown: true,
      title: 'Schnell mit Hähnchen',
      items: [{ kind: 'recipe', id: RECIPE, variant: 'mit Hähnchen' }],
    }),
  },
];

describe('spec 0214: variants only for an app that knows them', () => {
  it('AC-012: without `variants` the card comes without the variant', () => {
    expect(extraForApp(card, app)).toEqual({
      ...card,
      items: [{ kind: 'recipe', id: RECIPE }],
    });
  });

  it('AC-012: with `variants` the card keeps it', () => {
    expect(extraForApp(card, { ...app, variants: true })).toEqual(card);
  });

  it('AC-012: a loaded chat without `variants` has the card without the variant', () => {
    const extras = (options: Parameters<typeof messagesFromItems>[1]) =>
      messagesFromItems(stored, options).flatMap((message) => message.extras);
    expect(extras(app)).toEqual([{ ...card, items: [{ kind: 'recipe', id: RECIPE }] }]);
    expect(extras({ ...app, variants: true })).toEqual([card]);
  });

  it('AC-012: load and send take the flag', () => {
    const load = { action: 'load', householdId: HOUSEHOLD, chatId: CHAT, variants: true };
    expect(AgentRequestSchema.safeParse(load).success).toBe(true);
    expect(AgentRequestSchema.safeParse({ ...load, variants: 'yes' }).success).toBe(false);
    const send = {
      action: 'send',
      householdId: HOUSEHOLD,
      message: 'Hallo',
      place: { source: 'pinned', label: 'Zuhause', radius: AGENT_RADII[0] },
      timeZone: 'Europe/Berlin',
      variants: true,
    };
    expect(AgentRequestSchema.safeParse(send).success).toBe(true);
  });
});
