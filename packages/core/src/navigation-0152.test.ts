import { describe, expect, it } from 'vitest';

import { equipmentListView, parseListViews } from './list-views';
import { notificationTargetHref } from './notifications';
import { ORIGINS, readPageParams, SECTION_START, sectionOfPath } from './url-params';

// Spec 0152: Sport's navigation after the review — Fortschritt and Übungen with tabs, settings
// without a mark, the old addresses gone as sections.

describe('Sport navigation (spec 0152)', () => {
  it('AC-003: Sport\'s settings highlight no tab, like Zuhause\'s ("verwalten")', () => {
    expect(sectionOfPath('/sport/einstellungen')).toBe('verwalten');
    expect(sectionOfPath('/einstellungen')).toBe('verwalten');
  });

  it('REQ-002, REQ-004: „Körper“ and „Ziele“ are no sections any more, only tabs of „Fortschritt“', () => {
    expect(ORIGINS).not.toContain('koerper');
    expect(ORIGINS).not.toContain('ziele');
    expect(sectionOfPath('/sport/koerper')).toBe('sport');
  });

  it('AC-007: the tab of „Fortschritt“; an unknown one and the default leave the address', () => {
    expect(readPageParams('fortschritt', { reiter: 'koerper' }).values.reiter).toBe('koerper');
    expect(readPageParams('fortschritt', { reiter: 'ziele' }).values.reiter).toBe('ziele');
    expect(readPageParams('fortschritt', { reiter: 'quatsch' })).toEqual({
      values: {},
      invalid: ['reiter'],
    });
    expect(readPageParams('fortschritt', { reiter: 'uebungen' }).invalid).toEqual(['reiter']);
  });

  it('0233 AC-003: the Sportart of „Fortschritt“, also one of a newer version', () => {
    const read = (sportart: string) => readPageParams('fortschritt', { sportart });
    expect(read('running').values.sportart).toBe('running');
    expect(read('table_tennis').invalid).toEqual([]);
    expect(read('<script>').invalid).toEqual(['sportart']);
  });

  it('AC-010: the tab „Geräte“ of „Übungen“', () => {
    expect(readPageParams('uebungen', { reiter: 'geraete' }).values.reiter).toBe('geraete');
    expect(readPageParams('uebungen', { reiter: 'kacheln' }).invalid).toEqual(['reiter']);
  });

  it("REQ-005: an exercise's page belongs to „Übungen“ and needs a uuid", () => {
    expect(SECTION_START.katalog).toBe('/sport/uebungen');
    expect(sectionOfPath('/sport/uebungen/00000000-0000-4000-8000-000000000001')).toBe('katalog');
    expect(readPageParams('uebung', { id: 'abc' }).invalid).toEqual(['id']);
  });

  it('REQ-006: the settings section „Erinnerung“ instead of „Körper“', () => {
    expect(readPageParams('einstellungen', { abschnitt: 'erinnerung' }).values.abschnitt).toBe(
      'erinnerung',
    );
    expect(readPageParams('einstellungen', { abschnitt: 'koerper' }).invalid).toEqual([
      'abschnitt',
    ]);
  });

  it('AC-012: the bell opens the tabs of „Fortschritt“', () => {
    expect(notificationTargetHref({ screen: 'weight' })).toBe('/sport/fortschritt?reiter=koerper');
    expect(notificationTargetHref({ screen: 'goals' })).toBe('/sport/fortschritt?reiter=ziele');
  });

  it('AC-022: Geräte as a list until a device has a photo; tiles only then', () => {
    expect(equipmentListView({}, false)).toBe('list');
    expect(equipmentListView({}, true)).toBe('list');
    expect(equipmentListView(parseListViews({ equipment: 'tiles' }), false)).toBe('list');
    expect(equipmentListView(parseListViews({ equipment: 'tiles' }), true)).toBe('tiles');
  });
});
