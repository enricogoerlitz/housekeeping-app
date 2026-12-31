// Spec 0237 (Serientermine wie normale Einträge, Routen, „Anlegen und einplanen“): what the screens
// must carry. The rules behind it are tested in packages/core and packages/api.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const src = new URL('../src/', import.meta.url);
const source = (file) => readFileSync(new URL(file, src), 'utf8');

test('spec 0237, AC-001, AC-002: a route opens as a tapped link, never by an app scheme', () => {
  const route = source('features/restaurants/route-sheet.tsx');
  assert.match(route, /openLink\(routeLinks\(target\)\[app\]\)/);
  const link = source('lib/open-link.ts');
  const body = link.slice(link.indexOf('export function openLink'));
  assert.doesNotMatch(body.slice(0, body.indexOf('\n}\n')), /location\.href/);
});

test('spec 0237, AC-017, AC-020: only a new activity offers „Anlegen und einplanen“', () => {
  const form = source('features/activities/activity-form.tsx');
  assert.match(form, /!editing && props\.onPlan/);
  assert.match(form, /label="Anlegen und einplanen"/);
  for (const file of ['features/activities/activities-panel.tsx', 'features/today/today-new.tsx'])
    assert.match(source(file), /onPlan=\{/);
});

test('spec 0237, AC-019: both buttons share the same checks', () => {
  const form = source('features/activities/activity-form.tsx');
  const button = form.slice(form.indexOf('label="Anlegen und einplanen"'));
  assert.match(button.slice(0, 400), /disabled=\{saveDisabled\}/);
  assert.match(button.slice(0, 400), /save\(true\)/);
});

test('spec 0237, AC-005, AC-009: the window of a Termin has no „Übernehmen“ but „Auf die Liste“', () => {
  const sheet = source('features/activities/series-occurrence-sheet.tsx');
  assert.doesNotMatch(sheet, /Übernehmen|adoptOccurrence/);
  assert.match(sheet, /recipe\?\.kind === 'recipe' \? plannedEntryOf\(termin\.id\)/);
  assert.match(sheet, /canGoOnList \? \(\s*<Button\s+label="Auf die Liste"/);
});

test('spec 0237, AC-012: a past Termin under „Besuche“ opens its own window', () => {
  assert.match(
    source('features/shell/visits.tsx'),
    /\{ serie: entry\.series\.seriesId, termin: entry\.series\.on \}/,
  );
});
