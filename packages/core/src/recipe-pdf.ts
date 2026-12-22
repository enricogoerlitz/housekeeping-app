// Spec 0164: what goes into the PDF of a recipe — the text of each part, already fit for the
// standard PDF fonts. Drawing it (jsPDF) is the app's job; nothing here knows about pages.

import { scaleAmount } from './amounts';
import { servingsLabel } from './cooking';
import { groupIngredients, groupName, type IngredientGroup } from './ingredient-groups';
import { defaultVariantId, ingredientsForVariant } from './recipe-variants';
import { courseLabel, ingredientArticleName, stepsForVariants } from './recipes';
import type { Id, ISODate, Recipe, RecipeIngredient } from './types';

/** One ingredient: the amount for its own column and the rest of the line. */
export interface RecipePdfLine {
  amount: string;
  text: string;
}

/** The ingredients without group (level 0, no heading) or a group at its level (1–3). */
export interface RecipePdfGroup {
  heading?: string;
  level: number;
  lines: RecipePdfLine[];
}

export interface RecipePdfContent {
  title: string;
  /** "4 Portionen · 60 Min · Italienisch · Hauptgericht · Variante: …" */
  facts: string;
  description?: string;
  ingredients: RecipePdfGroup[];
  /** "Vorlauf: …", above the steps. */
  leadTime?: string;
  /** In order; the drawing numbers them. */
  steps: string[];
  notes?: string;
  /** "Bezeichnung – Adresse" or the address alone. */
  links: string[];
  /** "Aus Housekeeping · 20.12.2026" */
  footer: string;
  fileName: string;
}

export interface RecipePdfInput {
  recipe: Recipe;
  articleName: (articleId: Id) => string;
  /** The variant shown on the page; the default variant otherwise. */
  variantId?: Id;
  /** The portions shown on the page; the recipe's own otherwise. */
  servings?: number;
  today: ISODate;
}

/** The recipe as the page shows it, ready for the PDF (REQ-003). */
export function recipePdfContent(input: RecipePdfInput): RecipePdfContent {
  const { recipe } = input;
  const variantId = input.variantId ?? defaultVariantId(recipe);
  const variant = recipe.variants.find((entry) => entry.id === variantId);
  const servings = input.servings ?? recipe.servings;
  const factor = servings / recipe.servings;

  const facts = [
    servingsLabel(servings),
    recipe.totalMinutes !== undefined ? `${recipe.totalMinutes} Min` : '',
    recipe.cuisine ?? '',
    recipe.course ? courseLabel(recipe.course) : '',
    variant ? `Variante: ${variant.name}` : '',
  ]
    .map(pdfSafeText)
    .filter((fact) => fact !== '');

  const line = (ingredient: RecipeIngredient): RecipePdfLine => {
    const prep = ingredient.prepNote?.trim();
    const shopping = ingredient.shoppingNote?.trim();
    const amount = ingredient.amount ? scaleAmount(ingredient.amount, factor) : undefined;
    const text = [
      // "1 Zwiebel" as on the page (spec 0196, REQ-004; spec 0198, REQ-001).
      ingredientArticleName(input.articleName(ingredient.articleId), amount),
      prep ? ` · ${prep}` : '',
      shopping ? ` (${shopping})` : '',
    ].join('');
    return {
      amount: pdfSafeText(amount?.text ?? ''),
      text: pdfSafeText(text),
    };
  };
  const flatten = (groups: IngredientGroup<RecipeIngredient>[], level: number): RecipePdfGroup[] =>
    groups.flatMap((group) => {
      const heading = group.group === undefined ? undefined : pdfSafeText(groupName(group.group));
      const own: RecipePdfGroup = {
        ...(heading === undefined ? {} : { heading }),
        level: group.group === undefined ? 0 : level,
        lines: group.items.map(line),
      };
      return [own, ...flatten(group.subgroups ?? [], level + 1)];
    });

  const optional = (text: string | undefined) => {
    const safe = pdfSafeText(text ?? '');
    return safe === '' ? undefined : safe;
  };
  const description = optional(recipe.description);
  const leadTime = recipe.leadTime ? optional(`Vorlauf: ${recipe.leadTime.text}`) : undefined;
  const notes = optional(recipe.notes);
  const title = pdfSafeText(recipe.title);

  return {
    title,
    facts: facts.join(' · '),
    ...(description ? { description } : {}),
    ingredients: flatten(groupIngredients(ingredientsForVariant(recipe, variantId)), 1),
    ...(leadTime ? { leadTime } : {}),
    steps: stepsForVariants(recipe, variantId ? [variantId] : undefined)
      .map((step) => pdfSafeText(step.text))
      .filter((step) => step !== ''),
    ...(notes ? { notes } : {}),
    links: recipe.links.map((link) =>
      pdfSafeText(link.label?.trim() ? `${link.label.trim()} – ${link.url}` : link.url),
    ),
    footer: `Aus Housekeeping · ${germanDate(input.today)}`,
    fileName: recipePdfFileName(recipe.title),
  };
}

/** "20.12.2026" */
function germanDate(iso: ISODate): string {
  const [year, month, day] = iso.split('-');
  return `${day}.${month}.${year}`;
}

// The standard PDF fonts know WinAnsi: Latin-1 plus these from Windows-1252.
const WIN_ANSI_EXTRA = new Set('€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ');
// Characters outside WinAnsi that recipes use, spelled with ones inside it.
const SPELLED: Record<string, string> = {
  '⅓': '1/3',
  '⅔': '2/3',
  '⅕': '1/5',
  '⅖': '2/5',
  '⅗': '3/5',
  '⅘': '4/5',
  '⅙': '1/6',
  '⅚': '5/6',
  '⅛': '1/8',
  '⅜': '3/8',
  '⅝': '5/8',
  '⅞': '7/8',
  '⁄': '/',
  '→': '->',
  '←': '<-',
  '⇒': '=>',
  '−': '-',
  '‐': '-',
  '‑': '-',
  '‒': '–',
  '≈': '~',
  '′': "'",
  '″': '"',
  '\t': ' ',
  ' ': ' ',
  ' ': ' ',
  ' ': ' ',
};

function fitsWinAnsi(char: string): boolean {
  const code = char.codePointAt(0) ?? 0;
  return (
    char === '\n' ||
    (code >= 0x20 && code <= 0x7e) ||
    (code >= 0xa0 && code <= 0xff) ||
    WIN_ANSI_EXTRA.has(char)
  );
}

/**
 * Text the standard fonts can show (REQ-004): umlauts, ß, „ “ – … stay; ⅓, → and the like are
 * spelled out; anything else (emoji, control characters) is left out, and the spaces it leaves
 * close up.
 */
export function pdfSafeText(text: string): string {
  const kept = Array.from(text.normalize('NFC').replace(/\r\n?/g, '\n'))
    .map((char) => SPELLED[char] ?? char)
    .join('');
  return Array.from(kept)
    .filter(fitsWinAnsi)
    .join('')
    .split('\n')
    .map((row) => row.replace(/ {2,}/g, ' ').trim())
    .join('\n')
    .trim();
}

const MAX_FILE_NAME = 80;

/** "<Rezepttitel>.pdf": letters, digits and a few signs; the rest becomes a space (AC-004). */
export function recipePdfFileName(title: string): string {
  const name = Array.from(
    title
      .normalize('NFC')
      .replace(/[^\p{L}\p{N} \-_.,()&'+]+/gu, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .replace(/^[.\s]+|[.\s]+$/g, ''),
  )
    .slice(0, MAX_FILE_NAME)
    .join('')
    .trim();
  return `${name || 'Rezept'}.pdf`;
}
