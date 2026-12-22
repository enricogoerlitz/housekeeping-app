import { describe, expect, it } from 'vitest';

import { pdfSafeText, recipePdfContent, recipePdfFileName } from './recipe-pdf';
import { articlesById, makeRecipe, mangoCurry } from './test-fixtures';
import type { Id, Recipe } from './types';

const nameOf = (id: Id) => articlesById[id]?.name ?? '';
const TODAY = '2026-12-20';

function content(recipe: Recipe, view: { variantId?: Id; servings?: number } = {}) {
  return recipePdfContent({ recipe, articleName: nameOf, today: TODAY, ...view });
}

const lasagne = makeRecipe({
  id: 'rec-lasagne',
  title: 'Lasagne',
  servings: 4,
  totalMinutes: 60,
  cuisine: 'Italienisch',
  course: 'main',
  description: 'Vegetarische Lasagne mit Linsen-Gemüse-Ragù.',
  ingredients: [
    {
      id: 'i-1',
      articleId: 'art-moehren',
      shoppingRule: 'count',
      amount: { text: '2', qty: 2 },
    },
    {
      id: 'i-2',
      articleId: 'art-milch',
      shoppingRule: 'count',
      amount: { text: '500 ml', qty: 500, unit: 'ml' },
      group: 'Béchamel',
    },
    {
      id: 'i-3',
      articleId: 'art-frischkaese',
      shoppingRule: 'count',
      amount: { text: '200 g', qty: 200, unit: 'g' },
      group: 'Desserts/Waffeln',
    },
    { id: 'i-4', articleId: 'art-mandelmilch', shoppingRule: 'count', group: 'Desserts' },
  ],
});

describe('recipePdfContent (spec 0164, REQ-003)', () => {
  it('AC-006: the facts under the title and the description', () => {
    const pdf = content(lasagne);
    expect(pdf.title).toBe('Lasagne');
    expect(pdf.facts).toBe('4 Portionen · 60 Min · Italienisch · Hauptgericht');
    expect(pdf.description).toBe('Vegetarische Lasagne mit Linsen-Gemüse-Ragù.');
  });

  it('AC-007: the portions and the variant chosen on the page', () => {
    const pdf = content(mangoCurry, { variantId: 'v-haehnchen', servings: 8 });
    expect(pdf.facts).toBe('8 Portionen · 25 Min · Hauptgericht · Variante: mit Hähnchen');
    const lines = pdf.ingredients.flatMap((group) => group.lines);
    expect(lines).toContainEqual({ amount: '800 ml', text: 'Kokosmilch' });
    expect(lines.map((line) => line.text)).toContain('Hähnchenbrust');
    expect(lines.map((line) => line.text)).not.toContain('Räuchertofu');
    expect(pdf.steps).toEqual(['Reis garen.', 'Hähnchen braten.', 'Mango unterheben.']);
  });

  it('AC-007: without a choice the recipe portions and its default variant', () => {
    const pdf = content(mangoCurry);
    expect(pdf.facts).toContain('4 Portionen');
    expect(pdf.facts).toContain('Variante: mit Tofu');
    expect(pdf.steps).toContain('Tofu braten.');
    expect(pdf.steps).not.toContain('Hähnchen braten.');
  });

  it('AC-008: ingredients without group first, then the groups with their subgroups a level deeper', () => {
    const pdf = content(lasagne);
    expect(pdf.ingredients.map(({ heading, level }) => ({ heading, level }))).toEqual([
      { heading: undefined, level: 0 },
      { heading: 'Béchamel', level: 1 },
      { heading: 'Desserts', level: 1 },
      { heading: 'Waffeln', level: 2 },
    ]);
    expect(pdf.ingredients[0]?.lines).toEqual([{ amount: '2', text: 'Möhren' }]);
    expect(pdf.ingredients[2]?.lines).toEqual([{ amount: '', text: 'Mandelmilch' }]);
    expect(pdf.ingredients[3]?.lines).toEqual([{ amount: '200 g', text: 'Frischkäse' }]);
  });

  it('AC-009: the prep note after „·“, the shopping note in brackets, no amount stays empty', () => {
    const recipe = makeRecipe({
      id: 'r',
      title: 'Zwiebelkuchen',
      ingredients: [
        {
          id: 'i',
          articleId: 'art-moehren',
          shoppingRule: 'count',
          amount: { text: '1', qty: 1 },
          prepNote: 'fein gehackt',
          shoppingNote: 'rot',
        },
        { id: 'j', articleId: 'art-salz', shoppingRule: 'skip' },
      ],
    });
    expect(content(recipe).ingredients[0]?.lines).toEqual([
      { amount: '1', text: 'Möhre · fein gehackt (rot)' },
      { amount: '', text: 'Salz' },
    ]);
  });

  it('spec 0198, AC-001: „1 Zwiebel“ as on the page; more, or with a unit, stays as named', () => {
    const names: Record<Id, string> = { z: 'Zwiebeln', t: 'Gehackte Tomaten' };
    const recipe = makeRecipe({
      id: 'r',
      title: 'Suppe',
      servings: 2,
      ingredients: [
        { id: 'i', articleId: 'z', shoppingRule: 'count', amount: { text: '1', qty: 1 } },
        {
          id: 'j',
          articleId: 't',
          shoppingRule: 'count',
          amount: { text: '1 Dose', qty: 1, unit: 'Dose' },
        },
      ],
    });
    const lines = (servings: number) =>
      recipePdfContent({
        recipe,
        articleName: (id) => names[id] ?? '',
        today: TODAY,
        servings,
      }).ingredients.flatMap((group) => group.lines);
    expect(lines(2)).toEqual([
      { amount: '1', text: 'Zwiebel' },
      { amount: '1 Dose', text: 'Gehackte Tomaten' },
    ]);
    // The singular follows the scaled amount: ½ on one portion, 2 on four.
    expect(lines(1)[0]).toEqual({ amount: '½', text: 'Zwiebel' });
    expect(lines(4)[0]).toEqual({ amount: '2', text: 'Zwiebeln' });
  });

  it('AC-010: Vorlauf before the steps, notes and links as text', () => {
    const recipe = makeRecipe({
      id: 'r',
      title: 'Bohnen',
      leadTime: { text: 'Über Nacht einweichen', hoursBefore: 12 },
      steps: [
        { id: 'a', text: 'Einweichen.' },
        { id: 'b', text: 'Kochen.' },
        { id: 'c', text: 'Würzen.' },
      ],
      notes: 'Schmeckt aufgewärmt besser',
      links: [
        { url: 'https://example.org/x', label: 'Original' },
        { url: 'https://example.org/y' },
      ],
    });
    const pdf = content(recipe);
    expect(pdf.leadTime).toBe('Vorlauf: Über Nacht einweichen');
    expect(pdf.steps).toEqual(['Einweichen.', 'Kochen.', 'Würzen.']);
    expect(pdf.notes).toBe('Schmeckt aufgewärmt besser');
    expect(pdf.links).toEqual(['Original – https://example.org/x', 'https://example.org/y']);
  });

  it('AC-011: nothing but title, facts and footer for an empty recipe', () => {
    const pdf = content(
      makeRecipe({ id: 'r', title: 'Leer', servings: 1, course: undefined, notes: '  ' }),
    );
    expect(pdf).toEqual({
      title: 'Leer',
      facts: '1 Portion',
      ingredients: [],
      steps: [],
      links: [],
      footer: 'Aus Housekeeping · 20.12.2026',
      fileName: 'Leer.pdf',
    });
  });

  it('AC-012: the footer carries the day in German notation', () => {
    expect(
      recipePdfContent({ recipe: lasagne, articleName: nameOf, today: '2027-01-05' }).footer,
    ).toBe('Aus Housekeeping · 05.01.2027');
  });

  it('AC-014: every text goes through the character filter', () => {
    const pdf = content(makeRecipe({ id: 'r', title: 'Curry 🍛 → scharf', notes: 'Gut 👍' }));
    expect(pdf.title).toBe('Curry -> scharf');
    expect(pdf.notes).toBe('Gut');
  });
});

