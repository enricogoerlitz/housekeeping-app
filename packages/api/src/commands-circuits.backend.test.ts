// Spec 0234 „Zirkel überall“: the Timer-Vorlagen of the household on the diff path, online only; the one
// takeover from a device without doubles and without losing one that did not arrive. And goals of one
// Sportart and „Strecke in Zeit“ on their way to the server.
import type { CircuitConfig, TimerTemplate } from '@housekeeping/core';
import { describe, expect, it } from 'vitest';

import { H, withBackend } from './backend-test-helpers';
import {
  changeCircuitTemplate,
  createCircuitTemplate,
  deleteCircuitTemplate,
  takeOverCircuits,
} from './commands-circuits';
import { createSportGoal, updateSportGoal } from './commands-goals';
import { ENRICO, NADJA } from './seed/demo';
import { getData, OfflineError } from './store';
import { TransportError } from './transport';

const fx = withBackend();
const config = (patch: Partial<CircuitConfig> = {}): CircuitConfig => ({
  rounds: 3,
  stations: 6,
  workS: 45,
  restS: 15,
  roundRestS: 60,
  countdownS: 10,
  stationNames: ['Plank'],
  ...patch,
});
const device = (id: string, name: string, patch: Partial<CircuitConfig> = {}): TimerTemplate => ({
  id,
  name,
  config: config(patch),
  usedAt: 1000,
});
const names = () => getData().circuitTemplates.map((template) => template.name);
const serverNames = () => fx.server.rows(H, 'circuit_templates').map((row) => row.name);

describe('templates of the household (REQ-004)', () => {
  it('AC-013: saved on one device, on every other', async () => {
    await fx.startEnrico();
    const nadja = await fx.startNadja();
    const id = createCircuitTemplate('Bauch', config());
    expect(names()).toEqual(['Bauch']);
    await fx.settle(nadja);
    expect(fx.server.rows(H, 'circuit_templates')).toMatchObject([
      { id, name: 'Bauch', rounds: 3, work_s: 45, station_names: ['Plank'], created_by: ENRICO },
    ]);
    expect(fx.nadjaData(nadja).circuitTemplates).toEqual([
      { id, name: 'Bauch', config: config(), createdBy: ENRICO },
    ]);
  });

  it('AC-015: changing keeps name and creator; „Rückgängig“ brings the old settings back', async () => {
    await fx.startEnrico();
    const id = createCircuitTemplate('Bauch', config());
    await fx.settle();
    const undo = changeCircuitTemplate(id, config({ rounds: 5 }));
    await fx.settle();
    expect(fx.server.row(H, 'circuit_templates', id)).toMatchObject({ name: 'Bauch', rounds: 5 });
    undo();
    await fx.settle();
    expect(fx.server.row(H, 'circuit_templates', id)).toMatchObject({ rounds: 3 });
  });

  it('AC-016: deleting takes it from everyone; „Rückgängig“ brings it back', async () => {
    await fx.startEnrico();
    const nadja = await fx.startNadja();
    const id = createCircuitTemplate('Bauch', config());
    await fx.settle(nadja);
    const undo = deleteCircuitTemplate(id);
    await fx.settle(nadja);
    expect(fx.nadjaData(nadja).circuitTemplates).toEqual([]);
    undo();
    await fx.settle(nadja);
    expect(fx.nadjaData(nadja).circuitTemplates).toMatchObject([{ id, name: 'Bauch' }]);
  });

  it('AC-017, AC-018: a name in use, a blank one and broken settings are refused before sending', async () => {
    await fx.startEnrico();
    createCircuitTemplate('Bauch', config());
    await fx.settle();
    fx.clearCalls();
    expect(() => createCircuitTemplate(' bauch ', config())).toThrow(
      'Eine Vorlage „bauch“ gibt es schon.',
    );
    expect(() => createCircuitTemplate('  ', config())).toThrow('Gib der Vorlage einen Namen');
    expect(() => createCircuitTemplate('Neu', config({ rounds: 0 }))).toThrow();
    await fx.settle();
    expect(fx.calls).toEqual([]);
  });

  it('AC-019: another household is refused by the server', async () => {
    await fx.startEnrico();
    await expect(
      fx.server.transport('00000000-0000-4000-8000-00000000dead').applyChanges(H, []),
    ).rejects.toBeInstanceOf(TransportError);
  });

  it('AC-013: offline they are read, nothing is written or queued', async () => {
    await fx.startEnrico();
    const id = createCircuitTemplate('Bauch', config());
    await fx.settle();
    fx.clearCalls();
    fx.environment.setOnline(false);
    expect(names()).toEqual(['Bauch']);
    expect(() => createCircuitTemplate('Neu', config())).toThrow(OfflineError);
    expect(() => changeCircuitTemplate(id, config({ rounds: 9 }))).toThrow(OfflineError);
    expect(() => deleteCircuitTemplate(id)).toThrow(OfflineError);
    fx.environment.setOnline(true);
    await fx.settle();
    expect(fx.calls).toEqual([]);
  });

  it('AC-020: when the creator leaves, the template stays without a person', async () => {
    const nadja = await fx.startAs(NADJA);
    createCircuitTemplate('Bauch', config());
    await fx.settle(nadja);
    await fx.server.transport(NADJA).removeMember(H, NADJA);
    expect(fx.server.rows(H, 'circuit_templates')).toMatchObject([
      { name: 'Bauch', created_by: null },
    ]);
  });
});

