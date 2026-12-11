import { describe, expect, it } from 'vitest';

import { listViewOf, opensQuickView, parseListViews } from './list-views';

describe('list views (spec 0038, REQ-001)', () => {
  it('defaults: recipes as tiles, restaurants and activities as a list', () => {
    expect(listViewOf({}, 'recipes')).toBe('tiles');
    expect(listViewOf({}, 'restaurants')).toBe('list');
    expect(listViewOf({}, 'activities')).toBe('list');
  });

  it('AC-004: the stored choice of one area survives a restart, the others stay unchanged', () => {
    const stored = parseListViews(JSON.parse(JSON.stringify({ recipes: 'list' })));
    expect(listViewOf(stored, 'recipes')).toBe('list');
    expect(listViewOf(stored, 'restaurants')).toBe('list');
    expect(listViewOf(stored, 'activities')).toBe('list');
  });

  it('spec 0069, AC-070: the cards of the agent are tiles until "Liste" is chosen on the device', () => {
    expect(listViewOf({}, 'agent')).toBe('tiles');
    expect(listViewOf(parseListViews({ agent: 'list' }), 'agent')).toBe('list');
  });

  it('spec 0152, AC-022 (replaces 0145, AC-001): Geräte show the list until "Kacheln" is chosen', () => {
    expect(listViewOf({}, 'equipment')).toBe('list');
  });

  it('spec 0145, AC-004: "Liste" for Geräte survives a restart, the other areas keep theirs', () => {
    const stored = parseListViews(
      JSON.parse(JSON.stringify({ equipment: 'list', recipes: 'list' })),
    );
    expect(listViewOf(stored, 'equipment')).toBe('list');
    expect(listViewOf(stored, 'recipes')).toBe('list');
    expect(listViewOf(stored, 'restaurants')).toBe('list');
    expect(listViewOf(stored, 'activities')).toBe('list');
    expect(listViewOf(parseListViews({ recipes: 'list' }), 'equipment')).toBe('list');
  });

  it('spec 0145, AC-005: an unknown stored view for Geräte falls back to the default (list)', () => {
    expect(listViewOf(parseListViews({ equipment: 'tabelle' }), 'equipment')).toBe('list');
  });

  it('drops what is not a view (stored values are untrusted)', () => {
    expect(parseListViews({ recipes: 'table', restaurants: 3, activities: 'tiles' })).toEqual({
      activities: 'tiles',
    });
    expect(parseListViews(null)).toEqual({});
    expect(parseListViews('list')).toEqual({});
  });

  it('AC-001: desktop and "Liste" open beside the list in the quick view', () => {
    expect(opensQuickView('list', true, false)).toBe(true);
  });

  it('AC-002: "Kacheln" open the own page, also on wide screens', () => {
    expect(opensQuickView('tiles', true, false)).toBe(false);
  });

  it('AC-003: phones always open the own page, also with "Liste"', () => {
    expect(opensQuickView('list', false, true)).toBe(false);
    expect(opensQuickView('tiles', false, true)).toBe(false);
  });

  it('AC-007 (0076): while something is open beside them, "Kacheln" open there too', () => {
    expect(opensQuickView('tiles', true, true)).toBe(true);
  });
});
