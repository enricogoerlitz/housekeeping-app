// Spec 0133 "Sport: Körperdaten und Gewicht": the Körperprofil of a person, her Gewichtseinträge,
// the numbers with a decimal comma, their limits (Entscheidung 6), the estimated maximum pulse
// (Entscheidung 5) and what the page „Körper“ shows. Plain functions, so the screens stay thin.
import { formatShortDate } from './dates';
import type { Id, ISODate } from './types';

export const SEXES = ['female', 'male', 'diverse'] as const;
export type Sex = (typeof SEXES)[number];
export const SEX_LABELS: Record<Sex, string> = {
  female: 'weiblich',
  male: 'männlich',
  diverse: 'divers',
};

export const EXPERIENCES = ['beginner', 'intermediate', 'advanced'] as const;
export type Experience = (typeof EXPERIENCES)[number];
export const EXPERIENCE_LABELS: Record<Experience, string> = {
  beginner: 'Einsteiger',
  intermediate: 'Fortgeschritten',
  advanced: 'Erfahren',
};

export const isSex = (value: string): value is Sex => (SEXES as readonly string[]).includes(value);
export const isExperience = (value: string): value is Experience =>
  (EXPERIENCES as readonly string[]).includes(value);

/** A person's Körperprofil (REQ-001); every value optional. `memberId` null: a former member. */
export interface BodyProfile {
  id: Id;
  memberId: Id | null;
  heightCm?: number;
  birthYear?: number;
  sex?: Sex;
  restingPulse?: number;
  maxPulse?: number;
  experience?: Experience;
  /** „Monatlich ans Gewicht erinnern“ (REQ-007); on unless switched off. */
  weightReminder: boolean;
}

/** A Gewichtseintrag (REQ-003). `memberId` null: a former member. */
export interface WeightEntry {
  id: Id;
  memberId: Id | null;
  date: ISODate;
  weightKg: number;
  bodyFatPct?: number;
  waistCm?: number;
  /** Server time of creation; orders several entries of one day. */
  createdAt?: string;
}

/** A field's limits (Entscheidung 6): `decimals` 1 allows one place after the comma. */
export interface NumberLimits {
  min: number;
  max: number;
  decimals: 0 | 1;
  unit: string;
}

export const HEIGHT_LIMITS: NumberLimits = { min: 100, max: 250, decimals: 1, unit: 'cm' };
export const RESTING_PULSE_LIMITS: NumberLimits = { min: 25, max: 120, decimals: 0, unit: '' };
export const MAX_PULSE_LIMITS: NumberLimits = { min: 100, max: 230, decimals: 0, unit: '' };
export const WEIGHT_LIMITS: NumberLimits = { min: 20, max: 300, decimals: 1, unit: 'kg' };
export const BODY_FAT_LIMITS: NumberLimits = { min: 3, max: 60, decimals: 1, unit: '%' };
export const WAIST_LIMITS: NumberLimits = { min: 40, max: 200, decimals: 1, unit: 'cm' };
export const FIRST_BIRTH_YEAR = 1900;

const NUMBER = /^(\d{1,4})(?:[.,](\d+))?$/;

/** „82,4“ → 82,4 (a decimal comma or point); text that is no plain number → undefined. */
export function parseDecimal(text: string): number | undefined {
  const match = NUMBER.exec(text.trim());
  if (!match) return undefined;
  return Number(`${match[1]}.${match[2] ?? '0'}`);
}

/** German, without a trailing „,0“: 83 → „83“, 81.9 → „81,9“. */
export function formatDecimal(value: number): string {
  return String(Math.round(value * 10) / 10).replace('.', ',');
}

function rangeText(limits: NumberLimits): string {
  const unit = limits.unit === '' ? '' : ` ${limits.unit}`;
  return `Zwischen ${formatDecimal(limits.min)} und ${formatDecimal(limits.max)}${unit}`;
}

/**
 * A typed number checked against its limits (AC-004, AC-012): blank → `{ value: undefined }` (the
 * caller decides whether it is required), otherwise the value or the hint under the field.
 */
export function checkNumber(
  text: string,
  limits: NumberLimits,
): { value: number | undefined; error?: string } {
  const trimmed = text.trim();
  if (trimmed === '') return { value: undefined };
  const match = NUMBER.exec(trimmed);
  const value = parseDecimal(trimmed);
  if (!match || value === undefined) return { value: undefined, error: 'Keine Zahl' };
  const places = match[2]?.length ?? 0;
  if (places > limits.decimals) {
    return {
      value: undefined,
      error: limits.decimals === 0 ? 'Ohne Nachkommastelle' : 'Höchstens eine Nachkommastelle',
    };
  }
  if (value < limits.min || value > limits.max)
    return { value: undefined, error: rangeText(limits) };
  return { value };
}

