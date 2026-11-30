// Spec 0070, REQ-002 "Auswahl": a shared pick of recipes, restaurants and activities; set and
// removed with one tap, "Auswahl leeren" in one call with "Rückgängig", through the fake server and
// the other device's delta sync.
import { describe, expect, it } from 'vitest';

import { H, withBackend } from './backend-test-helpers';
import { clearSelection, isSelected, toggleSelection } from './selection';
import { getData } from './store';

const fx = withBackend();

describe('Auswahl (spec 0070, REQ-002)', () => {
  it('AC-002: a tap puts "Lasagne" into the selection, also on Nadja\'s device; a second tap removes it', async () => {
    await fx.startEnrico();
    toggleSelection('recipe', 'rec-lasagne');
    expect(isSelected(getData().selectionItems, 'recipe', 'rec-lasagne')).toBe(true);
    await fx.settle();
    expect(fx.server.rows(H, 'selection_items')).toEqual([
      expect.objectContaining({ kind: 'recipe', item_id: 'rec-lasagne' }),
    ]);
    const nadja = await fx.startNadja();
    await fx.settle(nadja);
    expect(fx.nadjaData(nadja).selectionItems).toEqual([
      expect.objectContaining({ kind: 'recipe', itemId: 'rec-lasagne' }),
    ]);

    toggleSelection('recipe', 'rec-lasagne');
    await fx.settle();
    expect(fx.server.rows(H, 'selection_items')).toEqual([]);
  });

  it('AC-003: "Auswahl leeren" empties it in one call; "Rückgängig" brings every pick back', async () => {
    await fx.startEnrico();
    toggleSelection('recipe', 'rec-lasagne');
    toggleSelection('restaurant', 'rest-enzo');
    toggleSelection('activity', 'act-bouldern');
    await fx.settle();
    fx.clearCalls();

    const undo = await clearSelection();
    await fx.settle();
    expect(fx.calls.map((call) => call.fn)).toContain('clearSelection');
    expect(getData().selectionItems).toEqual([]);
    expect(fx.server.rows(H, 'selection_items')).toEqual([]);

    await undo();
    await fx.settle();
    expect(
      fx.server
        .rows(H, 'selection_items')
        .map((row) => row.item_id)
        .sort(),
    ).toEqual(['act-bouldern', 'rec-lasagne', 'rest-enzo']);
  });
});
