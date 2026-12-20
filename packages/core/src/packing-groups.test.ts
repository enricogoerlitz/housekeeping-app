import { describe, expect, it } from 'vitest';

import { renamedGroupPath } from './ingredient-groups';
import {
  bagDeviations,
  bagSummary,
  duplicateBag,
  planAddBagToList,
  planAdoptBag,
  planEditPackingItem,
} from './packing';
import {
  bagGroupItems,
  bagItemGroupSortChanges,
  packingGroupSuggestions,
  renameBagGroup,
  renameBagGroupProblem,
  shownGroups,
} from './packing-groups';
import { enrico, trip } from './test-fixtures';
import { tripStripes } from './trips';
import type { PackingBag, PackingBagItem, PackingItem } from './types';

// Spec 0163: groups of Packstücke in a Reisetasche and in a packing list, with the path rules of
// ingredient groups (spec 0077).

const strand: PackingBag = { id: 'bag-strand', name: 'Strand', sort: 0 };
const bagItem = (id: string, name: string, group?: string, sort = 0): PackingBagItem => ({
  id,
  bagId: strand.id,
  name,
  quantity: undefined,
  perDay: false,
  sort,
  group,
});

describe('renamedGroupPath (spec 0077 rules, shared with recipes)', () => {
  it('AC-009: the group and its subgroups take the new name; others stay', () => {
    expect(renamedGroupPath('Kleidung', 'Kleidung', 'Anziehsachen')).toBe('Anziehsachen');
    expect(renamedGroupPath('Kleidung/Warm', 'kleidung', 'Anziehsachen')).toBe('Anziehsachen/Warm');
    expect(renamedGroupPath('Pflege', 'Kleidung', 'Anziehsachen')).toBe('Pflege');
    expect(renamedGroupPath(undefined, 'Kleidung', 'Anziehsachen')).toBe('');
  });

  it('AC-009: `to` is the whole path; an emptied name dissolves the group (as in recipes)', () => {
    expect(renamedGroupPath('Kleidung/Warm', 'Kleidung/Warm', 'Kleidung/Dick')).toBe(
      'Kleidung/Dick',
    );
    expect(renamedGroupPath('Kleidung/Warm', 'Kleidung', ' ')).toBe('Warm');
  });
});

describe('Reisetasche: groups (REQ-003, REQ-004)', () => {
  const items = [
    bagItem('sonnenbrille', 'Sonnenbrille', undefined, 0),
    bagItem('badehose', 'Badehose', 'Kleidung', 1),
    bagItem('pulli', 'Pulli', 'Kleidung/Warm', 2),
    bagItem('creme', 'Sonnencreme', 'Pflege', 3),
    bagItem('shorts', 'Shorts', 'Kleidung', 4),
    bagItem('deo', 'Deo', 'Pflege', 5),
  ];

  it('AC-009: renaming "Kleidung" changes it and its subgroup, nothing else', () => {
    expect(renameBagGroup(items, 'Kleidung', 'Anziehsachen')).toEqual([
      { id: 'badehose', group: 'Anziehsachen' },
      { id: 'pulli', group: 'Anziehsachen/Warm' },
      { id: 'shorts', group: 'Anziehsachen' },
    ]);
  });

  it('AC-010: renaming "Pflege" to "kleidung" joins both groups under the existing spelling', () => {
    expect(renameBagGroup(items, 'Pflege', 'kleidung')).toEqual([
      { id: 'creme', group: 'Kleidung' },
      { id: 'deo', group: 'Kleidung' },
    ]);
  });

  it('AC-003: a name too long or too deep, also for a subgroup, is refused', () => {
    expect(renameBagGroupProblem(items, 'Kleidung', 'a/b/c/d')).toBe(
      'Höchstens drei Ebenen, getrennt mit „/“',
    );
    expect(renameBagGroupProblem(items, 'Kleidung', 'x'.repeat(61))).toBe('Höchstens 60 Zeichen');
    expect(renameBagGroupProblem(items, 'Kleidung', 'a/b/c')).toBe(
      'Mit den Untergruppen: Höchstens drei Ebenen, getrennt mit „/“',
    );
    expect(renameBagGroupProblem(items, 'Kleidung', ' ')).toBe('Name fehlt');
    expect(renameBagGroupProblem(items, 'Kleidung', 'Anziehsachen')).toBeUndefined();
  });

  it('AC-012: "Gruppe löschen" takes the group with its subgroups', () => {
    expect(bagGroupItems(items, 'kleidung').map((item) => item.id)).toEqual([
      'badehose',
      'pulli',
      'shorts',
    ]);
    expect(bagSummary(2)).toBe('2 Packstücke');
    expect(bagSummary(1)).toBe('1 Packstück');
  });

  it('AC-002: the groups of the bag are the suggestions, in the order shown', () => {
    expect(packingGroupSuggestions(items)).toEqual(['Kleidung', 'Kleidung/Warm', 'Pflege']);
  });

  it('AC-015: moving "Badehose" down in "Kleidung" keeps the groups in their order', () => {
    // Shown: Sonnenbrille | Kleidung: Badehose, Shorts | Kleidung/Warm: Pulli | Pflege: Creme, Deo
    expect(bagItemGroupSortChanges(items, 'badehose', 1)).toEqual([
      { id: 'shorts', sort: 1 },
      { id: 'badehose', sort: 2 },
      { id: 'pulli', sort: 3 },
      { id: 'creme', sort: 4 },
    ]);
  });

  it('AC-015: in a bag without groups a move is the move of before', () => {
    const plain = [bagItem('a', 'A', undefined, 0), bagItem('b', 'B', undefined, 1)];
    expect(bagItemGroupSortChanges(plain, 'b', 0)).toEqual([
      { id: 'b', sort: 0 },
      { id: 'a', sort: 1 },
    ]);
    expect(bagItemGroupSortChanges(plain, 'b', 1)).toEqual([]);
    expect(bagItemGroupSortChanges(plain, 'gone', 0)).toEqual([]);
  });
});

