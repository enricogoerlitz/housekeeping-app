import { describe, expect, it } from 'vitest';

import {
  applyQueue,
  confirmBase,
  discardRejected,
  dispatched,
  dropRejectedOutside,
  enqueue,
  markRejected,
  PACK_BATCH_LIMIT,
  packBatch,
  parseStoredQueue,
  queueEffect,
  remapQueue,
  requeue,
  sendableEntries,
  signOutWarning,
  unsentChangeCount,
  workoutSyncMarks,
  type QueuedContribution,
  type OfflineQueueEntry,
  type WorkoutEntry,
} from './offline-queue';
import type { Row, TableRows } from './sync-delta';
import type { Workout } from './workouts';

function shoppingItem(id: string, articleId: string, rest: Partial<Row> = {}): Row {
  return {
    id,
    household_id: 'h1',
    article_id: articleId,
    checked: false,
    checked_at: null,
    checked_by: null,
    check_seq: 0,
    not_available: false,
    ...rest,
  };
}

function base(): TableRows {
  return {
    articles: {
      milk: { id: 'milk', name: 'Milch', name_key: 'milch', synonym_keys: [], area_id: null },
      bread: {
        id: 'bread',
        name: 'Brot',
        name_key: 'brot',
        synonym_keys: ['baguette'],
        area_id: 'a1',
      },
      butter: { id: 'butter', name: 'Butter', name_key: 'butter', synonym_keys: [], area_id: null },
    },
    shopping_items: {
      i1: shoppingItem('i1', 'milk'),
      i2: shoppingItem('i2', 'butter', {
        checked: true,
        checked_at: '2026-11-20T09:00:00Z',
        checked_by: 'p2',
        check_seq: 3,
      }),
    },
    shopping_contributions: {
      c1: { id: 'c1', item_id: 'i2', source: { kind: 'manual' }, count: 1 },
    },
  };
}

const item = (tables: TableRows, id: string) => tables.shopping_items?.[id];

function contribution(id: string, name: string, rest: Partial<QueuedContribution> = {}) {
  return { clientContributionId: id, articleName: name, nameKey: name.toLowerCase(), ...rest };
}

function addEntry(
  clientItemId: string,
  contributions: QueuedContribution[],
): Extract<OfflineQueueEntry, { kind: 'add' }> {
  return {
    kind: 'add',
    householdId: 'h1',
    clientItemId,
    clientArticleId: `art-${clientItemId}`,
    contributions,
  };
}

const check = (
  itemId: string,
  checked: boolean,
  seenCheckSeq = 0,
  onList = false,
): OfflineQueueEntry => ({ kind: 'check', itemId, checked, seenCheckSeq, onList });

describe('enqueue and queueEffect: checking', () => {
  it('AC-021: checking offline is queued and visible at once', () => {
    const tables = base();
    const queue = enqueue([], check('i1', true), item(tables, 'i1'));
    expect(queue).toEqual([check('i1', true)]);
    expect(item(applyQueue(tables, queue, 'h1'), 'i1')?.checked).toBe(true);
  });

  it('AC-022: unchecking queues the check_seq that was seen, also after more toggles', () => {
    const tables = base();
    let queue = enqueue([], check('i2', false, 3), item(tables, 'i2'));
    queue = enqueue(queue, check('i2', true, 3), item(tables, 'i2'));
    expect(queue).toEqual([]);
    queue = enqueue(queue, check('i2', false, 3), item(tables, 'i2'));
    // A repeated tap with the same outcome keeps the first entry and the sequence it saw.
    queue = enqueue(queue, check('i2', false, 4), item(tables, 'i2'));
    expect(queue).toEqual([check('i2', false, 3)]);
    expect(item(applyQueue(tables, queue, 'h1'), 'i2')).toMatchObject({
      checked: false,
      checked_at: null,
      checked_by: null,
    });
  });

  it('toggling back to the state the item had when first queued leaves nothing to send', () => {
    const tables = base();
    let queue = enqueue([], check('i1', true), item(tables, 'i1'));
    queue = enqueue(queue, check('i1', false), item(tables, 'i1'));
    expect(queue).toEqual([]);
  });

  it('a tap that does not change the base state is not queued', () => {
    expect(enqueue([], check('i2', true, 3), item(base(), 'i2'))).toEqual([]);
  });

  it('never coalesces across an add', () => {
    const tables = base();
    const add = addEntry('t1', [contribution('k1', 'Milch')]);
    const queue = enqueue([check('i1', true), add], check('i1', false), item(tables, 'i1'));
    expect(queue).toEqual([check('i1', true), add, check('i1', false)]);
  });

  it('coalesces checks of an item created offline after the add that created it', () => {
    const add = addEntry('t1', [contribution('k1', 'Tahini')]);
    let queue = enqueue([add], check('t1', true), undefined);
    expect(queue).toEqual([add, check('t1', true)]);
    queue = enqueue(queue, check('t1', false), undefined);
    expect(queue).toEqual([add]);
  });

  it('AC-025: checking an item that was deleted meanwhile changes nothing', () => {
    const tables = base();
    expect(queueEffect(check('gone', true), tables, 'h1')).toBe(tables);
  });

  it('AC-024: the queue survives a reload (serialised) and still shows three checked items', () => {
    const tables = base();
    tables.shopping_items = {
      ...tables.shopping_items,
      i3: shoppingItem('i3', 'bread'),
      i4: shoppingItem('i4', 'eggs'),
    };
    let queue: OfflineQueueEntry[] = [];
    for (const id of ['i1', 'i3', 'i4']) queue = enqueue(queue, check(id, true), item(tables, id));

    const reloaded = JSON.parse(JSON.stringify(queue)) as OfflineQueueEntry[];
    const visible = applyQueue(tables, reloaded, 'h1');
    expect(['i1', 'i3', 'i4'].map((id) => item(visible, id)?.checked)).toEqual([true, true, true]);
    expect(reloaded).toEqual(queue);
  });
});

