// Spec 0171, REQ-001 (BL-02): "Du bist jetzt in …" only when the household really is the active
// one, also when a pull runs while switching; against the in-memory server.
import { describe, expect, it, vi } from 'vitest';

import { H, withBackend } from './backend-test-helpers';
import { syncNow } from './backend';
import {
  activeHousehold,
  createHousehold,
  enterHousehold,
  switchHousehold,
} from './commands-household';
import { TransportError } from './transport';
import { getState } from './store';

const fx = withBackend();

describe('Haushalt wechseln (spec 0171, REQ-001)', () => {
  it('AC-001: switching to a known household makes it active and says so', async () => {
    await fx.startEnrico();
    const wg = await createHousehold('WG Köln');
    switchHousehold(H);
    expect(switchHousehold(wg)).toBe(true);
    expect(getState().activeHouseholdId).toBe(wg);
    expect(activeHousehold()).toBe(wg);
  });

  it('AC-002: an unknown household changes nothing and says so', async () => {
    await fx.startEnrico();
    expect(switchHousehold('00000000-0000-4000-8000-000000000000')).toBe(false);
    expect(getState().activeHouseholdId).toBe(H);
  });

  it('AC-003: a pull that runs while switching keeps the new household', async () => {
    await fx.startEnrico();
    const wg = await createHousehold('WG Köln');
    switchHousehold(H);
    const pulling = syncNow();
    expect(switchHousehold(wg)).toBe(true);
    await pulling;
    await fx.settle();
    expect(getState().activeHouseholdId).toBe(wg);
    await syncNow();
    expect(getState().activeHouseholdId).toBe(wg);
  });
});

describe('Neuen Haushalt betreten (spec 0215, REQ-003, L14-02)', () => {
  it('AC-004: the pull after "Haushalt anlegen" fails; the next one brings it and it becomes active', async () => {
    await fx.startEnrico();
    fx.server.failNext('sync_pull', new TransportError('transient', 'timeout', 503));
    const wg = await createHousehold('F0215 WG');
    // The failed pull left it out: switching at once changed nothing (the false "du bist jetzt dort").
    expect(getState().households[wg]).toBeUndefined();
    const entering = enterHousehold(wg);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(await entering).toBe(true);
    expect(getState().activeHouseholdId).toBe(wg);
  });

  it('AC-004: a household that does not come within the tries changes nothing and says so', async () => {
    await fx.startEnrico();
    const entering = enterHousehold('00000000-0000-4000-8000-000000000000');
    await vi.advanceTimersByTimeAsync(30_000);
    expect(await entering).toBe(false);
    expect(getState().activeHouseholdId).toBe(H);
  });
});

describe('Gewählter Haushalt bei mehreren Tabs (spec 0215, REQ-012, L14-17)', () => {
  it('AC-014: a tab coming to the front stores its household again, which another tab had overwritten', async () => {
    await fx.startEnrico();
    const wg = await createHousehold('F0215 WG');
    expect(switchHousehold(wg)).toBe(true);
    await vi.advanceTimersByTimeAsync(0);
    expect(await fx.storage.get('active')).toBe(wg);
    // Another tab of the same browser, still in the old household, wrote its choice meanwhile.
    await fx.storage.setMany([['active', H]]);
    fx.environment.foreground();
    await vi.advanceTimersByTimeAsync(0);
    expect(await fx.storage.get('active')).toBe(wg);
  });
});
