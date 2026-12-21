import { describe, expect, it } from 'vitest';

import { CHANGE_PARAMETERS } from './agent-changes';
import { parseChangeProposal } from './agent-proposals';

// Spec 0127, REQ-002 (decision 1): new entries are drafts of propose_drafts; propose_changes only
// changes. A chat stored before still shows its lines "Neu anlegen".

const create = JSON.stringify({
  title: null,
  mode: 'create',
  entity: 'chore',
  entries: [
    {
      id: null,
      name: 'Fenster putzen',
      fields: [{ field: 'recurrence', value: 'alle 28 Tage' }],
    },
  ],
  more: null,
});

describe('propose_changes without "create" (spec 0127, REQ-002)', () => {
  // Spec 0165, decision 2: "create" stays only for a collection, which has no window to draft in.
  it('AC-006: the tool knows "change", and "create" only for a collection', () => {
    expect(CHANGE_PARAMETERS.properties.mode.enum).toEqual(['change', 'create']);
    expect(CHANGE_PARAMETERS.properties.mode.description).toMatch(/nur bei entity collection/);
    expect(CHANGE_PARAMETERS.properties.mode.description).toMatch(/propose_drafts/);
  });

  it('AC-006: a live call with "create" gives nothing, with the reason', () => {
    const parsed = parseChangeProposal(create, 'call_c', { allowCreate: false });
    expect(parsed.invalid).toBe('not_creatable');
    expect(parsed.proposal.actions).toEqual([]);
  });

  it('AC-023: a stored chat still reads its lines "Neu anlegen"', () => {
    const parsed = parseChangeProposal(create, 'call_c');
    expect(parsed.proposal.actions).toEqual([
      expect.objectContaining({ kind: 'create_entry', entity: 'chore', name: 'Fenster putzen' }),
    ]);
  });
});
