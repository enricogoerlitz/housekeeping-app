import { describe, expect, it } from 'vitest';

import { AgentRequestSchema, extrasForApp, extraOfCall, messagesFromItems } from './ai-agent';

// Spec 0127, REQ-006: drafts of the new forms only for an app with the capability `forms`; an older
// app gets them as lines "Neu anlegen" of the collect card, as propose_changes made them before.

const HOUSEHOLD = '22222222-2222-4333-8444-555555555555';
const NULLS = {
  ref: null,
  calendar_entry: null,
  activity: null,
  restaurant: null,
  trip: null,
  chore: null,
  recurring: null,
  article: null,
};
const kino = {
  ...NULLS,
  form: 'calendar_entry',
  calendar_entry: {
    target: { kind: 'text', name: 'Kino', id: null, ref: null },
    date: '2026-12-18',
    slot: null,
    starts_at: null,
    ends_at: null,
    note: null,
    notes: null,
    people: [],
    guests: null,
    cook: null,
    repeat: null,
  },
};
const rom = {
  ...NULLS,
  form: 'trip',
  trip: {
    kind: 'trip',
    from: '2027-03-03',
    to: '2027-03-07',
    people: ['Nadja'],
    note: 'Rom',
    planning: null,
  },
};
const args = JSON.stringify({ title: 'Plan', drafts: [kino, rom] });
const shown = JSON.stringify({ shown: true, entries: 2 });
const extra = extraOfCall('propose_drafts', 'call_f', args, shown, '')!;
const ROM_LINE = {
  kind: 'create_entry',
  entity: 'trip',
  name: 'Rom',
  fields: [
    { field: 'kind', value: 'Reise' },
    { field: 'from_on', value: '2027-03-03' },
    { field: 'to_on', value: '2027-03-07' },
    { field: 'people', value: 'Nadja' },
    { field: 'note', value: 'Rom' },
  ],
};

describe('the forms of spec 0127 for older apps (REQ-006)', () => {
  it('AC-022: an app with "forms" gets the drafts card as it is', () => {
    expect(extra).toMatchObject({
      kind: 'drafts',
      drafts: [{ form: 'calendar_entry' }, { form: 'trip', trip: { note: 'Rom' } }],
    });
    expect(extrasForApp(extra, { full: true, edits: true, drafts: true, forms: true })).toEqual([
      extra,
    ]);
  });

  it('AC-022: with "drafts" but without "forms": the entry as drafts, the trip as "Neu anlegen"', () => {
    expect(extrasForApp(extra, { full: true, edits: true, drafts: true })).toEqual([
      { ...extra, drafts: [extra.kind === 'drafts' && extra.drafts[0]] },
      {
        kind: 'proposal',
        proposal: { id: 'call_f:neu', title: 'Plan', actions: [ROM_LINE] },
      },
    ]);
  });

  it('AC-022: without "drafts" both are lines of one collect card', () => {
    expect(extrasForApp(extra, { full: true, edits: true })).toEqual([
      {
        kind: 'proposal',
        proposal: {
          id: 'call_f',
          title: 'Plan',
          actions: [{ kind: 'plan', target: 'text', name: 'Kino', date: '2026-12-18' }, ROM_LINE],
        },
      },
    ]);
  });

  it('AC-022: "forms" is part of send and load; a loaded chat of an older app gets the lines', () => {
    expect(
      AgentRequestSchema.safeParse({
        action: 'send',
        householdId: HOUSEHOLD,
        message: 'Reise nach Rom',
        place: { source: 'pinned', label: 'Berlin', radius: 'city' },
        timeZone: 'UTC',
        drafts: true,
        forms: true,
      }).success,
    ).toBe(true);
    expect(
      AgentRequestSchema.safeParse({
        action: 'load',
        householdId: HOUSEHOLD,
        chatId: HOUSEHOLD,
        drafts: true,
        forms: true,
      }).success,
    ).toBe(true);
    const items = [
      { type: 'message', role: 'user', content: [{ type: 'input_text', text: 'Rom' }] },
      { type: 'function_call', name: 'propose_drafts', call_id: 'call_f', arguments: args },
      { type: 'function_call_output', call_id: 'call_f', output: shown },
    ];
    const [, answer] = messagesFromItems(items, {
      full: true,
      edits: true,
      drafts: true,
      forms: true,
    });
    expect(answer?.extras).toHaveLength(1);
    const [, older] = messagesFromItems(items, { full: true, edits: true, drafts: true });
    expect(older?.extras.map((entry) => entry.kind)).toEqual(['drafts', 'proposal']);
  });
});