describe('checking on "Liste" (spec 0025, REQ-006)', () => {
  it('AC-024: offline a check on the list is visible at once and marked "auf der Liste"', () => {
    const tables = base();
    const queue = enqueue([], check('i1', true, 0, true), item(tables, 'i1'));
    expect(item(applyQueue(tables, queue, 'h1'), 'i1')).toMatchObject({
      checked: true,
      checked_on_list: true,
    });
  });

  it('AC-022: "Rückgängig" takes the check and its mark back', () => {
    const tables = base();
    tables.shopping_items = {
      ...tables.shopping_items,
      i2: { ...tables.shopping_items?.i2, id: 'i2', checked: true, checked_on_list: true },
    };
    const queue = enqueue([], check('i2', false, 3), item(tables, 'i2'));
    expect(item(applyQueue(tables, queue, 'h1'), 'i2')).toMatchObject({
      checked: false,
      checked_on_list: false,
    });
  });

  it('a check in the store is not marked', () => {
    const tables = base();
    const queue = enqueue([], check('i1', true), item(tables, 'i1'));
    expect(item(applyQueue(tables, queue, 'h1'), 'i1')?.checked_on_list).toBe(false);
  });

  it('a stored entry of the older app without onList is kept as a check in the store', () => {
    const old = { kind: 'check', itemId: 'i1', checked: true, seenCheckSeq: 2 };
    expect(parseStoredQueue([old])).toEqual({ entries: [check('i1', true, 2)], dropped: 0 });
  });

  it('adding to an item checked on the list reopens it without the mark', () => {
    const tables = base();
    tables.shopping_items = {
      ...tables.shopping_items,
      i1: { ...tables.shopping_items?.i1, id: 'i1', checked: true, checked_on_list: true },
    };
    const name = String(tables.articles?.[String(tables.shopping_items.i1?.article_id)]?.name);
    const added = applyQueue(tables, [addEntry('t1', [contribution('k1', name)])], 'h1');
    expect(item(added, 'i1')).toMatchObject({ checked: false, checked_on_list: false });
  });
});

describe('enqueue and queueEffect: not available and area', () => {
  it('"nicht da" toggles coalesce like checks', () => {
    const tables = base();
    const on: OfflineQueueEntry = { kind: 'notAvailable', itemId: 'i1', value: true };
    let queue = enqueue([], on, item(tables, 'i1'));
    expect(item(applyQueue(tables, queue, 'h1'), 'i1')?.not_available).toBe(true);
    queue = enqueue(
      queue,
      { kind: 'notAvailable', itemId: 'i1', value: false },
      item(tables, 'i1'),
    );
    expect(queue).toEqual([]);
  });

  it('assigning an area keeps only the last choice and vanishes when back at the base area', () => {
    const tables = base();
    const article = tables.articles?.milk;
    let queue = enqueue([], { kind: 'assignArea', articleId: 'milk', areaId: 'a1' }, article);
    queue = enqueue(queue, { kind: 'assignArea', articleId: 'milk', areaId: 'a2' }, article);
    expect(queue).toEqual([{ kind: 'assignArea', articleId: 'milk', areaId: 'a2' }]);
    expect(applyQueue(tables, queue, 'h1').articles?.milk?.area_id).toBe('a2');

    queue = enqueue(queue, { kind: 'assignArea', articleId: 'milk', areaId: null }, article);
    expect(queue).toEqual([]);
  });

  it('an area for an article that is gone changes nothing', () => {
    const tables = base();
    expect(queueEffect({ kind: 'assignArea', articleId: 'gone', areaId: 'a1' }, tables, 'h1')).toBe(
      tables,
    );
  });
});

describe('queueEffect: adding', () => {
  it('appends to the open item of the article found by name key or synonym key', () => {
    const tables = base();
    tables.shopping_items = { ...tables.shopping_items, i3: shoppingItem('i3', 'bread') };
    const next = queueEffect(
      addEntry('t1', [contribution('k1', 'Baguette', { count: 2, note: 'hell' })]),
      tables,
      'h1',
    );
    expect(next.shopping_items?.t1).toBeUndefined();
    expect(next.shopping_contributions?.k1).toEqual({
      id: 'k1',
      item_id: 'i3',
      source: { kind: 'manual' },
      count: 2,
      qty: null,
      unit: null,
      note: 'hell',
    });
  });

  it('reopens a checked item with only the new contribution', () => {
    const next = queueEffect(addEntry('t1', [contribution('k1', 'Butter')]), base(), 'h1');
    expect(item(next, 'i2')).toMatchObject({
      checked: false,
      checked_at: null,
      checked_by: null,
      not_available: false,
    });
    expect(Object.keys(next.shopping_contributions ?? {})).toEqual(['k1']);
  });

  it('creates a new item, and an article for an unknown name, under the client ids', () => {
    const next = queueEffect(
      addEntry('t1', [contribution('k1', 'Tahini', { qty: 300, unit: 'g' })]),
      base(),
      'h1',
    );
    expect(next.articles?.['art-t1']).toMatchObject({ name: 'Tahini', name_key: 'tahini' });
    expect(item(next, 't1')).toMatchObject({
      household_id: 'h1',
      article_id: 'art-t1',
      checked: false,
      check_seq: 0,
    });
    expect(next.shopping_contributions?.k1).toMatchObject({ item_id: 't1', qty: 300, unit: 'g' });
  });

  it('AC-023: two offline adds of the same name end up as one item with both contributions', () => {
    const queue = [
      addEntry('t1', [contribution('k1', 'Brot')]),
      addEntry('t2', [contribution('k2', 'Brot', { count: 2 })]),
    ];
    const visible = applyQueue(base(), queue, 'h1');
    const bread = Object.values(visible.shopping_items ?? {}).filter(
      (row) => row.article_id === 'bread',
    );
    expect(bread.map((row) => row.id)).toEqual(['t1']);
    const contributions = Object.values(visible.shopping_contributions ?? {}).filter(
      (row) => row.item_id === 't1',
    );
    expect(contributions.map((row) => row.id)).toEqual(['k1', 'k2']);
  });

  it('ADR-0012: an add for another household changes nothing in this household', () => {
    const tables = base();
    const entry = { ...addEntry('t1', [contribution('k1', 'Brot')]), householdId: 'h2' };
    expect(queueEffect(entry, tables, 'h1')).toBe(tables);
  });

  it('rejects an add whose contributions name different articles, or none', () => {
    expect(() =>
      enqueue(
        [],
        addEntry('t1', [contribution('k1', 'Brot'), contribution('k2', 'Milch')]),
        undefined,
      ),
    ).toThrow(/one article/);
    expect(() => enqueue([], addEntry('t1', []), undefined)).toThrow(/one article/);
  });
});

