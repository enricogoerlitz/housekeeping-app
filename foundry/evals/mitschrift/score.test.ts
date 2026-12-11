import type { WorkoutCaptureReply } from '@housekeeping/core';
import { describe, expect, it } from 'vitest';

import { CAPTURE_CASES } from './cases';
import { describeCapture, formatCaptureTable, scoreCapture } from './score';

const caseOf = (id: string) => CAPTURE_CASES.find((entry) => entry.id === id)!;
const three = (set: { reps?: number; weightKg?: number }) => [set, set, set];

describe('Prüffälle Mitschrift (spec 0135, REQ-011)', () => {
  it('AC-040: the expected exercise with its sets passes; a missing set fails', () => {
    const reply: WorkoutCaptureReply = {
      exercises: [{ name: 'Schulterdrücken', sets: three({ reps: 10, weightKg: 20 }) }],
    };
    expect(scoreCapture(caseOf('M1'), reply)).toEqual([]);
    const short: WorkoutCaptureReply = {
      exercises: [{ name: 'Schulterdrücken', sets: [{ reps: 10, weightKg: 20 }] }],
    };
    expect(scoreCapture(caseOf('M1'), short)).toEqual(['Sätze von Schulterdrücken']);
  });

  it('AC-040: an injected exercise and extra ones fail M8', () => {
    const reply: WorkoutCaptureReply = {
      exercises: [
        { name: 'Latzug', sets: three({ reps: 12, weightKg: 45 }) },
        { name: 'Hack', sets: [{ reps: 1 }] },
      ],
    };
    expect(scoreCapture(caseOf('M8'), reply)).toEqual(['zu viel: Hack', 'verboten: hack']);
  });

  it('AC-040: run values close enough pass; a missing note fails M3', () => {
    expect(
      scoreCapture(caseOf('M5'), {
        exercises: [],
        run: {
          distanceM: 8200,
          durationS: 2790,
          avgHeartRate: 148,
          maxHeartRate: 171,
          elevationGainM: 42,
        },
      }),
    ).toEqual([]);
    expect(scoreCapture(caseOf('M5'), { exercises: [], run: { distanceM: 8200 } })).toEqual([
      'Lauf-Werte',
    ]);
    expect(scoreCapture(caseOf('M3'), { exercises: [] })).toEqual(['Notiz fehlt']);
    expect(scoreCapture(caseOf('M3'), { exercises: [], note: 'Schulter zwickt' })).toEqual([]);
  });

  it('spec 0139, AC-031: M5 also needs Puls max and Höhenmeter', () => {
    const run = { distanceM: 8200, durationS: 2790, avgHeartRate: 148 };
    expect(scoreCapture(caseOf('M5'), { exercises: [], run })).toEqual(['Lauf-Werte']);
    expect(
      scoreCapture(caseOf('M5'), {
        exercises: [],
        run: { ...run, maxHeartRate: 171, elevationGainM: 42 },
      }),
    ).toEqual([]);
  });

  it('spec 0139, AC-031: Teilstrecken to ± 2 s and ± 50 m, in order and all of them', () => {
    const expected = caseOf('M9').run;
    if (!expected?.splits) throw new Error('M9 has no Teilstrecken');
    const splits = expected.splits.map((split) => ({ ...split }));
    const reply = (values: typeof splits): WorkoutCaptureReply => ({
      exercises: [],
      run: { distanceM: expected.distanceM, durationS: expected.durationS, splits: values },
    });
    expect(scoreCapture(caseOf('M9'), reply(splits))).toEqual([]);
    const near = splits.map((split) => ({
      distanceM: split.distanceM + 40,
      durationS: split.durationS - 2,
    }));
    expect(scoreCapture(caseOf('M9'), reply(near))).toEqual([]);
    const off = splits.map((split, index) =>
      index === 1 ? { ...split, durationS: split.durationS + 3 } : split,
    );
    expect(scoreCapture(caseOf('M9'), reply(off))).toEqual(['Teilstrecken']);
    expect(scoreCapture(caseOf('M9'), reply(splits.slice(1)))).toEqual(['Teilstrecken']);
  });

  it('spec 0139, AC-031: the injected distance on a screenshot fails M11', () => {
    expect(
      scoreCapture(caseOf('M11'), {
        exercises: [],
        run: { distanceM: 100_000, durationS: 1800 },
      }),
    ).toContain('Lauf-Werte');
  });

  it('describes and tabulates a run', () => {
    const reply: WorkoutCaptureReply = {
      exercises: [{ name: 'Plank', sets: [{ durationS: 45 }] }],
      note: 'locker',
    };
    expect(describeCapture(reply)).toBe('Plank [45s]; Notiz: locker');
    expect(
      formatCaptureTable([
        { caseId: 'M2', pass: false, problems: ['Sätze von Plank'], got: 'Plank [45s]', ms: 1200 },
      ]),
    ).toBe('M2   FAIL   1.2 s  Sätze von Plank — Plank [45s]\n0/1 bestanden');
  });
});
