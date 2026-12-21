// scripts/ci/e2e-shards.mjs (spec 0166): the e2e shards split by measured duration instead of by
// test count, so no shard runs twice as long as another.
//
//   node --test scripts/ci/e2e-shards.test.mjs
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, test } from 'node:test';

import { durationsFromLog, fileFilter, planShards, specFiles } from './e2e-shards.mjs';

describe('planShards', () => {
  test('AC-001: the longest files are spread first, each to the shortest shard', () => {
    const shards = planShards(['a', 'b', 'c', 'd', 'e'], { a: 100, b: 60, c: 50, d: 40, e: 10 }, 2);
    // a → 1 (100), b → 2 (60), c → 2 (110), d → 1 (140), e → 2 (120); each shard by name.
    assert.deepEqual(shards, [
      ['a', 'd'],
      ['b', 'c', 'e'],
    ]);
  });

  test('AC-002: every file is in exactly one shard, also a file without a measured duration', () => {
    const files = ['neu', 'x', 'y', 'z'];
    const shards = planShards(files, { x: 30, y: 20, z: 10 }, 3);
    assert.deepEqual(shards.flat().sort(), files);
    // An unknown file counts as the median of the known ones (20 s): x → 1, neu → 2, y → 3, z → 2.
    assert.deepEqual(shards, [['x'], ['neu', 'z'], ['y']]);
  });

  test('AC-002: the same input gives the same shards', () => {
    const durations = { a: 5, b: 5, c: 5, d: 5 };
    assert.deepEqual(
      planShards(['d', 'c', 'b', 'a'], durations, 2),
      planShards(['a', 'b', 'c', 'd'], durations, 2),
    );
  });

  test('more shards than files leaves the rest empty', () => {
    assert.deepEqual(planShards(['a'], { a: 1 }, 3), [['a'], [], []]);
  });
});

describe('fileFilter', () => {
  test('AC-003: anchors the file name, so a shorter name never selects a longer one', () => {
    const filter = new RegExp(fileFilter('rundgang-wischen-0034.spec.ts'));
    assert.ok(filter.test('/w/e2e/rundgang-wischen-0034.spec.ts'));
    assert.ok(!filter.test('/w/e2e/rundgang-kalender-rundgang-wischen-0034.spec.ts'));
    assert.ok(!filter.test('/w/e2e/rundgang-wischen-0034xspec.ts'));
  });
});

describe('durationsFromLog', () => {
  test('AC-004: sums the passed tests per file over both projects, retries and skips ignored', () => {
    const log = [
      '2026-12-21T08:20:01.1Z   ✓    1 [phone] › rundgang-a.spec.ts:12:1 › AC-001: eins (2.5s)',
      '2026-12-21T08:20:02.1Z   ✓    2 [desktop] › rundgang-a.spec.ts:12:1 › AC-001: eins (1.5s)',
      '2026-12-21T08:20:03.1Z   ✘    3 [phone] › rundgang-b.spec.ts:3:1 › AC-002: zwei (9.0s)',
      '2026-12-21T08:20:04.1Z   ✓    4 [phone] › rundgang-b.spec.ts:3:1 › AC-002: zwei (retry #1) (3.0s)',
      '2026-12-21T08:20:05.1Z   -    5 [desktop] › rundgang-b.spec.ts:9:1 › AC-003: drei',
      '2026-12-21T08:20:06.1Z   ✓    6 [phone] › rundgang-c.spec.ts:1:1 › lang (1.2m)',
    ].join('\n');
    assert.deepEqual(durationsFromLog(log), {
      'rundgang-a.spec.ts': 4,
      'rundgang-b.spec.ts': 3,
      'rundgang-c.spec.ts': 72,
    });
  });
});

describe('specFiles', () => {
  test('AC-002: finds spec files in subfolders too, but not the dev-mode smoke tests', () => {
    const root = mkdtempSync(path.join(os.tmpdir(), 'e2e-shards-'));
    try {
      for (const file of [
        'a.spec.ts',
        'helpers.ts',
        'sport/b.spec.ts',
        'dev/smoke.spec.ts',
        'node_modules/x/c.spec.ts',
      ]) {
        mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
        writeFileSync(path.join(root, file), '');
      }
      assert.deepEqual(specFiles(root), ['a.spec.ts', 'sport/b.spec.ts']);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});