describe('remapQueue', () => {
  it('rewrites temporary item and article ids to the ones the server returned', () => {
    const untouched = check('i1', true);
    const queue: OfflineQueueEntry[] = [
      check('t1', true),
      { kind: 'notAvailable', itemId: 't1', value: true },
      { kind: 'assignArea', articleId: 'art-t1', areaId: 'a1' },
      untouched,
    ];
    const next = remapQueue(queue, { t1: 'real-item', 'art-t1': 'real-article' });
    expect(next).toEqual([
      check('real-item', true),
      { kind: 'notAvailable', itemId: 'real-item', value: true },
      { kind: 'assignArea', articleId: 'real-article', areaId: 'a1' },
      untouched,
    ]);
    expect(next[3]).toBe(untouched);
  });
});

describe('parseStoredQueue', () => {
  it('AC-024: keeps every valid entry of a stored queue, in order', () => {
    const queue: OfflineQueueEntry[] = [
      check('i1', true, 2),
      { kind: 'notAvailable', itemId: 'i1', value: true },
      addEntry('t1', [contribution('k1', 'Milch', { count: 2, unit: 'l', note: 'bio' })]),
      { kind: 'assignArea', articleId: 'milk', areaId: null },
    ];
    expect(parseStoredQueue(JSON.parse(JSON.stringify(queue)))).toEqual({
      entries: queue,
      dropped: 0,
    });
  });

  it('nothing stored is an empty queue, not a loss', () => {
    expect(parseStoredQueue(undefined)).toEqual({ entries: [], dropped: 0 });
  });

  it('drops entries that do not have the shape of a store action and counts them', () => {
    const valid = check('i1', true);
    const stored: unknown[] = [
      { kind: 'check', itemId: 'i2', checked: 'yes', seenCheckSeq: 0 },
      valid,
      { kind: 'delete', itemId: 'i1' },
      { kind: 'assignArea', articleId: 'milk' },
      addEntry('t1', [contribution('k1', 'Milch'), contribution('k2', 'Brot')]),
      addEntry('t2', []),
      'check',
      null,
    ];
    expect(parseStoredQueue(stored)).toEqual({ entries: [valid], dropped: 7 });
  });

  it('a stored value that is no list at all counts as one lost entry', () => {
    expect(parseStoredQueue({ kind: 'check' })).toEqual({ entries: [], dropped: 1 });
  });
});

function packingItemRow(id: string, rest: Partial<Row> = {}): Row {
  return {
    id,
    household_id: 'h1',
    list_bag_id: 'l1',
    name: id,
    quantity: null,
    per_day_quantity: null,
    packed: false,
    packed_at: null,
    packed_by: null,
    pack_seq: 0,
    sort: 0,
    ...rest,
  };
}

function packingTables(): TableRows {
  return {
    packing_items: {
      p1: packingItemRow('p1'),
      p2: packingItemRow('p2'),
      p3: packingItemRow('p3'),
      p4: packingItemRow('p4'),
      p5: packingItemRow('p5'),
      ladekabel: packingItemRow('ladekabel', {
        packed: true,
        packed_at: '2026-12-30T09:00:00Z',
        packed_by: 'p2',
        pack_seq: 3,
      }),
    },
  };
}

const pack = (
  itemId: string,
  packed: boolean,
  seenPackSeq = 0,
  householdId = 'h1',
): Extract<OfflineQueueEntry, { kind: 'pack' }> => ({
  kind: 'pack',
  householdId,
  itemId,
  packed,
  seenPackSeq,
});

const packed = (tables: TableRows, id: string) => tables.packing_items?.[id]?.packed;

describe('enqueue and queueEffect: packing (ADR-0013)', () => {
  it('AC-021: packing and unpacking again before sending leaves nothing in the queue', () => {
    const tables = packingTables();
    let queue = enqueue([], pack('p1', true), tables.packing_items?.p1);
    expect(queue).toEqual([pack('p1', true)]);
    queue = enqueue(queue, pack('p1', false), tables.packing_items?.p1);
    expect(queue).toEqual([]);
  });

  it('AC-022: five Packstücke packed offline are five entries, visible and kept over a reload', () => {
    const tables = packingTables();
    let queue: OfflineQueueEntry[] = [];
    const ids = ['p1', 'p2', 'p3', 'p4', 'p5'];
    for (const id of ids) queue = enqueue(queue, pack(id, true), tables.packing_items?.[id]);
    expect(queue).toHaveLength(5);

    const reloaded = parseStoredQueue(JSON.parse(JSON.stringify(queue)));
    expect(reloaded).toEqual({ entries: queue, dropped: 0 });
    const visible = applyQueue(tables, reloaded.entries, 'h1');
    expect(ids.map((id) => packed(visible, id))).toEqual([true, true, true, true, true]);
  });

  it('AC-023: unpacking queues the pack_seq that was seen and clears who and when', () => {
    const tables = packingTables();
    const queue = enqueue([], pack('ladekabel', false, 3), tables.packing_items?.ladekabel);
    expect(queue).toEqual([pack('ladekabel', false, 3)]);
    expect(applyQueue(tables, queue, 'h1').packing_items?.ladekabel).toMatchObject({
      packed: false,
      packed_at: null,
      packed_by: null,
      pack_seq: 3,
    });
  });

  it('a pack that does not change the base state is not queued', () => {
    const tables = packingTables();
    expect(enqueue([], pack('ladekabel', true, 3), tables.packing_items?.ladekabel)).toEqual([]);
  });

  it('packing and checking the same id are separate actions', () => {
    const queue = enqueue([check('p1', true)], pack('p1', true), packingTables().packing_items?.p1);
    expect(queue).toEqual([check('p1', true), pack('p1', true)]);
  });

  it('AC-024, AC-040: packing a Packstück that is gone meanwhile changes nothing', () => {
    const tables = packingTables();
    expect(queueEffect(pack('gone', true), tables, 'h1')).toBe(tables);
  });

  it('ADR-0012: a pack entry of another household changes nothing in this household', () => {
    const tables = packingTables();
    expect(queueEffect(pack('p1', true, 0, 'h2'), tables, 'h1')).toBe(tables);
  });

  it('pack entries keep their ids when temporary ids are remapped', () => {
    const entry = pack('p1', true);
    expect(remapQueue([entry], { p1: 'other' })).toEqual([entry]);
  });
});