/** The birth year: four digits from 1900 to the current year (AC-004). */
export function checkBirthYear(
  text: string,
  today: ISODate,
): { value: number | undefined; error?: string } {
  const trimmed = text.trim();
  if (trimmed === '') return { value: undefined };
  const last = Number(today.slice(0, 4));
  if (!/^\d{4}$/.test(trimmed)) return { value: undefined, error: `Jahr wie ${last - 30}` };
  const year = Number(trimmed);
  if (year < FIRST_BIRTH_YEAR || year > last) {
    return { value: undefined, error: `Zwischen ${FIRST_BIRTH_YEAR} und ${last}` };
  }
  return { value: year };
}

/**
 * The maximum pulse after Tanaka, 208 − 0,7 × Alter (Entscheidung 5), the age from the birth year
 * alone; undefined without one.
 */
export function estimatedMaxPulse(
  birthYear: number | undefined,
  today: ISODate,
): number | undefined {
  if (birthYear === undefined) return undefined;
  const age = Number(today.slice(0, 4)) - birthYear;
  return Math.round(208 - 0.7 * age);
}

/** „Maximalpuls 192“, „Maximalpuls ≈ 185 (geschätzt)“ or nothing (REQ-002). */
export function maxPulseText(profile: BodyProfile | undefined, today: ISODate): string | undefined {
  if (profile?.maxPulse !== undefined) return `Maximalpuls ${profile.maxPulse}`;
  const estimate = estimatedMaxPulse(profile?.birthYear, today);
  return estimate === undefined ? undefined : `Maximalpuls ≈ ${estimate} (geschätzt)`;
}

/** „181,5 cm · Jahrgang 1993 · männlich · Fortgeschritten“; empty when nothing is entered. */
export function profileSummary(profile: BodyProfile | undefined): string {
  if (!profile) return '';
  const parts: string[] = [];
  if (profile.heightCm !== undefined) parts.push(`${formatDecimal(profile.heightCm)} cm`);
  if (profile.birthYear !== undefined) parts.push(`Jahrgang ${profile.birthYear}`);
  if (profile.sex) parts.push(SEX_LABELS[profile.sex]);
  if (profile.experience) parts.push(EXPERIENCE_LABELS[profile.experience]);
  return parts.join(' · ');
}

/** „Ruhepuls 55“, if entered. */
export function restingPulseText(profile: BodyProfile | undefined): string | undefined {
  return profile?.restingPulse === undefined ? undefined : `Ruhepuls ${profile.restingPulse}`;
}

/** Whether a profile holds anything a person entered (the switch alone does not count). */
export function hasProfileValues(profile: BodyProfile | undefined): boolean {
  return (
    profile !== undefined &&
    [
      profile.heightCm,
      profile.birthYear,
      profile.sex,
      profile.restingPulse,
      profile.maxPulse,
      profile.experience,
    ].some((value) => value !== undefined)
  );
}

/** The person's entries, oldest first (several on a day in the order they were entered). */
export function weightHistory(entries: readonly WeightEntry[], memberId: Id | null): WeightEntry[] {
  return entries
    .filter((entry) => entry.memberId === memberId)
    .sort((a, b) =>
      a.date === b.date
        ? (a.createdAt ?? '').localeCompare(b.createdAt ?? '')
        : a.date.localeCompare(b.date),
    );
}

/** „82,4 kg“. */
export function weightText(weightKg: number): string {
  return `${formatDecimal(weightKg)} kg`;
}

/** „82,4 kg · 18 % Körperfett · 90 cm Bauch“. */
export function weightEntryText(entry: WeightEntry): string {
  const parts = [weightText(entry.weightKg)];
  if (entry.bodyFatPct !== undefined) parts.push(`${formatDecimal(entry.bodyFatPct)} % Körperfett`);
  if (entry.waistCm !== undefined) parts.push(`${formatDecimal(entry.waistCm)} cm Bauch`);
  return parts.join(' · ');
}

/**
 * The line of the history (spec 0133, Entscheidung 16): one point per day, the day's last entry,
 * so several weighings on one day do not draw a vertical stroke.
 */
export function weightLine(history: readonly WeightEntry[]): WeightEntry[] {
  return history.filter((entry, index) => history[index + 1]?.date !== entry.date);
}

/**
 * „−0,5 kg seit 5.11.“, „+1 kg seit …“, „±0 kg seit …“ against the last entry of an earlier day
 * (AC-015, Entscheidung 16); none when there is no earlier day.
 */
export function weightChangeText(history: readonly WeightEntry[]): string | undefined {
  const last = history.at(-1);
  if (!last) return undefined;
  const previous = [...history].reverse().find((entry) => entry.date < last.date);
  if (!previous) return undefined;
  const change = Math.round((last.weightKg - previous.weightKg) * 10) / 10;
  const sign = change > 0 ? '+' : change < 0 ? '−' : '±';
  return `${sign}${formatDecimal(Math.abs(change))} kg seit ${formatShortDate(previous.date)}`;
}
