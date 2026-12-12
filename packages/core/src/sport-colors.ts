import type { Id } from './types';

// Personenfarbe in Sport (spec 0130, REQ-007, Entscheidungen 11 and 12): a member's own choice
// (household_members.sport_color, the same keys as the check of the database) or, without one, the
// next free colour of the palette in the order the members joined. The colour values for light and
// dark live in packages/ui (sportPersonColor).

export const SPORT_COLORS = ['lime', 'blue', 'orange', 'pink', 'violet', 'cyan'] as const;
export type SportColor = (typeof SPORT_COLORS)[number];

const LABELS: Record<SportColor, string> = {
  lime: 'Limette',
  blue: 'Blau',
  orange: 'Orange',
  pink: 'Pink',
  violet: 'Violett',
  cyan: 'Türkis',
};

export function isSportColor(value: unknown): value is SportColor {
  return typeof value === 'string' && (SPORT_COLORS as readonly string[]).includes(value);
}

export function sportColorLabel(color: SportColor): string {
  return LABELS[color];
}

/**
 * Every member's colour (AC-025 to AC-027). `members` in the order they joined the household. A
 * chosen colour is kept; the others take the colour of their place in the order, or the next free
 * one after it, and start over once all are taken.
 */
export function sportColorsOf(
  members: readonly { id: Id; sportColor?: SportColor }[],
): Record<Id, SportColor> {
  const colors: Record<Id, SportColor> = {};
  const taken = new Set<SportColor>();
  for (const member of members) {
    if (member.sportColor) {
      colors[member.id] = member.sportColor;
      taken.add(member.sportColor);
    }
  }
  members.forEach((member, index) => {
    if (member.sportColor) return;
    // From the member's own place in the palette on, so one person's choice moves no one else.
    const own = index % SPORT_COLORS.length;
    const free = SPORT_COLORS.map(
      (_, step) => SPORT_COLORS[(own + step) % SPORT_COLORS.length] ?? 'lime',
    ).find((color) => !taken.has(color));
    const color = free ?? SPORT_COLORS[own] ?? 'lime';
    colors[member.id] = color;
    taken.add(color);
  });
  return colors;
}