describe('packBatch (ADR-0013)', () => {
  it('AC-026: a contiguous run of pack entries at the front goes as one call', () => {
    const run = [pack('p1', true), pack('p2', true), pack('p3', true)];
    expect(packBatch([...run, check('i1', true), pack('p4', true)])).toEqual(run);
  });

  it('stops at a check, an add and an entry of another household', () => {
    const add = addEntry('t1', [contribution('k1', 'Milch')]);
    expect(packBatch([pack('p1', true), add, pack('p2', true)])).toEqual([pack('p1', true)]);
    expect(packBatch([pack('p1', true), pack('p2', true, 0, 'h2')])).toEqual([pack('p1', true)]);
    expect(packBatch([check('i1', true), pack('p1', true)])).toEqual([]);
    expect(packBatch([])).toEqual([]);
  });

  it('cuts a run after 200 entries', () => {
    const queue = Array.from({ length: 230 }, (_, index) => pack(`p${index}`, true));
    expect(PACK_BATCH_LIMIT).toBe(200);
    expect(packBatch(queue)).toEqual(queue.slice(0, 200));
  });

  it('security check 0012: stops before a second entry for the same Packstück', () => {
    const queue = [pack('p1', true), pack('p2', true), pack('p1', false, 1), pack('p3', true)];
    expect(packBatch(queue)).toEqual([pack('p1', true), pack('p2', true)]);
  });
});

describe('requeue (security check 0012: transient failure while sending)', () => {
  it('AC-027: a counter entry queued during the failed run cancels its sent entry', () => {
    const sent = [pack('p1', true), pack('p2', true), pack('p3', true)];
    const queued = [pack('p2', false), check('i1', true)];
    expect(requeue(sent, queued)).toEqual([pack('p1', true), pack('p3', true), check('i1', true)]);
    expect(packBatch(requeue(sent, queued))).toEqual([pack('p1', true), pack('p3', true)]);
  });

  it('a check counter entry cancels the sent check the same way', () => {
    expect(requeue([check('i1', true)], [check('i1', false), check('i2', true)])).toEqual([
      check('i2', true),
    ]);
  });

  it('keeps the sent entries in front and in order when nothing cancels', () => {
    const sent = [pack('p1', true), pack('p2', true)];
    const queued = [pack('p3', true), check('i1', true)];
    expect(requeue(sent, queued)).toEqual([...sent, ...queued]);
  });

  it('never merges across an add, so the order relative to it is kept', () => {
    const add = addEntry('t9', [contribution('c9', 'Salz')]);
    expect(requeue([check('i1', true)], [add, check('i1', false)])).toEqual([
      check('i1', true),
      add,
      check('i1', false),
    ]);
  });
});

describe('parseStoredQueue: packing', () => {
  it('a stored queue from before packing reads unchanged', () => {
    const old: OfflineQueueEntry[] = [
      check('i1', true, 2),
      { kind: 'notAvailable', itemId: 'i1', value: true },
    ];
    expect(parseStoredQueue(JSON.parse(JSON.stringify(old)))).toEqual({ entries: old, dropped: 0 });
  });

  it('broken pack entries are counted and dropped', () => {
    const valid = pack('p1', true, 2);
    const stored: unknown[] = [
      valid,
      { kind: 'pack', householdId: 'h1', itemId: 'p2', packed: 'yes', seenPackSeq: 0 },
      { kind: 'pack', householdId: 'h1', itemId: 'p3', packed: true, seenPackSeq: -1 },
      { kind: 'pack', householdId: 'h1', itemId: 'p4', packed: true, seenPackSeq: 1.5 },
      { kind: 'pack', householdId: '', itemId: 'p5', packed: true, seenPackSeq: 0 },
      { kind: 'pack', itemId: 'p6', packed: true, seenPackSeq: 0 },
      { kind: 'pack', householdId: 'h1', itemId: '', packed: false, seenPackSeq: 0 },
    ];
    expect(parseStoredQueue(stored)).toEqual({ entries: [valid], dropped: 6 });
  });
});

describe('unsentChangeCount and signOutWarning: sign-out with unsent changes (spec 0018, REQ-005)', () => {
  it('AC-013: counts every waiting entry of the offline queue, store actions and packing', () => {
    const queue: OfflineQueueEntry[] = [
      check('i1', true),
      { kind: 'notAvailable', itemId: 'i2', value: true },
      addEntry('t1', [contribution('c1', 'Salz')]),
      { kind: 'assignArea', articleId: 'milk', areaId: 'a1' },
      pack('p1', true),
      pack('p2', true),
    ];
    expect(unsentChangeCount(queue)).toBe(6);
  });

  it('AC-013: three checks offline are "3 Änderungen"', () => {
    const queue = [check('i1', true), check('i2', true), check('i3', true)];
    expect(signOutWarning(unsentChangeCount(queue))).toBe(
      '3 Änderungen sind noch nicht gesendet. Beim Abmelden gehen sie verloren.',
    );
  });

  it('AC-013: one waiting change is named in the singular', () => {
    expect(signOutWarning(unsentChangeCount([pack('p1', true)]))).toBe(
      '1 Änderung ist noch nicht gesendet. Beim Abmelden geht sie verloren.',
    );
  });

  it('AC-014: an empty queue needs no question', () => {
    expect(unsentChangeCount([])).toBe(0);
    expect(signOutWarning(0)).toBeUndefined();
  });
});

