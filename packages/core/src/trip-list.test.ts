import { describe, expect, it } from 'vitest';

import { enrico, nadja, trip } from './test-fixtures';
import {
  parseTripPeriods,
  toggleTripPeriod,
  tripDateTile,
  tripListSections,
  tripPeriodChecked,
  tripPeriodLabel,
  tripPeriodsParam,
  tripPeriodTree,
  tripRowDetail,
  tripYearState,
  toggleTripYear,
} from './trip-list';
import { tripStripes } from './trips';

const members = [enrico, nadja];
const today = '2026-11-23';
const mallorca = trip('mallorca', [enrico.id, nadja.id], '2026-12-12', '2026-12-19', 'Mallorca');
const hamburg = trip('hamburg', [enrico.id], '2027-01-04', '2027-01-06', 'Hamburg');
const berlin = trip('berlin', [nadja.id], '2026-10-01', '2026-10-03', 'Berlin');
const silvester = trip('silvester', [nadja.id], '2026-12-28', '2027-01-04', 'Silvester');
const stripes = tripStripes([hamburg, berlin, mallorca], members);

const titles = (sections: ReturnType<typeof tripListSections>) =>
  sections.map((section) => ({
    title: section.title,
    months: section.months.map((month) => [
      month.title,
      ...month.stripes.map((stripe) => stripe.note),
    ]),
  }));

describe('"Reisen" by month (spec 0030, REQ-003)', () => {
  it('AC-007: "Kommend" with its months first, then "Vergangen"', () => {
    expect(titles(tripListSections(stripes, today, []))).toEqual([
      {
        title: 'Kommend',
        months: [
          ['Dezember 2026', 'Mallorca'],
          ['Januar 2027', 'Hamburg'],
        ],
      },
      { title: 'Vergangen', months: [['Oktober 2026', 'Berlin']] },
    ]);
  });

  it('review 03.12., finding 45: a trip of one day today stands under "Aktuell", first', () => {
    const heute = trip('heute', [enrico.id], today, today, 'Heute');
    expect(titles(tripListSections(tripStripes([heute, mallorca], members), today, []))).toEqual([
      { title: 'Aktuell', months: [['November 2026', 'Heute']] },
      { title: 'Kommend', months: [['Dezember 2026', 'Mallorca']] },
    ]);
  });

  it('AC-007: past months newest first, a running trip is current (review 03.12., finding 45)', () => {
    const running = trip('jetzt', [enrico.id], '2026-11-20', '2026-11-25', 'Jetzt');
    const old = trip('alt', [enrico.id], '2026-03-01', '2026-03-02', 'Alt');
    const sections = tripListSections(tripStripes([berlin, old, running], members), today, []);
    expect(titles(sections)).toEqual([
      { title: 'Aktuell', months: [['November 2026', 'Jetzt']] },
      {
        title: 'Vergangen',
        months: [
          ['Oktober 2026', 'Berlin'],
          ['März 2026', 'Alt'],
        ],
      },
    ]);
  });

  it('AC-008: a month or a year filters by the start', () => {
    expect(titles(tripListSections(stripes, today, ['2026-12']))).toEqual([
      { title: 'Kommend', months: [['Dezember 2026', 'Mallorca']] },
    ]);
    expect(titles(tripListSections(stripes, today, ['2026']))).toEqual([
      { title: 'Kommend', months: [['Dezember 2026', 'Mallorca']] },
      { title: 'Vergangen', months: [['Oktober 2026', 'Berlin']] },
    ]);
  });

  it('AC-009: a trip across the turn of the year belongs to the month it starts', () => {
    const all = tripStripes([silvester], members);
    expect(titles(tripListSections(all, today, []))).toEqual([
      { title: 'Kommend', months: [['Dezember 2026', 'Silvester']] },
    ]);
    expect(tripListSections(all, today, ['2027-01'])).toEqual([]);
    expect(tripListSections(all, today, ['2027'])).toEqual([]);
    expect(tripPeriodTree(all)).toEqual([
      { value: '2026', label: '2026', months: [{ value: '2026-12', label: 'Dezember' }] },
    ]);
  });

  it('AC-010: an unknown or invalid period', () => {
    expect(tripListSections(stripes, today, ['2030'])).toEqual([]);
    expect(parseTripPeriods('2026')).toEqual(['2026']);
    expect(parseTripPeriods('2026-12')).toEqual(['2026-12']);
    expect(parseTripPeriods('abc')).toEqual([]);
    expect(parseTripPeriods('2026-13')).toEqual([]);
    expect(parseTripPeriods(undefined)).toEqual([]);
  });

  it('AC-011: the date tile and the detail line of a row', () => {
    expect(tripDateTile('2026-12-12')).toEqual({ weekday: 'SA', day: '12' });
    const [stripe] = tripStripes([mallorca], members);
    expect(stripe && tripRowDetail(stripe, 'Ganzer Haushalt')).toBe(
      '12.–19. Dez · 8 Tage · Ganzer Haushalt',
    );
    const [one] = tripStripes([trip('x', [enrico.id], '2026-12-12', '2026-12-12')], members);
    expect(one && tripRowDetail(one, 'Enrico')).toBe('12. Dez · 1 Tag · Enrico');
  });
});

