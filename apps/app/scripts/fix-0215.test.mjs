// Spec 0215 (Review 14: Alltag, Einkauf, Fenster, Desktop): pure decisions and the calls the
// screens must make. Node strips the types of the dependency-free .ts files.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const src = new URL('../src/', import.meta.url);
const load = (file) => import(new URL(file, src).href);
const source = (file) => readFileSync(new URL(file, src), 'utf8');

test('spec 0215, AC-012 (C14-03): the id a page showed is forgotten once it left the address, so a later link switches again', async () => {
  const { rememberShown, addressedOutcome } = await load('lib/addressed-outcome.ts');
  assert.equal(rememberShown(undefined, 'shown', 'bad'), 'bad');
  // Household changed under the page: still remembered while the id stands in the address.
  assert.equal(rememberShown('bad', 'switch', 'bad'), 'bad');
  // The page took it out of the address (left): forgotten.
  assert.equal(rememberShown('bad', undefined, undefined), undefined);
  // A later link to the same id (bell, agent) switches instead of showing nothing.
  assert.equal(
    addressedOutcome('switch', 'bad', rememberShown('bad', undefined, undefined)),
    'switching',
  );
});

test('spec 0215, AC-012 (C14-03): „Haushalt“ and „Artikel“ take the id of a left household out of the address', () => {
  const chores = source('features/chores/chores-screen.tsx');
  assert.match(
    chores,
    /useAddressedId\('chores', params\.aufgabe, \(\) =>\s*address\.replace\(\{ aufgabe: undefined \}\)/,
  );
  assert.match(
    chores,
    /useAddressedId\('choreEvents', params\.verlauf, \(\) =>\s*address\.replace\(\{ verlauf: undefined \}\)/,
  );
  const articles = source('features/articles/articles-screen.tsx');
  assert.match(
    articles,
    /useAddressedId\('articles', params\.artikel, \(\) =>\s*address\.replace\(\{ artikel: undefined \}\)/,
  );
});

test('spec 0215, AC-010 (O14-02): „Abmelden?“ with unsent changes asks like one that deletes', () => {
  const signOut = source('features/settings/sign-out.tsx');
  assert.match(
    signOut,
    /confirmLabel="Trotzdem abmelden"[\s\S]*?\bdestructive\b[\s\S]*?needsNetwork=\{false\}/,
  );
});

test('spec 0215, AC-009 (Y14-04): every confirm question starts on its cancel answer', () => {
  assert.match(source('features/shell/confirm-dialog.tsx'), /<Sheet\s+visible\s+question\b/);
});

test('spec 0215, AC-007 (O14-01): offline the failed name save leaves the offline hint to say it', () => {
  assert.match(
    source('features/articles/article-sheet.tsx'),
    /if \(held\.isOpen\(\) && !online\.disabled\) setError\(result\.message\);/,
  );
});

test('spec 0215, AC-004 (L14-02): „Haushalt anlegen“ says „du bist jetzt dort“ only once it is', () => {
  const forms = source('features/household/household-forms.tsx');
  assert.match(forms, /entered = await enterHousehold\(await createHousehold\(trimmed\)\)/);
  assert.match(forms, /entered\s*\?\s*`Haushalt „\$\{trimmed\}“ angelegt – du bist jetzt dort`/);
});

test('spec 0215, AC-011 (A14-03): the title of a card under „Heute geplant“ lets a hyphen hang, as a recipe card does', () => {
  const meals = source('features/today/today-meals.tsx');
  assert.match(
    meals,
    /variant="cardTitle"\s+numberOfLines=\{2\}[\s\S]{0,600}?wholeWords\s+hangingHyphens/,
  );
});

test('spec 0215, AC-005 (Y14-02): another row beside an article with an unsaved name leaves through its question', () => {
  const screen = source('features/articles/articles-screen.tsx');
  assert.match(screen, /onPress=\{\(\) => chooseArticle\(article\.id\)\}/);
  assert.match(screen, /leaveRef=\{leaveDetail\}/);
  const panel = source('features/articles/article-sheet.tsx');
  assert.match(panel, /leaveRef\.current = \(then\) => discardFirst\(typed, then\)/);
});

test('spec 0215, AC-006 (D14-04, Y14-02): the failed save is scrolled into sight, announced and holds a lost focus', () => {
  const panel = source('features/articles/article-sheet.tsx');
  assert.match(panel, /revealInScrollParent\(node, \{ align: 'nearest' \}\)/);
  assert.match(panel, /ref=\{errorLine\}\s+accessibilityRole="alert"/);
  assert.match(panel, /document\.activeElement === document\.body/);
});
