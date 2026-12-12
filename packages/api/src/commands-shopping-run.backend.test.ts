// Spec 0108 "Einkaufsgang gemeinsam und gespeichert": the Einkaufsgang of the household through
// the offline queue (start with a client id, "ein andermal" and back, "Fertig"), offline and online,
// two devices, the fake server's rules and its failures.
import { currentShoppingRun, type ShoppingItem } from '@housekeeping/core';
import { describe, expect, it } from 'vitest';

import { H, withBackend } from './backend-test-helpers';
import { setItemChecked } from './commands-shopping';
import {
  bringBackItem,
  endRunQuestion,
  endShoppingRun,
  endShoppingRunAsAsked,
  joinShoppingRun,
  postponeItem,
} from './commands-shopping-run';
import { NADJA } from './seed/demo';
import { getData } from './store';
import { TransportError } from './transport';

const fx = withBackend();

const run = () => currentShoppingRun(getData().shoppingRuns);
const open = (): ShoppingItem[] => getData().items.filter((item) => !item.checked);
const first = (): ShoppingItem => {
  const [item] = open();
  if (!item) throw new Error('fixture');
  return item;
};
const second = (): ShoppingItem => {
  const [, item] = open();
  if (!item) throw new Error('fixture');
  return item;
};
const serverRuns = () => fx.server.rows(H, 'shopping_runs');
const checkedCount = () => getData().items.filter((item) => item.checked).length;

describe('spec 0108 REQ-001: one Einkaufsgang for the household', () => {
  it('AC-001: opening "Einkaufen" starts the gang at once and at the server; Nadja has it too', async () => {
    await fx.startEnrico();
    const nadja = await fx.startNadja();
    expect(run()).toBeUndefined();
    const id = joinShoppingRun();
    expect(run()?.id).toBe(id);
    await fx.settle(nadja);
    expect(fx.calls.map((call) => call.fn)).toEqual(['startShoppingRun']);
    expect(serverRuns()).toMatchObject([{ id }]);
    expect(currentShoppingRun(fx.nadjaData(nadja).shoppingRuns)?.id).toBe(id);
  });

  it('AC-002: a running gang is joined without a call', async () => {
    await fx.server.transport(NADJA).startShoppingRun(H, 'run-nadja');
    await fx.startEnrico();
    expect(joinShoppingRun()).toBe('run-nadja');
    await fx.settle();
    expect(fx.calls).toEqual([]);
  });

  it('AC-003: offline the gang starts and "ein andermal" works; with network both arrive', async () => {
    const engine = await fx.startEnrico();
    engine.setSimulatedOffline(true);
    const id = joinShoppingRun();
    const milk = first();
    postponeItem(milk.id);
    expect(run()?.id).toBe(id);
    expect(getData().items.find((item) => item.id === milk.id)?.laterRunId).toBe(id);
    await fx.settle(engine);
    expect(fx.calls).toEqual([]);
    engine.setSimulatedOffline(false);
    await fx.settle(engine);
    expect(fx.calls.map((call) => call.fn)).toEqual(['startShoppingRun', 'setItemLater']);
    expect(fx.server.row(H, 'shopping_items', milk.id)?.later_run_id).toBe(id);
  });

  it('AC-004: two gangs started offline become one; my marks move into the running gang', async () => {
    const engine = await fx.startEnrico();
    engine.setSimulatedOffline(true);
    const mine = joinShoppingRun();
    const milk = first();
    postponeItem(milk.id);
    // Meanwhile Nadja started hers and put another item "ein andermal".
    const nadja = fx.server.transport(NADJA);
    await nadja.startShoppingRun(H, 'run-nadja');
    await nadja.setItemLater(second().id, 'run-nadja', true);
    engine.setSimulatedOffline(false);
    await fx.settle(engine);
    expect(serverRuns()).toMatchObject([{ id: 'run-nadja' }]);
    expect(mine).not.toBe('run-nadja');
    expect(fx.server.row(H, 'shopping_items', milk.id)?.later_run_id).toBe('run-nadja');
    expect(fx.server.row(H, 'shopping_items', second().id)?.later_run_id).toBe('run-nadja');
    expect(run()?.id).toBe('run-nadja');
    expect(getData().items.filter((item) => item.laterRunId === 'run-nadja')).toHaveLength(2);
  });
});

describe('spec 0108 REQ-003: "ein andermal" for everyone', () => {
  it('AC-011: Nadja sees "Milch" ein andermal', async () => {
    await fx.startEnrico();
    const nadja = await fx.startNadja();
    const id = joinShoppingRun();
    const milk = first();
    postponeItem(milk.id);
    await fx.settle(nadja);
    expect(fx.nadjaData(nadja).items.find((item) => item.id === milk.id)?.laterRunId).toBe(id);
    bringBackItem(milk.id);
    await fx.settle(nadja);
    expect(fx.nadjaData(nadja).items.find((item) => item.id === milk.id)?.laterRunId).toBe(
      undefined,
    );
  });

  it('AC-012: offline "ein andermal" and "Rückgängig" cancel out; nothing is sent', async () => {
    const engine = await fx.startEnrico();
    joinShoppingRun();
    await fx.settle(engine);
    fx.clearCalls();
    engine.setSimulatedOffline(true);
    postponeItem(first().id);
    bringBackItem(first().id);
    engine.setSimulatedOffline(false);
    await fx.settle(engine);
    expect(fx.calls).toEqual([]);
  });

  it('AC-017: without a running gang "ein andermal" does nothing', async () => {
    await fx.startEnrico();
    postponeItem(first().id);
    await fx.settle();
    expect(fx.calls).toEqual([]);
    expect(open().some((item) => item.laterRunId !== undefined)).toBe(false);
  });
});