describe('"Zeitraum" as a tree with several choices (spec 0100, REQ-001)', () => {
  const sommer25 = trip('sommer25', [enrico.id], '2025-07-10', '2025-07-20', 'Sommer 2025');
  const maerz = trip('maerz', [enrico.id], '2026-03-05', '2026-03-08', 'März');
  const maerz2 = trip('maerz2', [nadja.id], '2026-03-20', '2026-03-22', 'März 2');
  const sommer26 = trip('sommer26', [enrico.id], '2026-08-01', '2026-08-14', 'Sommer 2026');
  const all = tripStripes([sommer25, maerz, maerz2, sommer26], members);
  const notes = (periods: string[]) =>
    tripListSections(all, today, periods).flatMap((section) =>
      section.months.flatMap((month) => month.stripes.map((stripe) => stripe.note)),
    );

  it('AC-001: the years with trips, newest first, each with only its months with trips', () => {
    expect(tripPeriodTree(all)).toEqual([
      {
        value: '2026',
        label: '2026',
        months: [
          { value: '2026-08', label: 'August' },
          { value: '2026-03', label: 'März' },
        ],
      },
      { value: '2025', label: '2025', months: [{ value: '2025-07', label: 'Juli' }] },
    ]);
    expect(tripPeriodTree([])).toEqual([]);
  });

  it('AC-002: several years show the trips of all of them', () => {
    expect(notes(['2025', '2026'])).toEqual(['Sommer 2026', 'März 2', 'März', 'Sommer 2025']);
    expect(notes(['2025'])).toEqual(['Sommer 2025']);
    expect(notes([])).toHaveLength(4);
  });

  it('AC-003: a month of a year shows only the trips starting in it', () => {
    expect(notes(['2026-03'])).toEqual(['März 2', 'März']);
    expect(notes(['2025', '2026-08'])).toEqual(['Sommer 2026', 'Sommer 2025']);
  });

  it('AC-002 / AC-003: the button says what is chosen', () => {
    expect(tripPeriodLabel([])).toBe('Alle Zeiträume');
    expect(tripPeriodLabel(['2026'])).toBe('2026');
    expect(tripPeriodLabel(['2025', '2026'])).toBe('2025, 2026');
    expect(tripPeriodLabel(['2026-03'])).toBe('März 2026');
    expect(tripPeriodLabel(['2024', '2025', '2026-03'])).toBe('3 Zeiträume');
  });

  it('AC-020: a mixed choice reads "Dez 2026 · ganz 2027", chronologically', () => {
    expect(tripPeriodLabel(['2026-12', '2027'])).toBe('Dez 2026 · ganz 2027');
    expect(tripPeriodLabel(['2027', '2026-12'])).toBe('Dez 2026 · ganz 2027');
    expect(tripPeriodLabel(['2025', '2026-03'])).toBe('ganz 2025 · Mär 2026');
    expect(tripPeriodLabel(['2026-03', '2027'])).toBe('Mär 2026 · ganz 2027');
    expect(tripPeriodLabel(['2024', '2025', '2026-03'])).toBe('3 Zeiträume');
  });

  it('AC-002: choosing and unchoosing years and months', () => {
    expect(toggleTripPeriod([], '2026')).toEqual(['2026']);
    expect(toggleTripPeriod(['2026'], '2025')).toEqual(['2025', '2026']);
    expect(toggleTripPeriod(['2025', '2026'], '2026')).toEqual(['2025']);
    expect(toggleTripPeriod([], '2026-03')).toEqual(['2026-03']);
    expect(toggleTripPeriod(['2026-03'], '2026-08')).toEqual(['2026-03', '2026-08']);
    expect(toggleTripPeriod(['2026-03', '2026-08'], '2026-03')).toEqual(['2026-08']);
  });

  it('AC-004: a chosen year includes its months; a month tapped in it is then the only choice', () => {
    expect(tripPeriodChecked(['2026'], '2026')).toBe(true);
    expect(tripPeriodChecked(['2026'], '2026-03')).toBe(true);
    expect(tripPeriodChecked(['2026'], '2025-07')).toBe(false);
    expect(tripPeriodChecked(['2026-03'], '2026')).toBe(false);
    expect(toggleTripPeriod(['2026'], '2026-03')).toEqual(['2026-03']);
    expect(toggleTripPeriod(['2025', '2026'], '2026-03')).toEqual(['2025', '2026-03']);
    // Choosing the whole year takes in the months chosen in it.
    expect(toggleTripPeriod(['2026-03', '2025-07'], '2026')).toEqual(['2025-07', '2026']);
  });

  it('AC-007: a year reads all (ticked), some (filled, no tick) or none of its months', () => {
    const year = {
      value: '2026',
      label: '2026',
      months: [
        { value: '2026-12', label: 'Dezember' },
        { value: '2026-03', label: 'März' },
      ],
    };
    expect(tripYearState(['2026'], year)).toBe('all');
    expect(tripYearState(['2026-03', '2026-12'], year)).toBe('all');
    expect(tripYearState(['2026-12'], year)).toBe('some');
    expect(tripYearState(['2025'], year)).toBe('none');
    // Some → the whole year; all its months → none of them.
    expect(toggleTripYear(['2026-12', '2025'], year)).toEqual(['2025', '2026']);
    expect(toggleTripYear(['2026-03', '2026-12'], year)).toEqual([]);
    expect(toggleTripYear(['2026'], year)).toEqual([]);
    expect(toggleTripYear([], year)).toEqual(['2026']);
  });

  it('AC-005: the address holds a list; invalid parts are dropped, the order is fixed', () => {
    expect(parseTripPeriods('2026,xyz')).toEqual(['2026']);
    expect(parseTripPeriods('2026-03,2025,2025')).toEqual(['2025', '2026-03']);
    expect(parseTripPeriods('2026,2026-03')).toEqual(['2026']);
    expect(parseTripPeriods('xyz,')).toEqual([]);
    expect(tripPeriodsParam(['2025', '2026-03'])).toBe('2025,2026-03');
    expect(tripPeriodsParam([])).toBeUndefined();
  });

  it('AC-005 (Entscheidung 3): the old address with one month still counts', () => {
    expect(parseTripPeriods('2026-12')).toEqual(['2026-12']);
    expect(tripPeriodLabel(parseTripPeriods('2026-12'))).toBe('Dezember 2026');
  });

  it('AC-006: a choice without trips gives no section', () => {
    expect(tripListSections(all, today, ['2024'])).toEqual([]);
    expect(tripListSections(all, today, ['2026-01', '2025-01'])).toEqual([]);
  });
});
