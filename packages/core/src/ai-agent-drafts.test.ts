import { describe, expect, it } from 'vitest';

import {
  AgentRequestSchema,
  AgentStreamEventSchema,
  extraForApp,
  extraOfCall,
  messagesFromItems,
  proposalStep,
} from './ai-agent';

// Spec 0123: the drafts of `propose_drafts` as an extra of the answer, for apps with and without
// the capability `drafts`, and in a chat loaded later.

const HOUSEHOLD = '22222222-2222-4333-8444-555555555555';
const calendar = (fields: Record<string, unknown>) => ({
  form: 'calendar_entry',
  ref: null,
  activity: null,
  restaurant: null,
  calendar_entry: {
    target: { kind: 'activity', name: null, id: null, ref: 'a1' },
    date: '2026-12-14',
    slot: null,
    starts_at: '13:35',
    ends_at: '18:55',
    note: 'ICE 845 · Wagen 12',
    notes: 'ab 13:37 Berlin Hbf, Gleis 7\nWagen 12, Plätze 15 und 16',
    people: [],
    guests: null,
    cook: null,
    repeat: null,
    ...fields,
  },
});
const args = JSON.stringify({
  title: 'Bahnfahrten',
  drafts: [
    {
      form: 'activity',
      ref: 'a1',
      calendar_entry: null,
      restaurant: null,
      activity: { name: 'DB Fahrt', address: null, description: null },
    },
    calendar({}),
    calendar({ date: '2026-12-20', starts_at: '12:05', ends_at: '17:25' }),
  ],
});
const shown = JSON.stringify({ shown: true, entries: 2 });

describe('the drafts card (spec 0123, REQ-004, REQ-006)', () => {
  it('AC-005: a call becomes one extra with the checked drafts; the stream takes it', () => {
    const extra = extraOfCall('propose_drafts', 'call_d', args, shown, '');
    expect(extra).toMatchObject({
      kind: 'drafts',
      id: 'call_d',
      title: 'Bahnfahrten',
      drafts: [
        { form: 'activity', ref: 'a1', activity: { name: 'DB Fahrt' } },
        { form: 'calendar_entry', line: 2, entry: { date: '2026-12-14', ends_at: '18:55' } },
        { form: 'calendar_entry', line: 3, entry: { date: '2026-12-20' } },
      ],
    });
    expect(AgentStreamEventSchema.safeParse({ type: 'extra', extra }).success).toBe(true);
    expect(extraForApp(extra!, { full: true, edits: true, drafts: true })).toEqual(extra);
    // Nothing shown (held back, nothing usable): no card in a loaded chat either.
    expect(extraOfCall('propose_drafts', 'call_d', args, '{"shown":false}', '')).toBeUndefined();
  });

  it('AC-022: an app without "drafts" gets plan lines of the collect card', () => {
    const extra = extraOfCall('propose_drafts', 'call_d', args, shown, '')!;
    expect(extraForApp(extra, { full: true, edits: true })).toEqual({
      kind: 'proposal',
      proposal: {
        id: 'call_d',
        title: 'Bahnfahrten',
        actions: [
          {
            kind: 'plan',
            target: 'activity',
            name: 'DB Fahrt',
            date: '2026-12-14',
            time: '13:35',
            note: 'ICE 845 · Wagen 12',
          },
          {
            kind: 'plan',
            target: 'activity',
            name: 'DB Fahrt',
            date: '2026-12-20',
            time: '12:05',
            note: 'ICE 845 · Wagen 12',
          },
        ],
      },
    });
    // An app from before spec 0069 reads plan lines too.
    expect(extraForApp(extra, {})).toMatchObject({ kind: 'proposal' });
  });

  it('AC-022: "drafts" is part of send and load; a loaded chat shows the drafts card', () => {
    const send = {
      action: 'send',
      householdId: HOUSEHOLD,
      message: 'Plan die Fahrten ein',
      place: { source: 'pinned', label: 'Berlin', radius: 'city' },
      timeZone: 'UTC',
      full: true,
      edits: true,
      drafts: true,
    };
    expect(AgentRequestSchema.safeParse(send).success).toBe(true);
    expect(
      AgentRequestSchema.safeParse({
        action: 'load',
        householdId: HOUSEHOLD,
        chatId: HOUSEHOLD,
        drafts: true,
      }).success,
    ).toBe(true);
    const items = [
      { type: 'message', role: 'user', content: [{ type: 'input_text', text: 'Plan sie ein' }] },
      { type: 'function_call', name: 'propose_drafts', call_id: 'call_d', arguments: args },
      { type: 'function_call_output', call_id: 'call_d', output: shown },
    ];
    const [, answer] = messagesFromItems(items, { full: true, edits: true, drafts: true });
    expect(answer?.extras[0]).toMatchObject({ kind: 'drafts', id: 'call_d' });
    const [, older] = messagesFromItems(items, { full: true, edits: true });
    expect(older?.extras[0]).toMatchObject({ kind: 'proposal' });
  });

  it('a call of drafts shows as its card, not as a step row', () => {
    expect(proposalStep('propose_drafts', args, shown, 't1')).toBeUndefined();
  });
});