// Spec 0108: the Einkaufsgang of the household in the offline queue (ADR-0008, Nachtrag 2026-12-10):
// start it (client id, the server joins a running one), "ein andermal" and back, end it with
// "Fertig". All offline, all merged like the other store actions.
describe('Einkaufsgang in the offline queue (spec 0108)', () => {
  const startRun = (runId: string, householdId = 'h1'): OfflineQueueEntry => ({
    kind: 'startRun',
    householdId,
    runId,
    startedAt: '2026-12-10T09:00:00.000Z',
  });
  const endRun = (runId: string): OfflineQueueEntry => ({
    kind: 'endRun',
    householdId: 'h1',
    runId,
  });
  const later = (itemId: string, value: boolean, runId = 'run-a'): OfflineQueueEntry => ({
    kind: 'later',
    itemId,
    runId,
    later: value,
  });
  const running = (runId = 'run-a'): TableRows => ({
    ...base(),
    shopping_runs: {
      [runId]: { id: runId, household_id: 'h1', created_at: '2026-12-10T08:00:00.000Z' },
    },
  });
  const mark = (tables: TableRows, id: string) => item(tables, id)?.later_run_id ?? null;

  it('AC-001: starting shows the gang at once with the client id', () => {
    const after = queueEffect(startRun('run-a'), base(), 'h1');
    expect(after.shopping_runs?.['run-a']).toMatchObject({
      id: 'run-a',
      household_id: 'h1',
      created_at: '2026-12-10T09:00:00.000Z',
    });
  });

  it('AC-002: a gang that runs already is joined, not doubled; another household is untouched', () => {
    const tables = running('run-x');
    expect(queueEffect(startRun('run-a'), tables, 'h1')).toBe(tables);
    expect(queueEffect(startRun('run-a', 'h2'), base(), 'h1')).toEqual(base());
  });

  it('AC-011: "ein andermal" marks the item for this gang; back clears it', () => {
    const marked = queueEffect(later('i1', true), running(), 'h1');
    expect(mark(marked, 'i1')).toBe('run-a');
    expect(mark(queueEffect(later('i1', false), marked, 'h1'), 'i1')).toBeNull();
  });

  it('AC-017: without the gang or the item nothing changes; back for another gang keeps the mark', () => {
    expect(queueEffect(later('i1', true), base(), 'h1')).toEqual(base());
    expect(queueEffect(later('gone', true), running(), 'h1')).toEqual(running());
    const marked = queueEffect(later('i1', true), running(), 'h1');
    expect(mark(queueEffect(later('i1', false, 'run-old'), marked, 'h1'), 'i1')).toBe('run-a');
  });

  it('AC-009: "Fertig" ends the gang and its marks, not those of another gang', () => {
    let tables = queueEffect(later('i1', true), running(), 'h1');
    tables = {
      ...tables,
      shopping_items: {
        ...tables.shopping_items,
        i3: shoppingItem('i3', 'bread', { later_run_id: 'run-old' }),
      },
    };
    const after = queueEffect(endRun('run-a'), tables, 'h1');
    expect(after.shopping_runs?.['run-a']).toBeUndefined();
    expect(mark(after, 'i1')).toBeNull();
    expect(mark(after, 'i3')).toBe('run-old');
    expect(queueEffect(endRun('run-gone'), running(), 'h1')).toEqual(running());
  });

  it('AC-003: a gang started offline takes the marks queued behind it', () => {
    const queue = [startRun('run-a'), later('i1', true), check('i2', false, 3)];
    const after = applyQueue(base(), queue, 'h1');
    expect(after.shopping_runs?.['run-a']).toBeDefined();
    expect(mark(after, 'i1')).toBe('run-a');
  });

  it('AC-012: "ein andermal" and "Rückgängig" offline cancel out; nothing is sent', () => {
    const tables = running();
    const queued = enqueue([], later('i1', true), item(tables, 'i1'));
    expect(queued).toEqual([later('i1', true)]);
    expect(enqueue(queued, later('i1', false), item(tables, 'i1'))).toEqual([]);
    const marked = { ...shoppingItem('i1', 'milk'), later_run_id: 'run-a' };
    expect(enqueue([], later('i1', true), marked)).toEqual([]);
  });

  it('AC-013: "Milch" and "Butter" both wait; the same item for two gangs never merges', () => {
    const queue = [later('i1', true), later('i2', true)].reduce<OfflineQueueEntry[]>(
      (acc, entry) => enqueue(acc, entry, undefined),
      [],
    );
    expect(queue).toHaveLength(2);
    expect(enqueue([later('i1', true, 'run-a')], later('i1', false, 'run-b'), undefined)).toEqual([
      later('i1', true, 'run-a'),
      later('i1', false, 'run-b'),
    ]);
  });

  it('starting and ending are never merged away', () => {
    const queue = [startRun('run-a'), endRun('run-a')].reduce<OfflineQueueEntry[]>(
      (acc, entry) => enqueue(acc, entry, undefined),
      [],
    );
    expect(queue).toEqual([startRun('run-a'), endRun('run-a')]);
  });

  it('AC-004: two gangs started offline become one: the queued marks move to the running gang', () => {
    const queue = remapQueue([startRun('run-b'), later('i1', true, 'run-b'), endRun('run-b')], {
      'run-b': 'run-a',
    });
    expect(queue).toEqual([startRun('run-a'), later('i1', true, 'run-a'), endRun('run-a')]);
    expect(mark(applyQueue(running(), queue.slice(1, 2), 'h1'), 'i1')).toBe('run-a');
  });

  it('an item added offline and then postponed follows the server id', () => {
    expect(remapQueue([later('tmp', true)], { tmp: 'i9' })).toEqual([later('i9', true)]);
  });

  it('AC-012: "Rückgängig" while "ein andermal" is on its way cancels it on a retry', () => {
    expect(requeue([later('i1', true)], [later('i1', false)])).toEqual([]);
  });

  it('a stored queue with the new entries is read back; a broken one is dropped', () => {
    const stored = [startRun('run-a'), later('i1', true), endRun('run-a')];
    expect(parseStoredQueue(stored)).toEqual({ entries: stored, dropped: 0 });
    expect(
      parseStoredQueue([{ kind: 'later', itemId: 'i1', later: true }, { kind: 'endRun' }]),
    ).toEqual({ entries: [], dropped: 2 });
  });
});

