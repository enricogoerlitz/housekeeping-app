// Spec 0163 against the fake server: the group of a Packstück in a Reisetasche and in a packing
// list — set, renamed, deleted, moved within, copied to a trip, adopted, restored — each one call.
import { describe, expect, it } from 'vitest';

import { H, withBackend } from './backend-test-helpers';
import {
  addPackingBagItem,
  adoptBagChanges,
  movePackingBagItem,
  removePackingBagGroup,
  removePackingItem,
  renamePackingBagGroup,
  updatePackingBagItem,
  updatePackingItem,
} from './commands-packing';
import { createTrip } from './commands-trips';
import { ENRICO } from './seed/demo';
import { getData, snapshot } from './store';

const fx = withBackend();

const bag = (name: string) => {
  const found = getData().packingBags.find((candidate) => candidate.name === name);
  if (!found) throw new Error(`fixture: ${name}`);
  return found;
};
const bagItem = (bagName: string, name: string) => {
  const found = getData().packingBagItems.find(
    (item) => item.bagId === bag(bagName).id && item.name === name,
  );
  if (!found) throw new Error(`fixture: ${name}`);
  return found;
};
const tripItems = (tripId: string) => {
  const listBags = new Set(
    getData()
      .packingListBags.filter((listBag) => listBag.tripId === tripId)
      .map((listBag) => listBag.id),
  );
  return getData().packingItems.filter((item) => listBags.has(item.listBagId));
};
const writes = () => fx.calls.map((call) => call.fn);

describe('Reisetasche: the group of a Packstück (REQ-001, REQ-003, REQ-004)', () => {
  it('AC-001, AC-004: a group is set as a trimmed path in one call, and cleared again', async () => {
    const engine = await fx.startEnrico();
    const skijacke = bagItem('Wintersport', 'Skijacke');
    fx.clearCalls();
    updatePackingBagItem(skijacke.id, { group: ' Kleidung / Warm ' });
    expect(bagItem('Wintersport', 'Skijacke').group).toBe('Kleidung/Warm');
    await fx.settle(engine);
    expect(writes()).toEqual(['applyChanges']);
    expect(fx.server.row(H, 'packing_bag_items', skijacke.id)).toMatchObject({
      item_group: 'Kleidung/Warm',
    });
    updatePackingBagItem(skijacke.id, { group: ' ' });
    await fx.settle(engine);
    expect(bagItem('Wintersport', 'Skijacke').group).toBeUndefined();
    expect(fx.server.row(H, 'packing_bag_items', skijacke.id)).toMatchObject({ item_group: null });
  });

  it('AC-003: too deep or too long is refused before anything is sent', async () => {
    const engine = await fx.startEnrico();
    const skijacke = bagItem('Wintersport', 'Skijacke');
    fx.clearCalls();
    expect(() => updatePackingBagItem(skijacke.id, { group: 'a/b/c/d' })).toThrow(
      'Höchstens drei Ebenen, getrennt mit „/“',
    );
    expect(() => updatePackingBagItem(skijacke.id, { group: 'x'.repeat(61) })).toThrow(
      'Höchstens 60 Zeichen',
    );
    await fx.settle(engine);
    expect(writes()).toEqual([]);
  });

  it('AC-009: renaming a group renames it with its subgroups in one call', async () => {
    const engine = await fx.startEnrico();
    updatePackingBagItem(bagItem('Wintersport', 'Skijacke').id, { group: 'Kleidung' });
    updatePackingBagItem(bagItem('Wintersport', 'Skihose').id, { group: 'Kleidung/Unten' });
    await fx.settle(engine);
    fx.clearCalls();
    renamePackingBagGroup(bag('Wintersport').id, 'Kleidung', 'Anziehsachen');
    await fx.settle(engine);
    expect(writes()).toEqual(['applyChanges']);
    expect(
      fx.server.row(H, 'packing_bag_items', bagItem('Wintersport', 'Skihose').id),
    ).toMatchObject({ item_group: 'Anziehsachen/Unten' });
    expect(bagItem('Wintersport', 'Skijacke').group).toBe('Anziehsachen');
    expect(() => renamePackingBagGroup(bag('Wintersport').id, 'Anziehsachen', ' ')).toThrow(
      'Name fehlt',
    );
  });

  it('AC-012: "Gruppe löschen" removes its Packstücke in one call, others stay', async () => {
    const engine = await fx.startEnrico();
    const helm = bagItem('Wintersport', 'Helm');
    const brille = bagItem('Wintersport', 'Skibrille');
    updatePackingBagItem(helm.id, { group: 'Schutz' });
    updatePackingBagItem(brille.id, { group: 'Schutz/Augen' });
    await fx.settle(engine);
    const before = getData().packingBagItems.length;
    fx.clearCalls();
    expect(removePackingBagGroup(bag('Wintersport').id, 'schutz')).toBe(2);
    await fx.settle(engine);
    expect(writes()).toEqual(['applyChanges']);
    expect(getData().packingBagItems).toHaveLength(before - 2);
    expect(fx.server.row(H, 'packing_bag_items', helm.id)).toBeUndefined();
    expect(fx.server.row(H, 'packing_bag_items', brille.id)).toBeUndefined();
  });

  it('AC-013: "Packstück hinzufügen" of a group adds it at the end of that group', async () => {
    const engine = await fx.startEnrico();
    const id = addPackingBagItem(bag('Wintersport').id, '2 Socken', 'Kleidung');
    await fx.settle(engine);
    expect(fx.server.row(H, 'packing_bag_items', id ?? '')).toMatchObject({
      name: 'Socken',
      quantity: 2,
      item_group: 'Kleidung',
    });
    expect(() => addPackingBagItem(bag('Wintersport').id, 'Mütze', 'a/b/c/d')).toThrow(
      'Höchstens drei Ebenen, getrennt mit „/“',
    );
  });

  it('AC-015: moving within a group keeps the groups in their order', async () => {
    const engine = await fx.startEnrico();
    const skijacke = bagItem('Wintersport', 'Skijacke');
    const helm = bagItem('Wintersport', 'Helm');
    updatePackingBagItem(skijacke.id, { group: 'Kleidung' });
    updatePackingBagItem(helm.id, { group: 'Kleidung' });
    await fx.settle(engine);
    fx.clearCalls();
    movePackingBagItem(helm.id, 0);
    await fx.settle(engine);
    expect(writes()).toEqual(['applyChanges']);
    const sortOf = (name: string) => bagItem('Wintersport', name).sort;
    expect(sortOf('Helm')).toBeLessThan(sortOf('Skijacke'));
    // Ungrouped Packstücke are shown first and keep their order before the group.
    expect(sortOf('Skihose')).toBeLessThan(sortOf('Helm'));
  });
});

