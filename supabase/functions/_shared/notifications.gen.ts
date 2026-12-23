// Generated from packages/core/src/notifications.ts by `pnpm gen:edge` — do not edit.
import type { Id, ISODate, TimeOfDay } from './types.gen.ts';

// Times of chores and entries, „Erinnern“ of a chore and where an in-app notice leads (spec
// 0051; Web Push of spec 0013 is gone).

// ---------- Times ----------

/** The names of the two selects of every time field (spec 0027, REQ-007). */
export const TIME_FIELD_WORDS = { hourLabel: 'Stunde', minuteLabel: 'Minute' } as const;

/** "7:30", "19:00" (`H:MM`). */
export function formatTime(time: TimeOfDay): string {
  const [hour = '0', minute = '00'] = time.split(':');
  return `${Number(hour)}:${minute}`;
}

/**
 * Spec 0196, REQ-006: "bis" before the time ends the next day (allowed, spec 0096); the form says
 * so, so a slip (17:00 for 19:00) shows. Undefined otherwise.
 */
export function untilHint(
  time: TimeOfDay | undefined,
  until: TimeOfDay | undefined,
): string | undefined {
  return time !== undefined && until !== undefined && until < time
    ? 'Endet am Folgetag.'
    : undefined;
}

/**
 * "Müll rausbringen · 19:00" in "Zu tun" and the household row (AC-022); no time, no change. With
 * "bis" (spec 0096, REQ-001): "Eislaufen · 10:00–12:00", only "bis": "Eislaufen · bis 22:00".
 */
export function withTime(
  title: string,
  time: TimeOfDay | undefined,
  until?: TimeOfDay | undefined,
): string {
  if (until !== undefined) {
    const range =
      time === undefined
        ? `bis ${formatTime(until)}`
        : `${formatTime(time)}–${formatTime(until)}${untilHint(time, until) ? ' (+1)' : ''}`;
    return `${title} · ${range}`;
  }
  return time === undefined ? title : `${title} · ${formatTime(time)}`;
}

/**
 * Under „Erinnern“ of a chore with a time (spec 0027, REQ-009; spec 0051): whether whoever is up
 * gets a notice in the app at that time.
 */
export function choreRemindHint(remindAtDueTime: boolean): string {
  return remindAtDueTime
    ? 'Erinnert zur Uhrzeit in den Mitteilungen, wer dran ist.'
    : 'Keine Erinnerung – die Uhrzeit wird nur angezeigt.';
}

/**
 * „Erinnern“ as it is saved (spec 0027, AC-038): only a chore with a time can be silent; without
 * one it is on, so a time chosen later reminds again (check `chores_remind_needs_time`).
 */
export function remindAtDueTimeFor(dueTime: TimeOfDay | undefined, remind: boolean): boolean {
  return dueTime === undefined || remind;
}

// ---------- Where a notice leads ----------

export type NotificationTarget =
  /** A chore on the page "Haushalt". */
  | { screen: 'chore'; choreId: Id }
  /** A day in the calendar, with the entry's window if one. */
  | { screen: 'calendar'; day: ISODate; entryId?: Id }
  /** The trip window over "Reisen" (spec 0059, REQ-005). */
  | { screen: 'trip'; tripId: Id }
  /** „Gewicht eintragen“ over the page; its page is „Fortschritt › Körper“ in Sport (spec 0133, REQ-006; spec 0152). */
  | { screen: 'weight' }
  /** „Fortschritt › Ziele“ in Sport (spec 0141, REQ-004, REQ-005; spec 0152). */
  | { screen: 'goals' }
  /** The page of a training in Sport (spec 0143, REQ-011). */
  | { screen: 'workout'; workoutId: Id };

/** The address of the target's screen (spec 0051, AC-017). */
export function notificationTargetHref(target: NotificationTarget): string {
  switch (target.screen) {
    case 'chore':
      return `/haushalt?aufgabe=${target.choreId}`;
    case 'calendar':
      return target.entryId === undefined
        ? `/kalender?tag=${target.day}`
        : `/kalender?tag=${target.day}&eintrag=${target.entryId}`;
    case 'trip':
      return `/reisen?reise=${target.tripId}`;
    // Spec 0152, AC-012: „Körper“ and „Ziele“ are tabs of „Fortschritt“.
    case 'weight':
      return '/sport/fortschritt?reiter=koerper';
    case 'goals':
      return '/sport/fortschritt?reiter=ziele';
    case 'workout':
      return `/sport/trainings/${target.workoutId}`;
  }
}
