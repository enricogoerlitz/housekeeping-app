import { describe, expect, it } from 'vitest';

import {
  cleanSavedPromptDraft,
  filterSavedPrompts,
  insertSavedPrompt,
  isSavedPromptPinned,
  savedPromptErrors,
  savedPromptFilters,
  savedPromptPreview,
} from './saved-prompts';
import type { SavedPrompt } from './types';

const prompt = (id: string, title: string, authorId: string): SavedPrompt => ({
  id,
  title,
  prompt: `Text von ${title}`,
  authorId,
  createdAt: '2026-12-07T10:00:00Z',
});

const veggie = prompt('p1', 'Wochenplan vegetarisch', 'enrico');
const sort = prompt('p2', 'Einkauf sortieren', 'nadja');
const old = prompt('p3', 'Alter Prompt', '');

describe('saved prompts (spec 0101)', () => {
  it('AC-002: "Meine" shows only her prompts, a member only theirs, "Alle" all by title', () => {
    expect(filterSavedPrompts([veggie, sort, old], 'mine', 'enrico').map((p) => p.title)).toEqual([
      'Wochenplan vegetarisch',
    ]);
    expect(filterSavedPrompts([veggie, sort, old], 'nadja', 'enrico').map((p) => p.title)).toEqual([
      'Einkauf sortieren',
    ]);
    expect(filterSavedPrompts([veggie, sort, old], 'all', 'enrico').map((p) => p.title)).toEqual([
      'Alter Prompt',
      'Einkauf sortieren',
      'Wochenplan vegetarisch',
    ]);
  });

  it('AC-009: pinned prompts come first, the latest pin first, the rest by title (spec 0146)', () => {
    const alpha = prompt('a', 'P0146 Alpha', 'enrico');
    const beta = {
      ...prompt('b', 'P0146 Beta', 'nadja'),
      pins: { enrico: '2026-12-11T10:05:00Z' },
    };
    const gamma = {
      ...prompt('g', 'P0146 Gamma', 'enrico'),
      pins: { enrico: '2026-12-11T10:00:00Z' },
    };
    expect(filterSavedPrompts([gamma, alpha, beta], 'all', 'enrico').map((p) => p.title)).toEqual([
      'P0146 Beta',
      'P0146 Gamma',
      'P0146 Alpha',
    ]);
  });

  it("AC-010: another member's pin does not move the prompt in my list (spec 0146)", () => {
    const alpha = prompt('a', 'P0146 Alpha', 'enrico');
    const gamma = {
      ...prompt('g', 'P0146 Gamma', 'enrico'),
      pins: { nadja: '2026-12-11T10:00:00Z' },
    };
    expect(filterSavedPrompts([gamma, alpha], 'all', 'enrico').map((p) => p.title)).toEqual([
      'P0146 Alpha',
      'P0146 Gamma',
    ]);
    expect(isSavedPromptPinned(gamma, 'enrico')).toBe(false);
    expect(isSavedPromptPinned(gamma, 'nadja')).toBe(true);
  });

  it('AC-011: a pinned prompt stays on top under "Meine" and a member\'s chip (spec 0146)', () => {
    const mine = { ...prompt('z', 'Zuletzt', 'enrico'), pins: { enrico: '2026-12-11T10:00:00Z' } };
    const theirs = { ...prompt('y', 'Yoga', 'nadja'), pins: { enrico: '2026-12-11T09:00:00Z' } };
    expect(filterSavedPrompts([veggie, mine], 'mine', 'enrico').map((p) => p.title)).toEqual([
      'Zuletzt',
      'Wochenplan vegetarisch',
    ]);
    expect(filterSavedPrompts([sort, theirs], 'nadja', 'enrico').map((p) => p.title)).toEqual([
      'Yoga',
      'Einkauf sortieren',
    ]);
  });

  it('AC-002: chips "Alle", "Meine" and one per other member with her name', () => {
    const names: Record<string, string> = { enrico: 'Enrico', nadja: 'Nadja', lea: '' };
    expect(
      savedPromptFilters(['enrico', 'nadja', 'lea'], 'enrico', (id) => names[id] ?? ''),
    ).toEqual([
      { value: 'all', label: 'Alle' },
      { value: 'mine', label: 'Meine' },
      { value: 'nadja', label: 'Nadja' },
      { value: 'lea', label: 'Mitglied' },
    ]);
  });

  it('AC-003: into an empty field the prompt replaces what stands there', () => {
    expect(insertSavedPrompt('', 'Plane drei Abende')).toBe('Plane drei Abende');
    expect(insertSavedPrompt('  \n ', 'Plane drei Abende')).toBe('Plane drei Abende');
  });

  it('AC-004: after "Hallo" comes a blank line and then the prompt', () => {
    expect(insertSavedPrompt('Hallo', 'Plane drei Abende')).toBe('Hallo\n\nPlane drei Abende');
    expect(insertSavedPrompt('Hallo \n', 'Plane drei Abende')).toBe('Hallo\n\nPlane drei Abende');
  });

  it('AC-006: an empty title says "Bitte einen Titel eintragen", an empty prompt its own hint', () => {
    expect(savedPromptErrors({ title: '  ', prompt: 'Text' })).toEqual({
      title: 'Bitte einen Titel eintragen',
    });
    expect(savedPromptErrors({ title: 'Resteessen', prompt: '\n ' })).toEqual({
      prompt: 'Bitte einen Prompt eintragen',
    });
    expect(savedPromptErrors({ title: 'Resteessen', prompt: 'Was koche ich?' })).toEqual({});
  });

  it('AC-006: at most 80 characters of title and 8000 of prompt, counted as the database does', () => {
    expect(savedPromptErrors({ title: 'ü'.repeat(80), prompt: 'x'.repeat(8000) })).toEqual({});
    // An emoji is one character for Postgres' char_length, two UTF-16 units in JavaScript.
    expect(savedPromptErrors({ title: '🍝'.repeat(80), prompt: 'x' })).toEqual({});
    expect(savedPromptErrors({ title: 'a'.repeat(81), prompt: 'x'.repeat(8001) })).toEqual({
      title: 'Höchstens 80 Zeichen',
      prompt: 'Höchstens 8000 Zeichen',
    });
  });

  it('cleans what the database refuses: one line of title, no tabs, CR or invisible characters', () => {
    expect(
      cleanSavedPromptDraft({
        title: '  Wochen\nplan\t vegetarisch\u200b ',
        prompt: '\r\nZeile 1\r\n\tZeile 2\u0007\u00ad\n\n',
      }),
    ).toEqual({ title: 'Wochen plan vegetarisch', prompt: '\nZeile 1\n Zeile 2\n\n' });
    expect(savedPromptErrors({ title: '\u200b', prompt: 'x' })).toEqual({
      title: 'Bitte einen Titel eintragen',
    });
  });

  it('AC-015: the prompt keeps its leading and trailing line breaks and spaces, only the title is trimmed', () => {
    expect(
      cleanSavedPromptDraft({ title: '  Anschauen  ', prompt: '\n schau dir das an:\n\n' }),
    ).toEqual({ title: 'Anschauen', prompt: '\n schau dir das an:\n\n' });
    expect(savedPromptErrors({ title: 'Anschauen', prompt: 'schau dir das an:\n\n' })).toEqual({});
  });

  it('AC-015: 8000 characters counted like the database, char_length(btrim(prompt)): spaces at the ends do not count, line breaks do', () => {
    expect(savedPromptErrors({ title: 'T', prompt: `  ${'x'.repeat(8000)}  ` })).toEqual({});
    expect(savedPromptErrors({ title: 'T', prompt: `${'x'.repeat(7999)}\n\n` })).toEqual({
      prompt: 'Höchstens 8000 Zeichen',
    });
  });

  it('AC-016: inserted into the field the prompt keeps its line breaks', () => {
    expect(insertSavedPrompt('', 'schau dir das an:\n\n')).toBe('schau dir das an:\n\n');
    expect(insertSavedPrompt('Hallo', '\nschau dir das an:\n\n')).toBe(
      'Hallo\n\n\nschau dir das an:\n\n',
    );
  });

  it('REQ-002: the preview is the start of the prompt on one line', () => {
    expect(savedPromptPreview('\n\n  Plane drei\n vegetarische   Abende\n')).toBe(
      'Plane drei vegetarische Abende',
    );
    expect(savedPromptPreview('x'.repeat(8000)).length).toBeLessThan(200);
  });
});
