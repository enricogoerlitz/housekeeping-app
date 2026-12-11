import { describe, expect, it } from 'vitest';

import type { WeightEntry } from './body';
import { acknowledgedAfter, dueNotices, isNoticeKey, type NoticeInput } from './notices';
import { notificationTargetHref } from './notifications';
import { enrico, nadja, trip } from './test-fixtures';

// Spec 0133, REQ-006 and REQ-007: „Gewicht nachtragen?“ once a month, derived on the device.

const weight = (
  date: string,
  weightKg = 81.9,
  memberId: string | null = enrico.id,
): WeightEntry => ({
  id: `w-${memberId ?? 'former'}-${date}`,
  memberId,
  date,
  weightKg,
});

function input(partial: Partial<NoticeInput>): NoticeInput {
  return {
    me: enrico.id,
    today: '2027-01-02',
    now: '08:00',
    entries: [],
    chores: [],
    book: { recipesById: {}, collectionRecipes: [] },
    slots: [],
    restaurantsById: {},
    activitiesById: {},
    away: { members: [enrico, nadja], trips: [] },
    acknowledged: [],
    weight: { entries: [weight('2026-12-05')], reminder: true },
    ...partial,
  };
}

const weightNotices = (partial: Partial<NoticeInput>) =>
  dueNotices(input(partial)).filter((notice) => notice.kind === 'weight');

describe('Gewicht nachtragen? (REQ-006)', () => {
  it('AC-021: in a month without an own entry the bell asks, naming the last one', () => {
    const [notice, ...rest] = weightNotices({});
    expect(rest).toEqual([]);
    expect(notice).toMatchObject({
      key: 'weight:2027-01:2027-01-31',
      title: 'Gewicht nachtragen?',
      detail: 'Zuletzt 81,9 kg · 5.12.',
      target: { screen: 'weight' },
      since: '2027-01-02 00:00',
    });
    expect(isNoticeKey(notice?.key ?? '')).toBe(true);
    expect(notificationTargetHref({ screen: 'weight' })).toBe('/sport/koerper');
  });

  it('AC-022: an own entry in this month keeps it quiet', () => {
    expect(
      weightNotices({
        weight: { entries: [weight('2026-12-05'), weight('2027-01-02', 81.5)], reminder: true },
      }),
    ).toEqual([]);
  });

  it('AC-023: acknowledged it stays away the whole month and comes back on the 1st', () => {
    const key = 'weight:2027-01:2027-01-31';
    expect(weightNotices({ acknowledged: [key] })).toEqual([]);
    // Acknowledgements fall away 14 days after the day of their key: the last of the month.
    const kept = acknowledgedAfter([], [key], '2027-01-31');
    expect(weightNotices({ today: '2027-01-31', acknowledged: kept })).toEqual([]);
    expect(acknowledgedAfter([], [key], '2027-01-02')).toEqual([key]);
    expect(weightNotices({ today: '2027-02-01', acknowledged: kept }).map((n) => n.key)).toEqual([
      'weight:2027-02:2027-02-28',
    ]);
  });

  it('AC-024: not before 28 days after the last entry', () => {
    const late = { entries: [weight('2026-12-30')], reminder: true };
    expect(weightNotices({ today: '2027-01-02', weight: late })).toEqual([]);
    expect(weightNotices({ today: '2027-01-26', weight: late })).toEqual([]);
    const [notice] = weightNotices({ today: '2027-01-27', weight: late });
    expect(notice?.since).toBe('2027-01-27 00:00');
  });

  it('AC-025: nobody is asked who never entered a weight', () => {
    expect(weightNotices({ weight: { entries: [], reminder: true } })).toEqual([]);
    expect(weightNotices({ weight: undefined })).toEqual([]);
  });

  it('AC-026: only the own entries count', () => {
    const others = {
      entries: [weight('2026-11-01', 61, nadja.id), weight('2026-10-01', 70, null)],
      reminder: true,
    };
    expect(weightNotices({ weight: others })).toEqual([]);
    const mine = {
      entries: [weight('2026-12-05'), weight('2027-01-01', 61, nadja.id)],
      reminder: true,
    };
    expect(weightNotices({ weight: mine })).toHaveLength(1);
  });

  it('AC-027: switched off, there is none', () => {
    expect(weightNotices({ weight: { entries: [weight('2026-12-05')], reminder: false } })).toEqual(
      [],
    );
  });

  it('on a trip the bell stays quiet as for everything else', () => {
    const away = {
      members: [enrico, nadja],
      trips: [trip('t1', [enrico.id], '2027-01-01', '2027-01-05')],
    };
    expect(weightNotices({ away })).toEqual([]);
  });
});