describe('spec 0108 REQ-002: it ends only with "Fertig"', () => {
  it('AC-008: "Fertig" ends the gang and its marks everywhere; the next opening starts a new one', async () => {
    await fx.startEnrico();
    const nadja = await fx.startNadja();
    const id = joinShoppingRun();
    const milk = first();
    postponeItem(milk.id);
    await fx.settle(nadja);
    endShoppingRun();
    expect(run()).toBeUndefined();
    expect(getData().items.find((item) => item.id === milk.id)?.laterRunId).toBeUndefined();
    await fx.settle(nadja);
    expect(serverRuns()).toEqual([]);
    expect(fx.nadjaData(nadja).shoppingRuns).toEqual([]);
    expect(fx.nadjaData(nadja).items.find((item) => item.id === milk.id)?.laterRunId).toBe(
      undefined,
    );
    expect(joinShoppingRun()).not.toBe(id);
  });

  it('AC-009: offline "Fertig" ends it here at once and at the server with network', async () => {
    const engine = await fx.startEnrico();
    joinShoppingRun();
    await fx.settle(engine);
    engine.setSimulatedOffline(true);
    endShoppingRun();
    expect(run()).toBeUndefined();
    engine.setSimulatedOffline(false);
    await fx.settle(engine);
    expect(serverRuns()).toEqual([]);
  });

  it('AC-010: ended by Nadja, it ends here with the next pull', async () => {
    const engine = await fx.startEnrico();
    const id = joinShoppingRun();
    await fx.settle(engine);
    await fx.server.transport(NADJA).endShoppingRun(H, id);
    await fx.settle(engine);
    expect(run()).toBeUndefined();
  });

  it('"Fertig" without a gang does nothing', async () => {
    await fx.startEnrico();
    endShoppingRun();
    await fx.settle();
    expect(fx.calls).toEqual([]);
  });
});

// Spec 0119, REQ-001: "Einkauf beenden" clears exactly what its question named.
describe('spec 0119 REQ-001: "Einkauf beenden" as asked', () => {
  it('AC-002: the question still holds → the gang ends and the checked items go', async () => {
    const engine = await fx.startEnrico();
    joinShoppingRun();
    setItemChecked(first().id, true);
    await fx.settle(engine);
    const asked = endRunQuestion();
    expect(asked.message).toMatch(/^Von der Liste gehen: 1 gekauft/);
    expect(endShoppingRunAsAsked(asked.message)).toBeUndefined();
    await fx.settle(engine);
    expect(serverRuns()).toEqual([]);
    expect(checkedCount()).toBe(0);
  });

  it('Risiken: checked meanwhile → nothing happens and the new question comes back', async () => {
    const engine = await fx.startEnrico();
    joinShoppingRun();
    setItemChecked(first().id, true);
    await fx.settle(engine);
    const asked = endRunQuestion();
    // Nadja checks another item while the question is open.
    setItemChecked(second().id, true);
    const checked = checkedCount();
    const again = endShoppingRunAsAsked(asked.message);
    expect(again?.message).toMatch(/^Von der Liste gehen: 2 gekauft/);
    await fx.settle(engine);
    expect(serverRuns()).toHaveLength(1);
    expect(checkedCount()).toBe(checked);
  });

  it('AC-005: offline meanwhile → nothing is cleared, the offline question comes back', async () => {
    const engine = await fx.startEnrico();
    joinShoppingRun();
    setItemChecked(first().id, true);
    await fx.settle(engine);
    const asked = endRunQuestion();
    engine.setSimulatedOffline(true);
    expect(endShoppingRunAsAsked(asked.message)?.message).toMatch(/^Ohne Netz/);
    expect(run()).toBeDefined();
    const offline = endRunQuestion();
    const checked = checkedCount();
    expect(endShoppingRunAsAsked(offline.message)).toBeUndefined();
    expect(run()).toBeUndefined();
    expect(checkedCount()).toBe(checked);
  });
});

describe('spec 0108: failures never block the queue', () => {
  it('a transient failure of the start is retried', async () => {
    const engine = await fx.startEnrico();
    fx.server.failNext('start_shopping_run', new TransportError('transient', 'timeout'));
    const id = joinShoppingRun();
    await fx.settle(engine);
    await fx.settle(engine);
    expect(serverRuns()).toMatchObject([{ id }]);
  });

  it('a refused start is dropped and the gang disappears again; nothing blocks', async () => {
    const engine = await fx.startEnrico();
    fx.server.failNext('start_shopping_run', new TransportError('permanent', 'run_id_taken'));
    joinShoppingRun();
    await fx.settle(engine);
    expect(serverRuns()).toEqual([]);
    expect(run()).toBeUndefined();
  });
});
