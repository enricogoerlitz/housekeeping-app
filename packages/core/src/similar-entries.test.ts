import { describe, expect, it } from 'vitest';

import { similarEntries } from './similar-entries';

const names = (...titles: string[]) => titles.map((name, index) => ({ id: `id-${index}`, name }));
const hits = (name: string, existing: { id: string; name: string; websiteUrl?: string }[]) =>
  similarEntries({ name }, existing).map((hit) => hit.name);

// Spec 0076, REQ-008 and decision 1.
describe('similarEntries', () => {
  it('AC-012: case, umlauts, hyphens and spaces do not make another name', () => {
    const existing = names('Gemüselasagne');
    expect(similarEntries({ name: 'Gemüse-Lasagne' }, existing)).toEqual([
      { id: 'id-0', name: 'Gemüselasagne', reason: 'same' },
    ]);
    expect(hits('gemuese lasagne!', existing)).toEqual(['Gemüselasagne']);
    expect(hits('GEMÜSELASAGNE', existing)).toEqual(['Gemüselasagne']);
  });

  it('AC-012: a name that contains the other one as whole words is similar', () => {
    expect(similarEntries({ name: 'Peter Pane' }, names('Peter Pane Mitte'))).toEqual([
      { id: 'id-0', name: 'Peter Pane Mitte', reason: 'similar' },
    ]);
    expect(hits('Lasagne mit Spinat', names('Lasagne'))).toEqual(['Lasagne']);
    // Not inside a word and not torn apart.
    expect(hits('Reis', names('Eis', 'Milchreis'))).toEqual([]);
    expect(hits('Pane Mitte', names('Pane Restaurant Mitte'))).toEqual([]);
  });

  it('AC-012: up to two other characters from eight characters on', () => {
    expect(hits('Spagetti Bolognese', names('Spaghetti Bolognesse'))).toEqual([
      'Spaghetti Bolognesse',
    ]);
    expect(hits('Kartoffel', names('Kartofel'))).toEqual(['Kartofel']);
    expect(hits('Tofu', names('Tafu'))).toEqual([]);
    expect(hits('Apfelkuchen', names('Pflaumenkuchen'))).toEqual([]);
  });

  it('AC-013: the same website is named as such, however the address is written', () => {
    const existing = [
      { id: 'mitte', name: 'Peter Pane Mitte', websiteUrl: 'https://www.peterpane.de/mitte' },
      { id: 'other', name: 'Vapiano', websiteUrl: 'https://vapiano.de' },
    ];
    expect(
      similarEntries({ name: 'Peter Pane Steglitz', websiteUrl: 'http://PeterPane.de' }, existing),
    ).toEqual([{ id: 'mitte', name: 'Peter Pane Mitte', reason: 'website' }]);
  });

  it('AC-013: two pages on Instagram are not the same website, the same page is', () => {
    const existing = [
      { id: 'a', name: 'Enzo', websiteUrl: 'https://www.instagram.com/trattoria_enzo/' },
    ];
    expect(
      similarEntries({ name: 'Saigon', websiteUrl: 'https://instagram.com/saigon' }, existing),
    ).toEqual([]);
    expect(
      similarEntries(
        { name: 'Saigon', websiteUrl: 'https://instagram.com/trattoria_enzo?hl=de' },
        existing,
      ).map((hit) => hit.reason),
    ).toEqual(['website']);
  });

  it('AC-014: nothing similar, an empty name or only punctuation finds nothing', () => {
    expect(hits('Kürbissuppe', names('Lasagne', 'Pizza'))).toEqual([]);
    expect(hits('  ', names('Lasagne'))).toEqual([]);
    expect(hits('!?', names('…'))).toEqual([]);
  });

  it('decision 1: at most five, the closest first', () => {
    const existing = [
      { id: 'web', name: 'Anders', websiteUrl: 'https://pizza.de' },
      ...names('Pizza Salami', 'Pizza Funghi', 'Pizza Tonno', 'Pizza Hawaii', 'Pizza Speciale'),
      { id: 'same', name: 'PIZZA' },
    ];
    const found = similarEntries({ name: 'Pizza', websiteUrl: 'https://pizza.de' }, existing);
    expect(found).toHaveLength(5);
    expect(found[0]).toEqual({ id: 'same', name: 'PIZZA', reason: 'same' });
    expect(found.slice(1).every((hit) => hit.reason === 'similar')).toBe(true);
  });
});
