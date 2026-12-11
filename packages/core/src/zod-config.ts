// Zod probes `new Function` to compile faster parsers, when an object schema is created. The web
// app's Content Security Policy has no 'unsafe-eval', so the probe would only log a CSP violation;
// parsing works the same without it. This runs as the first import of the package's index, before
// any schema is built (spec 0148, REQ-012: under `packages/api` it ran after the schemas of core,
// which the app imports first).
import { z } from 'zod';

z.config({ jitless: true });
