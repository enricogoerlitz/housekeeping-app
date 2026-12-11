import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';

import { WorkoutSchema } from './index';

// Spec 0148, REQ-012: Zod decides whether an object schema gets a fast parser built with
// `new Function` when the schema is created, and probes for it then. Under the web app's Content
// Security Policy that probe is reported as a violation, so Zod must be jitless before the first
// schema exists – the app imports this package before any other that builds schemas.

const index = readFileSync(
  path.join(path.dirname(fileURLToPath(import.meta.url)), 'index.ts'),
  'utf8',
);

describe('Zod without code generation (spec 0148, REQ-012)', () => {
  it('AC-030: the package sets jitless with its first import, before any schema is built', () => {
    const firstImport = index.split('\n').find((line) => /^(import|export) /.test(line));
    expect(firstImport).toBe("import './zod-config';");
    expect(z.config().jitless).toBe(true);
  });

  it('AC-030: schemas still parse', () => {
    expect(WorkoutSchema.safeParse({}).success).toBe(false);
  });
});