describe('Packliste: groups of the open Packstücke (REQ-007)', () => {
  const rows = [
    bagItem('karten', 'Kartenspiel', undefined, 0),
    bagItem('badehose', 'Badehose', 'Kleidung', 1),
    bagItem('tuch', 'Strandtuch', 'Am Strand', 2),
    bagItem('hut', 'Sonnenhut', 'Sonnenschutz', 3),
    bagItem('tasche', 'Strandtasche', 'Am Strand', 4),
  ];

  it('AC-021: the groups keep the order of the Reisetasche, also when their first one is packed', () => {
    const open = new Set(['karten', 'hut', 'tasche']);
    const groups = shownGroups(rows, (item) => open.has(item.id));
    expect(groups.map((part) => [part.group, part.items.map((item) => item.id)])).toEqual([
      [undefined, ['karten']],
      ['Am Strand', ['tasche']],
      ['Sonnenschutz', ['hut']],
    ]);
  });

  it('AC-022: a group with nothing open is left out, also its empty parents', () => {
    const nested = [bagItem('a', 'A', 'Kleidung/Schuhe', 0), bagItem('b', 'B', 'Pflege', 1)];
    expect(shownGroups(nested, (item) => item.id === 'b').map((part) => part.group)).toEqual([
      'Pflege',
    ]);
    expect(shownGroups(nested, (item) => item.id === 'a')[0]?.subgroups?.[0]?.items).toHaveLength(
      1,
    );
    expect(shownGroups(nested, () => false)).toEqual([]);
  });
});

describe('Packliste: groups come along (REQ-005, REQ-006, REQ-008)', () => {
  const mallorca = trip('mallorca', [enrico.id], '2027-07-01', '2027-07-07', 'Mallorca');
  const items = [bagItem('badehose', 'Badehose', 'Kleidung', 0), bagItem('brille', 'Brille')];
  let counter = 0;
  const newId = () => `id-${++counter}`;

  it('AC-016: hanging "Strand" on "Mallorca" copies the groups', () => {
    const plan = planAddBagToList({
      trip: mallorca,
      bag: strand,
      bagItems: items,
      listBags: [],
      newId,
    });
    expect(plan.items.map((item) => [item.name, item.group])).toEqual([
      ['Badehose', 'Kleidung'],
      ['Brille', undefined],
    ]);
  });

  it('AC-017: "Duplizieren" keeps the groups', () => {
    const copy = duplicateBag(strand, items, [strand], newId);
    expect(copy.items.map((item) => item.group)).toEqual(['Kleidung', undefined]);
  });

  it('AC-018: a changed group is a deviation and "Übernehmen" sets it on open Packstücke', () => {
    const listBag = { id: 'lb', tripId: mallorca.id, bagId: strand.id, name: 'Strand', sort: 0 };
    const open: PackingItem = {
      id: 'open',
      listBagId: 'lb',
      name: 'Badehose',
      packed: false,
      packSeq: 0,
      sort: 0,
      bagItemId: 'badehose',
      fromBag: true,
    };
    const packed: PackingItem = {
      ...open,
      id: 'packed',
      name: 'Brille',
      bagItemId: 'brille',
      packed: true,
      group: 'Alt',
    };
    const [deviation] = bagDeviations({
      bag: strand,
      bagItems: [items[0] as PackingBagItem, { ...(items[1] as PackingBagItem), group: 'Neu' }],
      trips: tripStripes([mallorca], [enrico]),
      listBags: [listBag],
      items: [open, packed],
      today: '2027-06-01',
    });
    expect(deviation?.changed.map(({ item }) => item.id)).toEqual(['open']);
    expect(deviation?.keptPacked.map((item) => item.id)).toEqual(['packed']);
    if (!deviation) throw new Error('deviation missing');
    const plan = planAdoptBag({ deviation, items: [open, packed], days: 7, newId });
    expect(plan.update.map((item) => [item.id, item.group])).toEqual([['open', 'Kleidung']]);
  });

  it('AC-024: a Packstück of the packing list takes a group, an empty one is none', () => {
    const item: PackingItem = {
      id: 'kabel',
      listBagId: 'lb',
      name: 'Ladekabel',
      packed: false,
      packSeq: 0,
      sort: 0,
    };
    const base = { item, name: 'Ladekabel', perDay: false, days: 7 };
    expect(planEditPackingItem({ ...base, group: ' Technik / Kabel ' }).group).toBe(
      'Technik/Kabel',
    );
    expect(planEditPackingItem({ ...base, group: ' ' }).group).toBeUndefined();
    expect(planEditPackingItem(base).group).toBeUndefined();
    expect(() => planEditPackingItem({ ...base, group: 'a/b/c/d' })).toThrow(
      'Höchstens drei Ebenen, getrennt mit „/“',
    );
  });
});
