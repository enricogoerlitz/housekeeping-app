// Spec 0070, REQ-004: filter words in the desktop search ("küche:deu"), like GitHub and Google.
import { describe, expect, it } from 'vitest';

import { EMPTY_ACTIVITY_LIST_FILTER } from './activities';
import {
  activityFilterWords,
  applyActivityFilterWord,
  applyRecipeFilterWord,
  applyRestaurantFilterWord,
  filterWordSuggestions,
  recipeFilterWords,
  restaurantFilterWords,
  searchTextOf,
  type FilterWord,
} from './filter-words';
import { EMPTY_RECIPE_LIST_FILTER } from './recipe-list';
import { EMPTY_RESTAURANT_LIST_FILTER } from './restaurant-list';

const words: FilterWord[] = [
  {
    word: 'küche',
    label: 'Küche',
    values: [
      { value: 'deutsch', label: 'Deutsch' },
      { value: 'italienisch', label: 'Italienisch' },
      { value: 'indisch', label: 'Indisch' },
    ],
  },
  {
    word: 'ist',
    label: 'Ist',
    values: [
      { value: 'favorit', label: 'Favorit' },
      { value: 'auswahl', label: 'In der Auswahl' },
    ],
  },
];

describe('filterWordSuggestions', () => {
  it('AC-039: a started word suggests the word with its colon, umlauts either way', () => {
    expect(filterWordSuggestions('Curry kü', words)).toEqual([
      { kind: 'word', label: 'küche:', hint: 'Küche', query: 'Curry küche:' },
    ]);
    expect(filterWordSuggestions('kue', words).map((s) => s.label)).toEqual(['küche:']);
  });

  it('AC-004: "küche:deu" suggests "Küche: Deutsch"; picking it takes the word out of the text', () => {
    expect(filterWordSuggestions('Curry küche:deu', words)).toEqual([
      {
        kind: 'value',
        word: 'küche',
        value: 'deutsch',
        label: 'Küche: Deutsch',
        query: 'Curry',
      },
    ]);
  });

  it('AC-039: right after the colon every value shows, matching anywhere in the label', () => {
    expect(filterWordSuggestions('küche:', words).map((s) => s.label)).toEqual([
      'Küche: Deutsch',
      'Küche: Italienisch',
      'Küche: Indisch',
    ]);
    expect(filterWordSuggestions('ist:wahl', words).map((s) => s.label)).toEqual([
      'Ist: In der Auswahl',
    ]);
  });

  it('AC-039: one letter, plain words and unknown words suggest nothing', () => {
    expect(filterWordSuggestions('k', words)).toEqual([]);
    expect(filterWordSuggestions('Curry ', words)).toEqual([]);
    expect(filterWordSuggestions('Curry', words)).toEqual([]);
    expect(filterWordSuggestions('farbe:rot', words)).toEqual([]);
  });
});

describe('searchTextOf', () => {
  it('AC-039: a known filter word does not search as text; unknown ones do', () => {
    expect(searchTextOf('Curry küche:deu', words)).toBe('Curry');
    expect(searchTextOf('küche:', words)).toBe('');
    expect(searchTextOf('farbe:rot Curry', words)).toBe('farbe:rot Curry');
  });
});

describe('filter words per list (spec 0070, AC-039)', () => {
  const cuisines = [{ key: 'deutsch', label: 'Deutsch', count: 2 }];
  const tags = [{ key: 'ofen', label: 'ofen', count: 3 }];

  it('AC-039: recipes know "küche", "gang", "zeit", "ernährung", "art", "schlagwort", "ist", "bewertung"', () => {
    const words = recipeFilterWords(cuisines, tags);
    expect(words.map((word) => word.word)).toEqual([
      'ist',
      'küche',
      'gang',
      'zeit',
      'ernährung',
      'art',
      'schlagwort',
      'bewertung',
    ]);
    let filter = applyRecipeFilterWord(EMPTY_RECIPE_LIST_FILTER, 'küche', 'deutsch');
    filter = applyRecipeFilterWord(filter, 'gang', 'main');
    filter = applyRecipeFilterWord(filter, 'zeit', '30');
    filter = applyRecipeFilterWord(filter, 'ist', 'auswahl');
    filter = applyRecipeFilterWord(filter, 'bewertung', '4.5');
    expect(filter).toMatchObject({
      cuisines: ['deutsch'],
      courses: ['main'],
      maxMinutes: 30,
      selection: true,
      minRating: 4.5,
    });
    // A value already set is not added twice.
    expect(applyRecipeFilterWord(filter, 'küche', 'deutsch').cuisines).toEqual(['deutsch']);
  });

  it('AC-039: restaurants know "küche", "preis", "schlagwort"; activities "art" with "ohne"', () => {
    expect(restaurantFilterWords(cuisines, tags).map((word) => word.word)).toEqual([
      'ist',
      'küche',
      'preis',
      'schlagwort',
      'bewertung',
    ]);
    const restaurant = applyRestaurantFilterWord(EMPTY_RESTAURANT_LIST_FILTER, 'preis', '2');
    expect(restaurant.priceLevels).toEqual([2]);
    const kinds = [{ id: 'kind-sport', name: 'Sport', icon: 'dumbbell' as const }];
    const art = activityFilterWords(kinds).find((word) => word.word === 'art');
    expect(art?.values.map((value) => value.label)).toEqual(['Sport', 'ohne Art']);
    expect(applyActivityFilterWord(EMPTY_ACTIVITY_LIST_FILTER, 'art', 'none').kind).toBe('none');
    expect(applyActivityFilterWord(EMPTY_ACTIVITY_LIST_FILTER, 'ist', 'favorit').favorites).toBe(
      true,
    );
  });
});

describe('counts in the suggestions (spec 0070, AC-052)', () => {
  it('AC-052: "küche:" shows each cuisine with how many have it, "Küche: Italienisch (8)"', () => {
    const words = recipeFilterWords(
      [
        { key: 'italienisch', label: 'Italienisch', count: 8 },
        { key: 'deutsch', label: 'Deutsch', count: 3 },
      ],
      [{ key: 'ofen', label: 'ofen', count: 2 }],
    );
    expect(filterWordSuggestions('küche:', words).map((s) => s.label)).toEqual([
      'Küche: Italienisch (8)',
      'Küche: Deutsch (3)',
    ]);
    expect(filterWordSuggestions('schlagwort:', words).map((s) => s.label)).toEqual([
      'Schlagwort: ofen (2)',
    ]);
    // Words without counts stay as they are.
    expect(filterWordSuggestions('gang:haupt', words).map((s) => s.label)).toEqual([
      'Gang: Hauptgericht',
    ]);
  });

  it('AC-052: activity kinds show their count; "ohne Art" too', () => {
    const kinds = [{ id: 'kind-sport', name: 'Sport', icon: 'dumbbell' as const }];
    const words = activityFilterWords(kinds, { 'kind-sport': 2, none: 1 });
    expect(filterWordSuggestions('art:', words).map((s) => s.label)).toEqual([
      'Art: Sport (2)',
      'Art: ohne Art (1)',
    ]);
  });
});