describe('pdfSafeText (spec 0164, REQ-004)', () => {
  it('AC-014: umlauts, ß and German punctuation stay; emoji go; ⅓ and → are spelled out', () => {
    expect(pdfSafeText('Käse für Grüße – „gut“ … 🍝 ⅓ Tasse → fertig')).toBe(
      'Käse für Grüße – „gut“ … 1/3 Tasse -> fertig',
    );
  });

  it('AC-014: keeps line breaks, drops control characters and joined emoji', () => {
    expect(pdfSafeText('Zeile 1\r\nZeile\u0007 2\t👨‍👩‍👧 Ende ')).toBe('Zeile 1\nZeile 2 Ende');
  });

  it('AC-014: € and ½ are part of the font, decomposed umlauts are joined', () => {
    expect(pdfSafeText('½ Zitrone für 2 €')).toBe('½ Zitrone für 2 €');
    expect(pdfSafeText('Käse')).toBe('Käse');
  });
});

describe('recipePdfFileName (spec 0164, REQ-002)', () => {
  it('AC-004: characters a file name cannot hold become spaces', () => {
    expect(recipePdfFileName('Pasta: Rot/Weiß? 🍝')).toBe('Pasta Rot Weiß.pdf');
  });

  it('AC-004: a title of nothing usable falls back to „Rezept“', () => {
    expect(recipePdfFileName('🍝 / ?')).toBe('Rezept.pdf');
    expect(recipePdfFileName('...')).toBe('Rezept.pdf');
  });

  it('AC-004: a very long title is cut to 80 characters', () => {
    expect(recipePdfFileName('a'.repeat(200))).toBe(`${'a'.repeat(80)}.pdf`);
  });
});