// Spec 0111 (ADR-0024, 2 and 5): trainings in the offline queue, one document per entry.
describe('trainings in the offline queue (spec 0111)', () => {
  const H1 = '00000000-0000-4000-8000-000000000001';
  const H2 = '00000000-0000-4000-8000-000000000002';
  const W1 = '00000000-0000-4000-8000-000000000011';
  const W2 = '00000000-0000-4000-8000-000000000012';
  const W3 = '00000000-0000-4000-8000-000000000013';
  const ENRICO = '00000000-0000-4000-8000-000000000021';

  const doc = (id: string, change: Partial<Workout> = {}): Workout => ({
    id,
    householdId: H1,
    memberId: ENRICO,
    sportKey: 'strength',
    name: 'Oberkörper',
    date: '2026-12-09',
    status: 'done',
    durationS: 3480,
    note: null,
    capture: null,
    exercises: [],
    editedAt: '2026-12-09T18:30:00.000Z',
    planEntryId: null,
    seriesId: null,
    occurrenceDate: null,
    ...change,
  });
  const save = (id: string, change: Partial<Workout> = {}, restore?: boolean): WorkoutEntry => ({
    kind: 'saveWorkout',
    householdId: change.householdId ?? H1,
    workout: doc(id, change),
    ...(restore === undefined ? {} : { restore }),
  });
  const remove = (id: string, editedAt = '2026-12-09T19:00:00.000Z'): WorkoutEntry => ({
    kind: 'deleteWorkout',
    householdId: H1,
    id,
    editedAt,
  });
  const rejected = (entry: WorkoutEntry): WorkoutEntry => ({ ...entry, rejected: true });
  const row = (id: string, change: Partial<Row> = {}): Row => ({
    id,
    household_id: H1,
    member_id: ENRICO,
    sport_key: 'strength',
    name: 'Oberkörper',
    date: '2026-12-09',
    status: 'done',
    duration_s: 3480,
    note: null,
    capture: null,
    exercises: [],
    edited_at: '2026-12-09T18:00:00.000Z',
    created_at: '2026-12-09T18:00:01.000Z',
    ...change,
  });
  const server = (): TableRows => ({ workouts: { [W1]: row(W1) } });
  const queueOf = (entries: OfflineQueueEntry[], baseRow?: Row) =>
    entries.reduce<OfflineQueueEntry[]>((acc, entry) => enqueue(acc, entry, baseRow), []);

  it('AC-025: both entry kinds are read back from the stored queue', () => {
    const W4 = '00000000-0000-4000-8000-000000000014';
    const stored = [save(W1), save(W2, {}, true), remove(W4), rejected(save(W3))];
    expect(parseStoredQueue(stored)).toEqual({ entries: stored, dropped: 0 });
  });

  it('spec 0136, AC-002: a training saved at a Termin shows at once with its link', () => {
    const at = save(W1, { seriesId: W3, occurrenceDate: '2026-12-08' });
    expect(queueEffect(at, server(), H1).workouts?.[W1]).toMatchObject({
      plan_entry_id: null,
      series_id: W3,
      occurrence_date: '2026-12-08',
    });
  });

  it('spec 0143, AC-002: a group shows at once; a state without one keeps the cached group', () => {
    const grouped = save(W1, { groupId: W2, copiedFromId: W3 });
    expect(queueEffect(grouped, server(), H1).workouts?.[W1]).toMatchObject({
      group_id: W2,
      copied_from_id: W3,
    });
    const cached: TableRows = { workouts: { [W1]: row(W1, { group_id: W2, copied_from_id: W3 }) } };
    expect(queueEffect(save(W1, { groupId: null }), cached, H1).workouts?.[W1]).toMatchObject({
      group_id: W2,
      copied_from_id: W3,
    });
  });

  it('AC-034: a stored entry with an invalid document or a mismatched household is dropped', () => {
    expect(
      parseStoredQueue([
        { ...save(W1), workout: { ...doc(W1), durationS: 0 } },
        { ...save(W1), householdId: H2 },
        { kind: 'deleteWorkout', householdId: H1, id: W1 },
        { ...remove(W1), rejected: false },
      ]),
    ).toEqual({ entries: [], dropped: 4 });
  });

  it('saving after saving the same training keeps only the newest state, in place', () => {
    const newer = save(W1, { durationS: 3720, editedAt: '2026-12-09T18:40:00.000Z' });
    expect(queueOf([save(W1), check('i1', true), newer])).toEqual([newer, check('i1', true)]);
    expect(queueOf([save(W1), save(W2)])).toEqual([save(W1), save(W2)]);
  });

  it('AC-023: deleting a training saved offline and never sent removes both entries', () => {
    expect(queueOf([save(W1), remove(W1)])).toEqual([]);
    // Also when the save was refused: it never reached the server.
    expect(enqueue([rejected(save(W1))], remove(W1), undefined)).toEqual([]);
  });

  it('spec 0139, AC-021: a saved Strecke shows at once; without the key the cached one stays', () => {
    const cached: TableRows = { workouts: { [W1]: row(W1, { track: { distanceM: 8200 } }) } };
    const withTrack = applyQueue(cached, [save(W1, { track: { distanceM: 5200 } })], H1);
    expect(withTrack.workouts?.[W1]?.track).toEqual({ distanceM: 5200 });
    const cleared = applyQueue(cached, [save(W1, { track: null })], H1);
    expect(cleared.workouts?.[W1]?.track).toBeNull();
    const older = applyQueue(cached, [save(W1, { note: 'ältere App' })], H1);
    expect(older.workouts?.[W1]?.track).toEqual({ distanceM: 8200 });
  });

  it('spec 0144, AC-024: saved Routen show at once; without the key the cached ones stay', () => {
    const stored = [{ id: W2, grade: '6A', attempts: 1, result: 'flash' }];
    const cached: TableRows = { workouts: { [W1]: row(W1, { routes: stored }) } };
    const added = [...stored, { id: W3, grade: '6B', attempts: 2, result: 'top' }];
    const withRoutes = applyQueue(cached, [save(W1, { routes: added })], H1);
    expect(withRoutes.workouts?.[W1]?.routes).toEqual(added);
    const older = applyQueue(cached, [save(W1, { note: 'ältere App' })], H1);
    expect(older.workouts?.[W1]?.routes).toEqual(stored);
  });

  it('AC-020: deleting a training the server knows leaves only the deletion', () => {
    expect(queueOf([save(W1), remove(W1)], row(W1))).toEqual([remove(W1)]);
    expect(enqueue([], remove(W1), row(W1))).toEqual([remove(W1)]);
    expect(enqueue([rejected(save(W1))], remove(W1), row(W1))).toEqual([remove(W1)]);
  });

  it('AC-021: "Rückgängig" after an unsent deletion leaves only the state before, as a plain save', () => {
    // Security check 0111: this device deleted nothing on the server, so a tombstone there is
    // another member's deletion, and "delete wins" against it (ADR-0024, 3).
    const restored = save(W1, { editedAt: '2026-12-09T19:01:00.000Z' }, true);
    const plain = save(W1, { editedAt: '2026-12-09T19:01:00.000Z' });
    expect(queueOf([remove(W1), restored], row(W1))).toEqual([plain]);
    expect(queueOf([remove(W1), restored], row(W1))[0]).not.toHaveProperty('restore', true);
  });

  it('AC-021: a change after an unsent "Rückgängig" still restores (the tombstone may exist)', () => {
    const restored = save(W1, {}, true);
    const changed = save(W1, { durationS: 3720 });
    expect(enqueue([restored], changed, undefined)).toEqual([{ ...changed, restore: true }]);
  });

  it('AC-026: a new change replaces a refused entry and is sent again (not marked refused)', () => {
    const changed = save(W1, { durationS: 3720 });
    expect(enqueue([check('i1', true), rejected(save(W1))], changed, row(W1))).toEqual([
      check('i1', true),
      changed,
    ]);
  });

  it('AC-026: a refused entry stays marked on the device and is never sent', () => {
    const queue = markRejected([check('i1', true)], save(W1));
    expect(queue).toEqual([check('i1', true), rejected(save(W1))]);
    expect(sendableEntries(queue)).toEqual([check('i1', true)]);
    // A newer change of the training was queued meanwhile: it is sent, the refused one is gone.
    const newer = save(W1, { durationS: 3720 });
    expect(markRejected([newer], save(W1))).toEqual([newer]);
  });

  it('AC-026: "Verwerfen" drops only the refused entry of that training', () => {
    const queue = [rejected(save(W1)), save(W2), check('i1', true)];
    expect(discardRejected(queue, W1)).toEqual([save(W2), check('i1', true)]);
    expect(discardRejected(queue, W2)).toEqual(queue);
  });

  it('refused entries of a household the user lost go with it; pending ones stay', () => {
    const foreign = rejected(save(W2, { householdId: H2 }));
    const pending = save(W3, { householdId: H2 });
    const queue = [rejected(save(W1)), foreign, pending];
    expect(dropRejectedOutside(queue, [H1])).toEqual([rejected(save(W1)), pending]);
  });

  it('a retry after a lost answer keeps the deletion: the save may have arrived', () => {
    expect(requeue([save(W1)], [remove(W1)])).toEqual([remove(W1)]);
    const newer = save(W1, { durationS: 3720 });
    expect(requeue([save(W1)], [newer])).toEqual([newer]);
    expect(requeue([remove(W1)], [save(W1, {}, true)])).toEqual([save(W1, {}, true)]);
  });

  it('AC-002, AC-017: the overlay shows a saved training at once, in its row shape', () => {
    const changed = save(W1, { durationS: 3720, note: 'Schulter ok' });
    const tables = applyQueue(server(), [changed, save(W2)], H1);
    expect(tables.workouts?.[W1]).toEqual({
      ...row(W1),
      duration_s: 3720,
      note: 'Schulter ok',
      edited_at: '2026-12-09T18:30:00.000Z',
      plan_entry_id: null,
      series_id: null,
      occurrence_date: null,
    });
    expect(tables.workouts?.[W2]).toEqual({
      id: W2,
      household_id: H1,
      member_id: ENRICO,
      sport_key: 'strength',
      name: 'Oberkörper',
      date: '2026-12-09',
      duration_s: 3480,
      note: null,
      exercises: [],
      edited_at: '2026-12-09T18:30:00.000Z',
      status: 'done',
      capture: null,
      plan_entry_id: null,
      series_id: null,
      occurrence_date: null,
    });
    // AC-026: a refused save stays visible.
    expect(applyQueue({}, [rejected(save(W2))], H1).workouts?.[W2]).toBeDefined();
  });

  it('AC-020, AC-039: the overlay removes a deleted training; a refused deletion leaves it', () => {
    expect(applyQueue(server(), [remove(W1)], H1).workouts?.[W1]).toBeUndefined();
    expect(applyQueue(server(), [rejected(remove(W1))], H1).workouts?.[W1]).toEqual(row(W1));
    expect(applyQueue(server(), [remove(W2)], H1)).toEqual(server());
  });

  it('AC-030: entries of another household change nothing', () => {
    const foreign = save(W2, { householdId: H2 });
    expect(applyQueue(server(), [foreign, { ...remove(W1), householdId: H2 }], H1)).toEqual(
      server(),
    );
  });

  it('AC-002, AC-026: per training "Wird gesendet" or "Nicht gespeichert", per household', () => {
    const foreign = save(W3, { householdId: H2 });
    expect(
      workoutSyncMarks([save(W1), rejected(save(W2)), foreign, check('i1', true)], H1),
    ).toEqual({ [W1]: 'pending', [W2]: 'rejected' });
    expect(workoutSyncMarks([], H1)).toEqual({});
  });

  it('AC-027: pending and refused trainings count as unsent changes', () => {
    expect(unsentChangeCount([rejected(save(W1))])).toBe(1);
    expect(signOutWarning(unsentChangeCount([rejected(save(W1))]))).toBe(
      '1 Änderung ist noch nicht gesendet. Beim Abmelden geht sie verloren.',
    );
    expect(unsentChangeCount([save(W1), remove(W2), check('i1', true)])).toBe(3);
  });

  // ---------- spec 0223: what a waiting training was built on ----------

  const S1 = '00000000-0000-4000-8000-000000000031';
  const S2 = '00000000-0000-4000-8000-000000000032';
  const E1 = '00000000-0000-4000-8000-000000000041';
  const sets = (first: number, second: number) => [
    { id: E1, name: 'Bank', sets: [S1, S2].map((id, at) => ({ id, reps: at ? second : first })) },
  ];
  const minute = (at: number) => `2026-12-09T19:${String(at).padStart(2, '0')}:00.000Z`;
  const base = doc(W1, { exercises: sets(1, 1) });
  const based = (entry: WorkoutEntry, on: Workout | null = base): WorkoutEntry => ({
    ...entry,
    base: on,
  });

  it('spec 0223, AC-010: replacing keeps the oldest base and the time of each change', () => {
    const first = based(save(W1, { exercises: sets(5, 1), editedAt: minute(0) }));
    const shown = doc(W1, { exercises: sets(5, 1), editedAt: minute(0) });
    const second = based(save(W1, { exercises: sets(5, 6), editedAt: minute(10) }), shown);
    const [entry] = queueOf([first, second], row(W1));
    expect(entry).toMatchObject({ base, workout: { editedAt: minute(10) } });
    expect(entry).toMatchObject({
      times: { [`set:${E1}:${S1}`]: minute(0), [`set:${E1}:${S2}`]: minute(10) },
    });
  });

  it('spec 0223, AC-017: a stored entry without a base stays without one', () => {
    const [entry] = queueOf([save(W1), based(save(W1, { note: 'neu' }))], row(W1));
    expect(entry).toEqual(save(W1, { note: 'neu' }));
    expect(entry).not.toHaveProperty('base');
  });

  it('spec 0223, AC-012: changed, deleted and taken back unsent: the first base is kept', () => {
    const changed = based(save(W1, { exercises: sets(5, 1), editedAt: minute(0) }));
    const removed = based(remove(W1, minute(1)), null);
    const restored = based(save(W1, { exercises: sets(5, 1), editedAt: minute(2) }, true), null);
    const [entry] = queueOf([changed, removed, restored], row(W1));
    expect(entry).toMatchObject({ base, times: { [`set:${E1}:${S1}`]: minute(0) } });
    expect(entry).not.toHaveProperty('restore');
  });

  it('spec 0223, AC-013: a state being sent is remembered as perhaps arrived, at most ten', () => {
    const entry = based(save(W1, { editedAt: minute(0) }));
    const sent = dispatched(entry);
    expect(sent).toMatchObject({ maybeSent: [{ editedAt: minute(0) }] });
    expect(dispatched(sent)).toEqual(sent);
    const next = based(save(W1, { editedAt: minute(1) }), doc(W1, { editedAt: minute(0) }));
    const [again] = requeue([sent], [next]);
    expect(again).toMatchObject({
      base,
      maybeSent: [{ editedAt: minute(0) }],
      workout: { editedAt: minute(1) },
    });
    let many: OfflineQueueEntry = entry;
    for (let at = 1; at <= 15; at += 1) {
      many = requeue([dispatched(many)], [based(save(W1, { editedAt: minute(at) }))])[0]!;
    }
    expect(many).toMatchObject({ base });
    expect((many as { maybeSent?: unknown[] }).maybeSent).toHaveLength(10);
    // Without a base (an older entry) and for a deletion there is no state to remember.
    expect(dispatched(save(W1))).toEqual(save(W1));
    expect(dispatched(remove(W1))).not.toHaveProperty('maybeSent');
  });

  it('spec 0223: a change on top of a refused one keeps what the refused one was built on', () => {
    const refused = based(save(W1, { exercises: sets(5, 1), editedAt: minute(0) }));
    const newer = based(
      save(W1, { exercises: sets(5, 6), editedAt: minute(3) }),
      refused.kind === 'saveWorkout' ? refused.workout : null,
    );
    expect(markRejected([newer], refused)).toEqual([
      expect.objectContaining({ base, workout: expect.objectContaining({ editedAt: minute(3) }) }),
    ]);
  });

  it('spec 0223, AC-021: a base the server never confirmed stays marked until the entry before it did', () => {
    const first = based(save(W1, { exercises: sets(5, 1), editedAt: minute(0) }));
    const next: WorkoutEntry = {
      ...based(save(W1, { exercises: sets(5, 6), editedAt: minute(1) })),
      baseUnconfirmed: true,
    };
    // In the place of the first one: built on what that was built on, which is confirmed.
    expect(requeue([first], [next])[0]).not.toHaveProperty('baseUnconfirmed');
    expect(confirmBase([next], W1)[0]).not.toHaveProperty('baseUnconfirmed');
    expect(confirmBase([next], W2)).toEqual([next]);
    expect(parseStoredQueue([next])).toEqual({ entries: [next], dropped: 0 });
    // Read back after a reload, the one under way and the one waiting are one entry again.
    const { entries, dropped } = parseStoredQueue([dispatched(first), next, check('i1', true)]);
    expect(dropped).toBe(0);
    expect(entries).toHaveLength(2);
    expect(entries[0]).toMatchObject({ base, workout: { editedAt: minute(1) } });
    expect(entries[0]).toMatchObject({ maybeSent: [{ editedAt: minute(0) }] });
    expect(entries[0]).not.toHaveProperty('baseUnconfirmed');
    // It may have arrived before the reload, so the deletion is sent although no row is known.
    const under = dispatched(based(save(W1, { editedAt: minute(0) }), null));
    expect(enqueue([under], remove(W1), undefined)).toMatchObject([{ kind: 'deleteWorkout' }]);
  });

  it('spec 0223: a base the device cannot read is no lost change; the entry goes the old way', () => {
    const stored = { ...save(W1), base: { broken: true }, maybeSent: 3, times: { a: 'gestern' } };
    expect(parseStoredQueue([stored])).toEqual({ entries: [save(W1)], dropped: 0 });
    const good = dispatched(based(save(W1)));
    expect(parseStoredQueue([good, based(remove(W2), null)])).toEqual({
      entries: [good, based(remove(W2), null)],
      dropped: 0,
    });
  });

  // ---------- spec 0228: deletions perhaps on the server, trainings set aside ----------

  it('spec 0228, AC-001: „Rückgängig“ of a deletion that was sent without an answer restores', () => {
    const again = requeue([dispatched(remove(W1))], []);
    const [entry] = enqueue(again, based(save(W1, {}, true), null), undefined);
    expect(entry).toMatchObject({ kind: 'saveWorkout', restore: true });
    // Never sent: the deletion on the server, if any, is someone else's (security check 0111).
    const [plain] = enqueue([remove(W1)], save(W1, {}, true), undefined);
    expect(plain).not.toHaveProperty('restore');
  });

  it('spec 0228, AC-002: read back from the device, a deletion under way is still perhaps there', () => {
    const stored = [dispatched(based(remove(W1))), based(save(W1, {}, true), null)];
    const { entries, dropped } = parseStoredQueue(JSON.parse(JSON.stringify(stored)));
    expect(dropped).toBe(0);
    expect(entries).toMatchObject([{ kind: 'saveWorkout', restore: true, base }]);
    // An unreadable mark is no lost deletion.
    expect(parseStoredQueue([{ ...remove(W1), maybeArrived: 'ja' }])).toEqual({
      entries: [remove(W1)],
      dropped: 0,
    });
  });

  it('spec 0228, AC-004: deleting again after the unsent „Rückgängig“ does not forget it', () => {
    const queue = [remove(W1), save(W1, {}, true)].reduce<OfflineQueueEntry[]>(
      (merged, entry) => enqueue(merged, entry, row(W1)),
      [dispatched(remove(W1))],
    );
    expect(enqueue(queue, save(W1, {}, true), row(W1))).toMatchObject([{ restore: true }]);
    const deletedAgain = enqueue(queue, remove(W1), row(W1));
    expect(enqueue(deletedAgain, save(W1, {}, true), row(W1))).toMatchObject([{ restore: true }]);
  });

  it('spec 0228, AC-004: deleting while the „Rückgängig“ waits is sent, also without a known row', () => {
    // The server had it once; a row the device lost (reloaded before the pull) proves nothing.
    expect(enqueue([save(W1, {}, true)], remove(W1), undefined)).toMatchObject([
      { kind: 'deleteWorkout', id: W1, maybeArrived: true },
    ]);
  });

  it('spec 0228, AC-006: a training set aside waits, its deletion and everything else go', () => {
    const queue = [save(W1), check('i1', true), save(W2), rejected(save(W3))];
    expect(sendableEntries(queue, new Set([W1]))).toEqual([check('i1', true), save(W2)]);
    expect(sendableEntries([remove(W1)], new Set([W1]))).toEqual([remove(W1)]);
  });

  it('remapping store ids leaves training entries as they are', () => {
    expect(remapQueue([save(W1), remove(W2)], { [W1]: 'x', [W2]: 'y' })).toEqual([
      save(W1),
      remove(W2),
    ]);
  });
});
