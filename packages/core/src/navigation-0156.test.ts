import { describe, expect, it } from 'vitest';

import { highlightedTab } from './place';
import { sectionOfPath, type Origin } from './url-params';

// Spec 0156, REQ-005 (R-24, R-35): the bar marks where one is.

const SPORT_KEYS: Record<string, Origin> = {
  index: 'sport',
  trainings: 'trainings',
  fortschritt: 'fortschritt',
  kalender: 'sportkalender',
  uebungen: 'katalog',
};
const TABS = ['index', 'trainings', 'kalender', 'fortschritt'];
const KEEP: Partial<Record<Origin, string>> = { katalog: 'fortschritt' };

describe('Sport navigation (spec 0156)', () => {
  it('AC-010: the circuit timer and „Im Studio“ belong to no section of the bar', () => {
    expect(sectionOfPath('/sport/timer')).toBe('verwalten');
    expect(sectionOfPath('/sport/studio')).toBe('verwalten');
    // The other pages below /sport stay „Heute“'s.
    expect(sectionOfPath('/sport/training')).toBe('sport');
  });

  it('a section with its own tab marks it', () => {
    expect(
      highlightedTab({ section: 'trainings', keyOf: SPORT_KEYS, tabs: TABS, keep: KEEP, last: '' }),
    ).toBe('trainings');
  });

  it('AC-011: a section without a tab keeps the tab marked before', () => {
    expect(
      highlightedTab({
        section: 'katalog',
        keyOf: SPORT_KEYS,
        tabs: TABS,
        keep: KEEP,
        last: 'fortschritt',
      }),
    ).toBe('fortschritt');
    expect(
      highlightedTab({
        section: 'katalog',
        keyOf: SPORT_KEYS,
        tabs: TABS,
        keep: KEEP,
        last: 'index',
      }),
    ).toBe('index');
  });

  it('AC-012: without a tab before, it marks its home tab', () => {
    expect(
      highlightedTab({ section: 'katalog', keyOf: SPORT_KEYS, tabs: TABS, keep: KEEP, last: '' }),
    ).toBe('fortschritt');
    expect(
      highlightedTab({
        section: 'katalog',
        keyOf: SPORT_KEYS,
        tabs: TABS,
        keep: KEEP,
        last: 'starten',
      }),
    ).toBe('fortschritt');
  });

  it('AC-010: a section outside the bar and not kept marks nothing', () => {
    expect(
      highlightedTab({
        section: 'verwalten',
        keyOf: SPORT_KEYS,
        tabs: TABS,
        keep: KEEP,
        last: 'index',
      }),
    ).toBe('');
    expect(
      highlightedTab({ section: undefined, keyOf: SPORT_KEYS, tabs: TABS, last: 'index' }),
    ).toBe('');
    // Without `keep` (Zuhause, the sidebar) a section outside the bar marks nothing either.
    expect(
      highlightedTab({ section: 'katalog', keyOf: SPORT_KEYS, tabs: TABS, last: 'fortschritt' }),
    ).toBe('');
  });
});
