// Spec 0171, REQ-001 (BL-02): "Du bist jetzt in …" only when the household really is the active
// one, also when a pull runs while switching; against the in-memory server.
import { describe, expect, it } from 'vitest';

import { H, withBackend } from './backend-test-helpers';
import { syncNow } from './backend';
import { activeHousehold, createHousehold, switchHousehold } from './commands-household';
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
