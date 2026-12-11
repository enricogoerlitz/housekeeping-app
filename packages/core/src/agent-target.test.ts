import { describe, expect, it } from 'vitest';

import { findTarget, matchMember, matchTarget } from './agent-target';

const rows = [
  { id: 'a1', name: 'DB Fahrt' },
  { id: 'a2', name: 'Bouldern' },
  { id: 'r1', name: 'Mango-Curry' },
  { id: 'r2', name: 'Grünes Thai-Curry' },
  { id: 'r3', name: 'Kichererbsen-Curry' },
  { id: 'c1', name: 'Bad putzen' },
];
const nameOf = (row: { name: string }) => row.name;

describe('agent targets (spec 0113)', () => {
  it('AC-004: finds a row like the app – by id first, then by the exact name', () => {
    expect(findTarget(rows, { id: 'a2', name: 'DB Fahrt' }, nameOf)?.id).toBe('a2');
    expect(findTarget(rows, { id: 'gone', name: ' db  fahrt ' }, nameOf)?.id).toBe('a1');
    expect(findTarget(rows, { name: 'gruenes thai-curry' }, nameOf)?.id).toBe('r2');
    expect(findTarget(rows, { name: 'Curry' }, nameOf)).toBeUndefined();
  });

  it('AC-004: an exact hit is linked, with the name as the household writes it', () => {
    expect(matchTarget(rows, { name: 'db fahrt' })).toEqual({
      status: 'linked',
      id: 'a1',
      name: 'DB Fahrt',
    });
    expect(matchTarget(rows, { id: 'r1', name: 'anything' })).toEqual({
      status: 'linked',
      id: 'r1',
      name: 'Mango-Curry',
    });
  });

  it('AC-005: several near names are ambiguous, with the candidates', () => {
    expect(matchTarget(rows, { name: 'Curry' })).toEqual({
      status: 'ambiguous',
      candidates: ['Mango-Curry', 'Grünes Thai-Curry', 'Kichererbsen-Curry'],
    });
    // Two rows with the same name: the app would take the first; the model hears both.
    expect(
      matchTarget(
        [
          { id: 'x1', name: 'Lasagne' },
          { id: 'x2', name: 'lasagne' },
        ],
        { name: 'Lasagne' },
      ),
    ).toEqual({ status: 'ambiguous', candidates: ['Lasagne', 'lasagne'] });
  });

  it('AC-006: no exact hit is new; one near name is named as similar', () => {
    expect(matchTarget(rows, { name: 'DB Hinfahrt Berlin → Cloppenburg' })).toEqual({
      status: 'new',
      similar: ['DB Fahrt'],
    });
    expect(matchTarget(rows, { name: 'Bad geputzt' })).toEqual({
      status: 'new',
      similar: ['Bad putzen'],
    });
    expect(matchTarget(rows, { name: 'Kino' })).toEqual({ status: 'new', similar: [] });
    // Filler words alone make nothing similar.
    expect(matchTarget([{ id: 'z', name: 'Essen mit Oma' }], { name: 'Kino mit Nadja' })).toEqual({
      status: 'new',
      similar: [],
    });
  });
});

describe('members by name (spec 0123, REQ-003; spec 0103, REQ-004)', () => {
  const members = [
    { id: 'm1', name: 'Enrico Goerlitz' },
    { id: 'm2', name: 'Beispiel-Nadja' },
    { id: 'm3', name: 'Nadja' },
    { id: 'm4', name: 'Paul Muster' },
    { id: 'm5', name: 'Paul Beispiel' },
  ];
  it('AC-011: the exact name, else the only one of that first name, else all words', () => {
    expect(matchMember(members, 'nadja')).toEqual({ status: 'linked', id: 'm3', name: 'Nadja' });
    expect(matchMember(members, 'Enrico')).toEqual({
      status: 'linked',
      id: 'm1',
      name: 'Enrico Goerlitz',
    });
    expect(matchMember(members, 'Muster')).toEqual({
      status: 'linked',
      id: 'm4',
      name: 'Paul Muster',
    });
  });
  it('AC-011: two of that first name are ambiguous, an unknown name is new', () => {
    expect(matchMember(members, 'Paul')).toEqual({
      status: 'ambiguous',
      candidates: ['Paul Muster', 'Paul Beispiel'],
    });
    expect(matchMember(members, 'Paula')).toEqual({ status: 'new', similar: [] });
  });
});
