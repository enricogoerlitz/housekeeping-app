import { describe, expect, it } from 'vitest';

import {
  accountDeletionConfirmed,
  accountDeletionPlan,
  accountDeletionPrompt,
  sameAccountDeletionPlan,
} from './account-deletion';

const households = [
  { id: 'wg', name: 'WG Köln' },
  { id: 'home', name: 'Enrico & Nadja' },
  { id: 'bonn', name: 'WG Bonn' },
];
const members = [
  { householdId: 'home', profileId: 'enrico' },
  { householdId: 'home', profileId: 'nadja' },
  { householdId: 'wg', profileId: 'nadja' },
];
const invitations = [
  { householdId: 'wg', email: 'tom@example.com' },
  { householdId: 'home', email: 'lisa@example.com' },
  { householdId: 'bonn', email: 'nadja@example.com' },
];
const plan = (from: Partial<Parameters<typeof accountDeletionPlan>[0]> = {}) =>
  accountDeletionPlan({ userId: 'nadja', members, households, invitations, ...from });

describe('Konto löschen: what happens to the households (spec 0222)', () => {
  it('AC-003: with others she leaves, alone it is deleted; one she is only invited to is neither', () => {
    expect(plan()).toEqual({
      leave: [{ id: 'home', name: 'Enrico & Nadja' }],
      remove: [{ id: 'wg', name: 'WG Köln' }],
      lapsing: ['tom@example.com'],
    });
  });

  it('AC-003: without a household there is nothing to leave or delete', () => {
    expect(plan({ members: [] })).toEqual({ leave: [], remove: [], lapsing: [] });
  });

  it('AC-006: a household that lost its other member is another plan, a new name is not', () => {
    const alone = plan({ members: members.filter((row) => row.profileId !== 'enrico') });
    expect(alone.remove.map((household) => household.id)).toEqual(['home', 'wg']);
    expect(sameAccountDeletionPlan(plan(), alone)).toBe(false);
    const renamed = plan({
      households: households.map((row) => (row.id === 'wg' ? { ...row, name: 'WG' } : row)),
    });
    expect(sameAccountDeletionPlan(plan(), renamed)).toBe(true);
    expect(sameAccountDeletionPlan(plan(), plan({ members: members.slice(0, 2) }))).toBe(false);
  });
});

const EARLIER =
  'Hast du früher schon einen Haushalt verlassen, bleibt dort alles von damals ohne deinen Namen stehen, auch Trainings, Körperdaten und KI-Chats.';

describe('Konto löschen: the question (spec 0222)', () => {
  it('AC-003: names the households, the own data, Sport and that it is final', () => {
    expect(accountDeletionPrompt(plan(), 0)).toEqual([
      'Du verlässt „Enrico & Nadja“. Was ihr dort teilt, bleibt für die anderen, ohne deinen Namen.',
      '„WG Köln“ wird ganz gelöscht, mit Rezepten, Kalender, Listen und allen Fotos: Du bist dort das einzige Mitglied. Die Einladung an tom@example.com verfällt.',
      'Gelöscht werden auch dein Profil und aus diesen Haushalten deine Bewertungen und Favoriten, die Chats, die du mit dem KI-Agenten begonnen hast, und in Sport deine Trainings, Körperdaten und Ziele.',
      EARLIER,
      'Das lässt sich nicht rückgängig machen. Zurück kommst du nur mit einer neuen Einladung.',
    ]);
  });

  it('AC-003: several households of a kind are listed by name', () => {
    const many = {
      leave: [
        { id: 'a', name: 'A' },
        { id: 'b', name: 'B' },
      ],
      remove: [
        { id: 'c', name: 'C' },
        { id: 'd', name: 'D' },
        { id: 'e', name: 'E' },
      ],
      lapsing: [],
    };
    const [leave, remove] = accountDeletionPrompt(many, 0);
    expect(leave).toMatch(/^Du verlässt „A“ und „B“\./);
    expect(remove).toMatch(/^„C“, „D“ und „E“ werden ganz gelöscht, /);
  });

  it('AC-003: without a household only the profile is named, and what stayed in earlier ones (AC-024)', () => {
    const paragraphs = accountDeletionPrompt({ leave: [], remove: [], lapsing: [] }, 0);
    expect(paragraphs).toEqual([
      'Gelöscht wird dein Profil.',
      EARLIER,
      'Das lässt sich nicht rückgängig machen. Zurück kommst du nur mit einer neuen Einladung.',
    ]);
  });

  it('AC-005: unsent changes are named like on sign-out', () => {
    expect(accountDeletionPrompt(plan(), 2)).toContain(
      '2 Änderungen sind noch nicht gesendet. Beim Löschen gehen sie verloren.',
    );
    expect(accountDeletionPrompt(plan(), 1)).toContain(
      '1 Änderung ist noch nicht gesendet. Beim Löschen geht sie verloren.',
    );
  });

  it('AC-004: only the word "löschen" confirms; case and edge spaces do not matter', () => {
    expect(accountDeletionConfirmed('')).toBe(false);
    expect(accountDeletionConfirmed('ja')).toBe(false);
    expect(accountDeletionConfirmed('lösche')).toBe(false);
    expect(accountDeletionConfirmed(' Löschen ')).toBe(true);
    expect(accountDeletionConfirmed('LÖSCHEN')).toBe(true);
    // A keyboard may send ö as o and a combining mark.
    expect(accountDeletionConfirmed('löschen')).toBe(true);
  });
});