/** Runs the takeover until the fake devices are idle; the ids that arrived. */
async function takeOver(templates: TimerTemplate[]) {
  const arrived: string[] = [];
  const done = takeOverCircuits(templates, (id) => arrived.push(id));
  await fx.settle();
  return { complete: await done, arrived };
}

describe('the takeover from a device (REQ-005)', () => {
  it('AC-014: each one arrives once, a second try adds nothing', async () => {
    await fx.startEnrico();
    const templates = [device('a', 'Beine'), device('b', '', { rounds: 2 })];
    expect(await takeOver(templates)).toEqual({ complete: true, arrived: ['a', 'b'] });
    expect(serverNames()).toEqual(['Beine', '2 Runden · 6 × 45/15']);
    // The device did not get to drop them: they are known now.
    expect(await takeOver(templates)).toEqual({ complete: true, arrived: ['a', 'b'] });
    expect(serverNames()).toHaveLength(2);
  });

  it('AC-026: without network nothing is dropped and nothing is sent', async () => {
    await fx.startEnrico();
    fx.environment.setOnline(false);
    expect(await takeOver([device('a', 'Beine')])).toEqual({ complete: false, arrived: [] });
    fx.environment.setOnline(true);
    await fx.settle();
    expect(serverNames()).toEqual([]);
  });

  it('AC-017, AC-026: refused by the server (another device was first) it stays on the device; the rest arrives', async () => {
    await fx.startEnrico();
    // Arrived at the server after this device's last pull.
    fx.server.insertRows(H, {
      circuit_templates: [
        {
          id: '00000000-0000-4000-8000-0000000000c1',
          household_id: H,
          name: 'Beine',
          rounds: 1,
          stations: 1,
          work_s: 30,
          rest_s: 0,
          round_rest_s: 0,
          countdown_s: 0,
          station_names: [],
          created_by: NADJA,
        },
      ],
    });
    const first = await takeOver([device('a', 'Beine'), device('b', 'Rücken')]);
    expect(first).toEqual({ complete: false, arrived: ['b'] });
    // Next time the other „Beine“ is known, so both stay.
    expect(await takeOver([device('a', 'Beine')])).toEqual({ complete: true, arrived: ['a'] });
    expect(serverNames().sort()).toEqual(['Beine', 'Beine 2', 'Rücken']);
  });

  it('AC-017, AC-026: an answer lost on the way leaves no double', async () => {
    await fx.startEnrico();
    fx.server.failNext('apply_changes', new TransportError('transient', 'offline'), {
      afterApply: true,
    });
    await takeOver([device('a', 'Beine')]);
    await takeOver([device('a', 'Beine')]);
    expect(serverNames()).toEqual(['Beine']);
  });
});

describe('goals of one Sportart and over a distance (REQ-001, REQ-002)', () => {
  const week = {
    kind: 'amount' as const,
    shared: false,
    metric: 'km' as const,
    period: 'week' as const,
  };

  it('AC-001, AC-005: both reach the server and Nadja', async () => {
    await fx.startEnrico();
    const nadja = await fx.startNadja();
    createSportGoal({ ...week, target: 10, startsOn: '2026-11-16', sportKey: 'running' });
    createSportGoal({
      kind: 'distance',
      shared: false,
      sportKey: 'running',
      distanceM: 5000,
      target: 1500,
      startsOn: '2026-11-20',
      endsOn: '2099-03-31',
    });
    await fx.settle(nadja);
    expect(fx.server.rows(H, 'sport_goals')).toMatchObject([
      { kind: 'amount', sport_key: 'running', distance_m: null },
      { kind: 'distance', sport_key: 'running', distance_m: 5000, target: 1500, period: null },
    ]);
    expect(fx.nadjaData(nadja).sportGoals).toMatchObject([
      { kind: 'amount', sportKey: 'running' },
      { kind: 'distance', distanceM: 5000 },
    ]);
  });

  it('AC-001: back to every Sportart', async () => {
    await fx.startEnrico();
    const id = createSportGoal({
      ...week,
      target: 10,
      startsOn: '2026-11-16',
      sportKey: 'running',
    });
    await fx.settle();
    updateSportGoal(id, { ...week, target: 10, startsOn: '2026-11-16' });
    await fx.settle();
    expect(fx.server.row(H, 'sport_goals', id)).toMatchObject({ sport_key: null });
  });
});
