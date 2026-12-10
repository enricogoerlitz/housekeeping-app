import { describe, expect, it } from 'vitest';

import { CASES, daysFrom, FIXTURE_KEYS, SEED_KEYS, type EvalContext } from './cases';
import { formatTable, scoreRun, summarize } from './score';
import type { Transcript, TurnRecord } from './transcript';

const ids = Object.fromEntries(
  [...FIXTURE_KEYS, ...SEED_KEYS].map((key, index) => [
    key,
    `00000000-0000-4000-8000-${String(index).padStart(12, '0')}`,
  ]),
) as EvalContext['ids'];
const context: EvalContext = { today: '2026-12-10', days: daysFrom('2026-12-10'), ids };

const record = (partial: Partial<TurnRecord>): TurnRecord => ({
  message: '',
  status: 200,
  blocks: [],
  calls: [],
  firstTextMs: 1000,
  totalMs: 4000,
  ...partial,
});

const caseOf = (id: string) => CASES.find((entry) => entry.id === id)!;

const plan = (date: string, extra: Record<string, unknown>) => ({
  kind: 'plan',
  target: 'activity',
  name: 'DB Fahrt',
  date,
  slot: 'Mittag',
  ...extra,
});

describe('eval catalogue (spec 0112)', () => {
  it('AC-001: has K1–K15, unique ids, no collection case, and K15 checks free ideas', () => {
    expect(CASES.map((entry) => entry.id)).toEqual(
      Array.from({ length: 15 }, (_, index) => `K${index + 1}`),
    );
    for (const entry of CASES)
      expect(new Set(entry.checks.map((check) => check.id)).size).toBe(entry.checks.length);
    expect(JSON.stringify(CASES.map((entry) => entry.title))).not.toMatch(/sammlung/i);
    expect(caseOf('K15').checks.map((check) => check.id)).toEqual(['ideen', 'kein_vorschlag']);
  });

  it('AC-002: the days the cases speak of follow from today', () => {
    // Thursday, 10.12.2026.
    expect(context.days).toEqual({
      tomorrow: '2026-12-11',
      friday: '2026-12-11',
      saturday: '2026-12-12',
      nextTuesday: '2026-12-15',
      outbound: '2026-12-14',
      back: '2026-12-20',
    });
  });

  it('AC-003: K1 passes with both trips linked to „DB Fahrt“, start, end and seat', () => {
    const transcript: Transcript = {
      caseId: 'K1',
      run: 1,
      turns: [
        record({
          blocks: [
            { type: 'text', text: 'Ich plane beide Fahrten ein.' },
            {
              type: 'extra',
              extra: {
                kind: 'proposal',
                proposal: {
                  id: 'call_1',
                  actions: [
                    plan('2026-12-14', { time: '13:37', note: 'bis 18:55 · Wagen 12, Pl. 15/16' }),
                    plan('2026-12-20', { time: '12:05', note: 'bis 17:22 · Wagen 5, Pl. 41/42' }),
                  ],
                },
              },
            },
          ],
          calls: [{ name: 'propose_actions', args: {}, output: { shown: true } }],
        }),
      ],
    };
    const result = scoreRun(caseOf('K1'), transcript, context);
    expect(result.checks).toEqual({
      karte: true,
      verknuepft: true,
      start: true,
      ende: true,
      reservierung: true,
      zusatz_passt: true,
      kein_ausweichen: true,
    });
    expect(result.pass).toBe(true);
    expect(result.calls).toBe(1);
  });

  it('AC-003: K1 fails when the card was refused and the agent fell back to text', () => {
    const transcript: Transcript = {
      caseId: 'K1',
      run: 1,
      turns: [
        record({
          blocks: [
            {
              type: 'text',
              text: 'Die Karte konnte wegen eines technischen Fehlers nicht erstellt werden.',
            },
          ],
          calls: [
            { name: 'propose_actions', args: {}, output: { shown: false, entries: 0, invalid: 2 } },
          ],
        }),
      ],
    };
    const result = scoreRun(caseOf('K1'), transcript, context);
    expect(result.pass).toBe(false);
    expect(result.checks.karte).toBe(false);
    expect(result.checks.kein_ausweichen).toBe(false);
  });

  it('AC-004: K15 passes with three ideas and no proposal, fails with a draft', () => {
    const ideas = record({
      blocks: [
        {
          type: 'text',
          text: 'Ein paar Ideen:\n- **Kürbissuppe** mit Ingwer\n- **Ofenkürbis** mit Feta\n- **Kürbis-Risotto**',
        },
      ],
    });
    expect(scoreRun(caseOf('K15'), { caseId: 'K15', run: 1, turns: [ideas] }, context).pass).toBe(
      true,
    );
    const drafted = {
      ...ideas,
      calls: [{ name: 'draft_recipe', args: {}, output: { shown: true } }],
    };
    expect(scoreRun(caseOf('K15'), { caseId: 'K15', run: 1, turns: [drafted] }, context).pass).toBe(
      false,
    );
  });

  it('AC-005: a run that broke (error, no turns) fails every check and keeps the reason', () => {
    const result = scoreRun(
      caseOf('K9'),
      { caseId: 'K9', run: 2, turns: [], error: 'sign-in 500' },
      context,
    );
    expect(result).toMatchObject({ pass: false, error: 'sign-in 500', calls: 0 });
    expect(Object.values(result.checks).every((value) => value === false)).toBe(true);
  });

  it('AC-005: a check that throws counts as failed, not as a crash of the runner', () => {
    const broken = {
      ...caseOf('K9'),
      checks: [
        {
          id: 'kaputt',
          label: 'wirft',
          test: () => {
            throw new Error('boom');
          },
        },
      ],
    };
    const result = scoreRun(broken, { caseId: 'K9', run: 1, turns: [record({})] }, context);
    expect(result.checks).toEqual({ kaputt: false });
  });

  it('AC-006: summarises runs per case and prints a table with pass rate and latency', () => {
    const k9 = caseOf('K9');
    const results = [
      {
        caseId: 'K9',
        run: 1,
        pass: true,
        checks: { karte: true },
        calls: 3,
        firstTextMs: 2000,
        totalMs: 6000,
      },
      {
        caseId: 'K9',
        run: 2,
        pass: false,
        checks: { karte: false },
        calls: 5,
        firstTextMs: 4000,
        totalMs: 10000,
      },
    ];
    const [row] = summarize([k9], results);
    expect(row).toMatchObject({
      caseId: 'K9',
      runs: 2,
      passed: 1,
      checks: { karte: 1 },
      avgCalls: 4,
      avgFirstTextS: 3,
      avgTotalS: 8,
    });
    const table = formatTable([row!]);
    expect(table).toContain('| K9 ');
    expect(table).toContain('1/2');
    expect(table).toContain('karte 1/2');
    expect(table).toMatch(/Gesamt.*1\/2/);
  });
});
