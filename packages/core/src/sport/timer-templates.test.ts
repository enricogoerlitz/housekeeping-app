import { describe, expect, it } from 'vitest';

import type { CircuitConfig } from './interval-timer';
import {
  formatTimerSeconds,
  parseTimerTemplates,
  rememberTemplate,
  removeTemplate,
  stepSeconds,
  templateSummary,
  TIMER_TEMPLATES_MAX,
  type TimerTemplate,
} from './timer-templates';

const config = (patch: Partial<CircuitConfig> = {}): CircuitConfig => ({
  rounds: 1,
  stations: 1,
  workS: 45,
  restS: 15,
  roundRestS: 0,
  countdownS: 10,
  stationNames: [],
  ...patch,
});

const names = (list: TimerTemplate[]) => list.map((template) => template.name);

describe('time steps (REQ-002)', () => {
  it('AC-006: work does not go below 5 s', () => {
    expect(stepSeconds(5, -1, 5, 3600)).toBe(5);
  });

  it('AC-007: 5 s steps below a minute, then 15 s', () => {
    expect(stepSeconds(55, 1, 5, 3600)).toBe(60);
    expect(stepSeconds(60, 1, 5, 3600)).toBe(75);
    expect(stepSeconds(75, -1, 5, 3600)).toBe(60);
    expect(stepSeconds(60, -1, 5, 3600)).toBe(55);
  });

  it('30 s steps above 5 minutes, capped at the maximum', () => {
    expect(stepSeconds(300, 1, 0, 3600)).toBe(330);
    expect(stepSeconds(330, -1, 0, 3600)).toBe(300);
    expect(stepSeconds(3590, 1, 0, 3600)).toBe(3600);
    expect(stepSeconds(5, -1, 0, 3600)).toBe(0);
  });

  it('seconds read as „45 s“ below a minute and as a clock above', () => {
    expect(formatTimerSeconds(0)).toBe('0 s');
    expect(formatTimerSeconds(45)).toBe('45 s');
    expect(formatTimerSeconds(60)).toBe('1:00');
    expect(formatTimerSeconds(75)).toBe('1:15');
  });
});

describe('templates (REQ-005)', () => {
  it('a device without a stored list starts with „Tabata“ and „Bauch“', () => {
    const list = parseTimerTemplates(undefined);
    expect(names(list)).toEqual(['Tabata', 'Bauch']);
    expect(templateSummary(list[0]!.config)).toBe('8 × 20/10');
    expect(templateSummary(list[1]!.config)).toBe('6 × 45/15');
  });

  it('an emptied list stays empty', () => {
    expect(parseTimerTemplates([])).toEqual([]);
  });

  it('AC-008: invalid stored entries are dropped', () => {
    const good = { id: 'a', name: 'Beine', config: config(), usedAt: 5 };
    const list = parseTimerTemplates([
      good,
      { ...good, id: 'b', config: config({ rounds: 0 }) },
      { ...good, id: 'c', config: config({ stationNames: ['x'.repeat(41)] }) },
      'kaputt',
    ]);
    expect(list.map((template) => template.id)).toEqual(['a']);
    expect(parseTimerTemplates('kaputt')).toEqual([]);
  });

  it('AC-016: the template started last comes first', () => {
    const start = parseTimerTemplates(undefined);
    const bauch = start.find((template) => template.name === 'Bauch')!;
    const list = rememberTemplate(start, { name: 'Bauch', config: bauch.config }, 100, 'new');
    expect(names(list)).toEqual(['Bauch', 'Tabata']);
    expect(list[0]!.id).toBe(bauch.id);
  });

  it('a name is matched without case and replaces the settings', () => {
    const start = parseTimerTemplates(undefined);
    const list = rememberTemplate(
      start,
      { name: 'tabata ', config: config({ rounds: 4 }) },
      9,
      'x',
    );
    expect(list).toHaveLength(2);
    expect(list[0]).toMatchObject({ name: 'Tabata', usedAt: 9, config: { rounds: 4 } });
  });

  it('AC-017: a 13th template pushes out the one used longest ago', () => {
    let list: TimerTemplate[] = [];
    for (let index = 0; index < TIMER_TEMPLATES_MAX; index += 1)
      list = rememberTemplate(list, { name: `V${index}`, config: config() }, index, `id${index}`);
    list = rememberTemplate(list, { name: 'Beine', config: config() }, 99, 'beine');
    expect(list).toHaveLength(TIMER_TEMPLATES_MAX);
    expect(list[0]!.name).toBe('Beine');
    expect(names(list)).not.toContain('V0');
  });

  it('AC-018: „Vorlage entfernen“ takes it out', () => {
    const start = parseTimerTemplates(undefined);
    expect(names(removeTemplate(start, start[0]!.id))).toEqual(['Bauch']);
  });

  it('AC-019: the same settings without a name are kept once', () => {
    const circuit = config({ rounds: 3, stations: 6, workS: 45, restS: 15 });
    let list = rememberTemplate([], { name: '', config: circuit }, 1, 'a');
    list = rememberTemplate(list, { name: '', config: { ...circuit } }, 2, 'b');
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ id: 'a', usedAt: 2 });
    expect(templateSummary(list[0]!.config)).toBe('3 Runden · 6 × 45/15');
  });

  it('summaries show longer times as a clock', () => {
    expect(templateSummary(config({ rounds: 4, workS: 90, restS: 30 }))).toBe('4 × 1:30/30');
    expect(templateSummary(config({ stations: 3, restS: 0 }))).toBe('3 × 45');
  });
});