describe('Packliste: the group comes along (REQ-005, REQ-006, REQ-008)', () => {
  it('AC-016: a new trip with "Wintersport" copies its groups', async () => {
    const engine = await fx.startEnrico();
    updatePackingBagItem(bagItem('Wintersport', 'Skijacke').id, { group: 'Kleidung' });
    await fx.settle(engine);
    const tripId = createTrip({
      memberIds: [ENRICO],
      from: '2027-02-01',
      to: '2027-02-07',
      note: 'Skiurlaub',
      bagIds: [bag('Wintersport').id],
    });
    await fx.settle(engine);
    const jacke = tripItems(tripId).find((item) => item.name === 'Skijacke');
    expect(jacke?.group).toBe('Kleidung');
    expect(fx.server.row(H, 'packing_items', jacke?.id ?? '')).toMatchObject({
      item_group: 'Kleidung',
    });
  });

  it('AC-018: a changed group is adopted into the open Packstück', async () => {
    const engine = await fx.startEnrico();
    const tripId = createTrip({
      memberIds: [ENRICO],
      from: '2027-02-01',
      to: '2027-02-07',
      note: 'Skiurlaub',
      bagIds: [bag('Wintersport').id],
    });
    await fx.settle(engine);
    updatePackingBagItem(bagItem('Wintersport', 'Skijacke').id, { group: 'Kleidung' });
    await fx.settle(engine);
    const plan = adoptBagChanges(bag('Wintersport').id, tripId);
    expect(plan?.update.map((item) => [item.name, item.group])).toEqual([['Skijacke', 'Kleidung']]);
    await fx.settle(engine);
    const jacke = tripItems(tripId).find((item) => item.name === 'Skijacke');
    expect(fx.server.row(H, 'packing_items', jacke?.id ?? '')).toMatchObject({
      item_group: 'Kleidung',
    });
  });

  it('AC-023: removing a Packstück and "Rückgängig" brings it back in its group', async () => {
    const engine = await fx.startEnrico();
    const tripId = createTrip({
      memberIds: [ENRICO],
      from: '2027-02-01',
      to: '2027-02-07',
      bagIds: [bag('Wintersport').id],
    });
    await fx.settle(engine);
    const helm = tripItems(tripId).find((item) => item.name === 'Helm');
    if (!helm) throw new Error('fixture');
    updatePackingItem(helm.id, { name: 'Helm', perDay: false, group: 'Schutz' });
    await fx.settle(engine);
    const restore = snapshot();
    removePackingItem(helm.id);
    await fx.settle(engine);
    restore();
    await fx.settle(engine);
    expect(fx.server.row(H, 'packing_items', helm.id)).toMatchObject({ item_group: 'Schutz' });
  });

  it('AC-024, AC-025: the group of a Packstück of the packing list, also in the Reisetasche', async () => {
    const engine = await fx.startEnrico();
    const tripId = createTrip({
      memberIds: [ENRICO],
      from: '2027-02-01',
      to: '2027-02-07',
      bagIds: [bag('Wintersport').id],
    });
    await fx.settle(engine);
    const item = (name: string) => {
      const found = tripItems(tripId).find((candidate) => candidate.name === name);
      if (!found) throw new Error(`fixture: ${name}`);
      return found;
    };
    fx.clearCalls();
    updatePackingItem(item('Helm').id, { name: 'Helm', perDay: false, group: 'Schutz' });
    await fx.settle(engine);
    expect(writes()).toEqual(['applyChanges']);
    expect(item('Helm').group).toBe('Schutz');
    expect(bagItem('Wintersport', 'Helm').group).toBeUndefined();
    updatePackingItem(item('Mütze').id, {
      name: 'Mütze',
      perDay: false,
      group: 'Kleidung',
      alsoInBag: true,
    });
    await fx.settle(engine);
    expect(item('Mütze').group).toBe('Kleidung');
    expect(fx.server.row(H, 'packing_bag_items', bagItem('Wintersport', 'Mütze').id)).toMatchObject(
      { item_group: 'Kleidung' },
    );
  });
});
