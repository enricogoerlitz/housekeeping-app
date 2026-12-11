// Spec 0153 against the fake server: "je Tag" in quarter steps, the quantity of the packing list
// rounded up like the database, invalid counts refused before sending and by the server.
import { bagItemsOf } from '@housekeeping/core';
import { describe, expect, it } from 'vitest';

import { H, withBackend } from './backend-test-helpers';
import { addPackingItem, updatePackingBagItem, updatePackingItem } from './commands-packing';
import { ENRICO } from './seed/demo';
import { getData } from './store';
import { TransportError } from './transport';

const fx = withBackend();

const bag = (name: string) => {
  const found = getData().packingBags.find((candidate) => candidate.name === name);
  if (!found) throw new Error(`fixture: ${name}`);
  return found;
};
const mallorca = () => {
  const found = getData().trips.find((trip) => trip.note === 'Urlaub Mallorca');
  if (!found) throw new Error('fixture: Urlaub Mallorca');
  return found;
};
const strandList = () => {
  const found = getData().packingListBags.find(
    (candidate) => candidate.tripId === mallorca().id && candidate.name === 'Strand',
  );
  if (!found) throw new Error('fixture: list bag Strand');
  return found;
};
const itemOf = (name: string) => {
  const found = getData().packingItems.find(
    (item) => item.listBagId === strandList().id && item.name === name,
  );
  if (!found) throw new Error(`fixture: ${name}`);
  return found;
};
const bagItemOf = (name: string) => {
  const found = bagItemsOf(bag('Strand').id, getData().packingBagItems).find(
    (item) => item.name === name,
  );
  if (!found) throw new Error(`fixture: bag item ${name}`);
  return found;
};

describe('"je Tag" in quarters (spec 0153)', () => {
  it('AC-001 / AC-006: "T-Shirts" set to 0,5 je Tag on the 7-day trip counts 4 on device and server', async () => {
    const engine = await fx.startEnrico();
    const shirts = itemOf('T-Shirts');
    updatePackingItem(shirts.id, { name: 'T-Shirts', count: 0.5, perDay: true });
    expect(itemOf('T-Shirts')).toMatchObject({ quantity: 4, perDay: 0.5 });
    await fx.settle(engine);
    expect(fx.server.row(H, 'packing_items', shirts.id)).toMatchObject({
      quantity: 4,
      per_day_quantity: 0.5,
    });
  });

  it('AC-005 / AC-017: a Packstück of the Reisetasche takes 0,25 je Tag', async () => {
    const engine = await fx.startEnrico();
    const shorts = bagItemOf('Shorts');
    updatePackingBagItem(shorts.id, { perDay: true, quantity: 0.25 });
    await fx.settle(engine);
    expect(fx.server.row(H, 'packing_bag_items', shorts.id)).toMatchObject({
      per_day: true,
      quantity: 0.25,
    });
  });

  it('AC-016: 1,5× without "je Tag" and 0,3 je Tag are refused before sending', async () => {
    const engine = await fx.startEnrico();
    const shorts = bagItemOf('Shorts');
    expect(() => updatePackingBagItem(shorts.id, { perDay: false, quantity: 1.5 })).toThrow(
      'Anzahl 1 bis 99',
    );
    expect(() => updatePackingBagItem(shorts.id, { perDay: true, quantity: 0.3 })).toThrow(
      'Je Tag 0,25 bis 99 in Schritten von 0,25',
    );
    await fx.settle(engine);
    expect(fx.calls.map((call) => call.fn)).not.toContain('applyChanges');
  });

  it('AC-012: "Pullover 0,5 je Tag" with "Auch in der Reisetasche" is 4× and "0,5 je Tag" there', async () => {
    const engine = await fx.startEnrico();
    const id = addPackingItem(strandList().id, 'Pullover 0,5 je Tag', { alsoInBag: true });
    await fx.settle(engine);
    expect(fx.server.row(H, 'packing_items', String(id))).toMatchObject({
      name: 'Pullover',
      quantity: 4,
      per_day_quantity: 0.5,
    });
    expect(bagItemOf('Pullover')).toMatchObject({ quantity: 0.5, perDay: true });
  });

  it('AC-010 / AC-015: the server counts 2,5 sent with 0,5 je Tag as 4, and refuses 0,3 je Tag', async () => {
    await fx.startEnrico();
    const shirts = itemOf('T-Shirts');
    const transport = fx.server.transport(ENRICO);
    await transport.applyChanges(H, [
      {
        kind: 'patch',
        table: 'packing_items',
        id: shirts.id,
        changes: { quantity: 2.5, per_day_quantity: 0.5 },
      },
    ]);
    expect(fx.server.row(H, 'packing_items', shirts.id)).toMatchObject({ quantity: 4 });
    await expect(
      transport.applyChanges(H, [
        {
          kind: 'patch',
          table: 'packing_items',
          id: shirts.id,
          changes: { per_day_quantity: 0.3 },
        },
      ]),
    ).rejects.toBeInstanceOf(TransportError);
    await expect(
      transport.applyChanges(H, [
        {
          kind: 'patch',
          table: 'packing_bag_items',
          id: bagItemOf('Badehose').id,
          changes: { quantity: 1.5, per_day: false },
        },
      ]),
    ).rejects.toBeInstanceOf(TransportError);
  });
});
