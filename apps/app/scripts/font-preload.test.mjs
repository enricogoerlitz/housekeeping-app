// Spec 0195, REQ-004 (P11-06): index.html preloads the fonts of the default design, so they are
// requested together with the bundle instead of after it ran.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

import { DEFAULT_FONTS, withFontPreloads } from './font-preload.mjs';

const appDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const html = '<html><head><title>x</title></head><body></body></html>';
const dir = 'assets/__node_modules/@expo-google-fonts';
const files = [
  `${dir}/fraunces/600SemiBold/Fraunces_600SemiBold.e995588822b0867215ce518a9a79175b.ttf`,
  `${dir}/fraunces/500Medium_Italic/Fraunces_500Medium_Italic.0f15c5ff3dbf7b54423fe98d18069ab2.ttf`,
  `${dir}/instrument-sans/400Regular/InstrumentSans_400Regular.2b81d5b6a0ff6239ab299c80e4fcceb7.ttf`,
  `${dir}/instrument-sans/500Medium/InstrumentSans_500Medium.e0b177a490e51f6ceac9eedac735288c.ttf`,
  `${dir}/instrument-sans/600SemiBold/InstrumentSans_600SemiBold.b0c4d14368e931d548bddc090025985c.ttf`,
  `${dir}/lora/600SemiBold/Lora_600SemiBold.9a334f12e5bb77aa5827ed4029b3cafa.ttf`,
  '_expo/static/js/web/entry-0123.js',
];

test('spec 0195: the default fonts are those of Markthalle', () => {
  const source = readFileSync(
    path.resolve(appDir, '../../packages/ui/src/themes/markthalle.ts'),
    'utf8',
  );
  const constant = (name) => new RegExp(`const ${name} = '([A-Za-z0-9_]+)'`).exec(source)?.[1];
  const list = /const fonts = \[([^\]]*)\]/.exec(source)?.[1] ?? '';
  const fonts = list.split(',').map((part) => {
    const item = part.trim();
    return item.startsWith("'") ? item.slice(1, -1) : constant(item);
  });
  assert.deepEqual([...DEFAULT_FONTS].sort(), fonts.sort());
});

test('spec 0195 AC-009: index.html preloads exactly the default fonts, at their hashed paths', () => {
  const result = withFontPreloads(html, files);
  const links = [...result.matchAll(/<link rel="preload"[^>]*>/g)].map((match) => match[0]);
  assert.equal(links.length, 5);
  for (const link of links) {
    assert.match(link, /href="\/assets\/[^"]+\.[0-9a-f]{32}\.ttf"/);
    assert.match(link, / as="font"/);
    assert.match(link, / type="font\/ttf"/);
    assert.match(link, / crossorigin/);
  }
  assert.ok(!result.includes('Lora_600SemiBold'));
  assert.ok(result.indexOf('rel="preload"') < result.indexOf('</head>'));
});

test('spec 0195 AC-010: a default font missing from the export fails', () => {
  assert.throws(
    () =>
      withFontPreloads(
        html,
        files.filter((file) => !file.includes('Fraunces_600SemiBold')),
      ),
    /Fraunces_600SemiBold/,
  );
});
