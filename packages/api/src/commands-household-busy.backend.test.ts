// Spec 0219, REQ-001 (L15-04, L15-06): creating or deleting a household waits for one pull that
// started after the call, not for the end of a pull loop that other members' signals keep going.
import { describe, expect, it, vi } from 'vitest';

import { H, withBackend } from './backend-test-helpers';
import { startBackend } from './backend';
import { createHousehold, deleteHousehold, enterHousehold } from './commands-household';
import { ENRICO } from './seed/demo';
import { getState } from './store';
import { TransportError, type Transport } from './transport';

const fx = withBackend();

/**
 * Enrico's device on a busy server: while `storm.on`, every pull answers after 500 ms and the
 * shared household signals a change meanwhile, as nine testers at once did.
 */
async function startBusy(): Promise<{ on: boolean }> {
  const storm = { on: false };
  const inner = fx.server.transport(ENRICO);
  const signals: (() => void)[] = [];
  const transport: Transport = {
    ...inner,
    subscribe: (householdId, onSignal) => {
      if (householdId === H) signals.push(onSignal);
      return inner.subscribe(householdId, onSignal);
    },
    syncPull: async (request) => {
      const result = await inner.syncPull(request);
      if (storm.on) {
        for (const signal of signals) signal();
        await new Promise((resolve) => setTimeout(resolve, 500));
      }
      return result;
    },
  };
  await startBackend({
    transport,
    storage: fx.storage,
    userId: ENRICO,
    environment: fx.environment,
  });
  await fx.settle();
  return storm;
}

/** Advances the clock until `work` settled, at most `limitMs`; the time it took, or undefined. */
async function timeOf(work: Promise<unknown>, limitMs: number): Promise<number | undefined> {
  let done = false;
  void work.then(
    () => (done = true),
    () => (done = true),
  );
  for (let elapsed = 0; elapsed <= limitMs; elapsed += 100) {
    if (done) return elapsed;
    await vi.advanceTimersByTimeAsync(100);
  }
  return undefined;
}

describe('Haushalt anlegen und löschen bei viel Betrieb (spec 0219, REQ-001)', () => {
  it('AC-001: "Haushalt anlegen" ends within seconds while the shared household keeps signalling', async () => {
    const storm = await startBusy();
    storm.on = true;
    let wg: string | undefined;
    const entering = createHousehold('F0219 WG').then(async (id) => {
      wg = id;
      return enterHousehold(id);
    });
    const took = await timeOf(entering, 20_000);
    storm.on = false;
    expect(took).toBeDefined();
    expect(took).toBeLessThan(5_000);
    expect(await entering).toBe(true);
    expect(getState().activeHouseholdId).toBe(wg);
  });

  it('AC-002: "Endgültig löschen" ends within seconds and the household is gone from the device', async () => {
    const storm = await startBusy();
    const wg = await createHousehold('F0219 WG');
    await enterHousehold(wg);
    storm.on = true;
    const deleting = deleteHousehold(wg);
    const took = await timeOf(deleting, 20_000);
    storm.on = false;
    expect(took).toBeDefined();
    expect(took).toBeLessThan(5_000);
    expect(await deleting).toBe('Enrico & Nadja');
    expect(getState().households[wg]).toBeUndefined();
    expect(getState().activeHouseholdId).toBe(H);
  });

  it('AC-003: the pull after "Endgültig löschen" fails; the next one drops it and the app names where it is now', async () => {
    await fx.startEnrico();
    const wg = await createHousehold('F0219 WG');
    await enterHousehold(wg);
    fx.server.failNext('sync_pull', new TransportError('transient', 'timeout', 503));
    const deleting = deleteHousehold(wg);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(await deleting).toBe('Enrico & Nadja');
    expect(getState().households[wg]).toBeUndefined();
    expect(getState().activeHouseholdId).toBe(H);
  });

  it('AC-003: no pull gets through; the deleted household is not the one shown any more', async () => {
    await fx.startEnrico();
    const wg = await createHousehold('F0219 WG');
    await enterHousehold(wg);
    for (let fail = 0; fail < 6; fail += 1) {
      fx.server.failNext('sync_pull', new TransportError('transient', 'timeout', 503));
    }
    const deleting = deleteHousehold(wg);
    await vi.advanceTimersByTimeAsync(30_000);
    expect(await deleting).toBe('Enrico & Nadja');
    expect(getState().activeHouseholdId).toBe(H);
  });
});
