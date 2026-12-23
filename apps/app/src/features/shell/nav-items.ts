import type { AppView } from '@housekeeping/core';
import type { NavItem } from '@housekeeping/ui';

// The keys stay the test ids of the tab bar and the sidebar (`tab-rezepte`, `nav-liste`); the
// areas with their own stack are route groups, so their pages keep their addresses.
const OVERVIEW: NavItem = { key: 'index', label: 'Übersicht', icon: 'house', tone: 'essen' };
// Spec 0070, REQ-001: "Erleben" with recipes, restaurants, activities and the selection.
const EXPERIENCE: NavItem = {
  key: 'rezepte',
  label: 'Erleben',
  icon: 'heart-handshake',
  tone: 'essen',
};
const CALENDAR: NavItem = {
  key: 'kalender',
  label: 'Kalender',
  icon: 'calendar-days',
  tone: 'plan',
};
const LIST: NavItem = { key: 'liste', label: 'Liste', icon: 'shopping-basket', tone: 'liste' };
const HOUSEHOLD: NavItem = {
  key: 'haushalt',
  label: 'Haushalt',
  icon: 'list-checks',
  tone: 'haushalt',
};
/** Spec 0067, REQ-001 (decision 35): "KI-Agent" in its own tone (AC-001; wording spec 0171, REQ-008). */
const AGENT: NavItem = {
  key: 'agent',
  label: 'KI-Agent',
  icon: 'sparkles',
  tone: 'ki',
  featured: true,
};

/**
 * Spec 0069, REQ-004/REQ-010 (AC-007, AC-035): the tab bar of each view. "AI First" puts the agent
 * in the middle, "AI Second" at the right end; 1 leaves out "Haushalt", 2 "Liste" (both under ⊞).
 */
const BARS: Record<AppView, NavItem[]> = {
  normal: [OVERVIEW, EXPERIENCE, CALENDAR, LIST, HOUSEHOLD],
  ai_first: [OVERVIEW, EXPERIENCE, AGENT, CALENDAR, LIST],
  ai_first_2: [OVERVIEW, EXPERIENCE, AGENT, CALENDAR, HOUSEHOLD],
  ai_second_1: [OVERVIEW, EXPERIENCE, CALENDAR, LIST, AGENT],
  ai_second_2: [OVERVIEW, EXPERIENCE, CALENDAR, HOUSEHOLD, AGENT],
};

export const navFor = (view: AppView): NavItem[] => BARS[view];

/** True when the agent is a tab of this view (its page then is a tab's start page). */
export const agentInBar = (view: AppView): boolean => view !== 'normal';

/** The areas this view leaves out of the bar; ⊞ lists them first (AC-035). */
export function leftOutAreas(view: AppView): ('haushalt' | 'liste')[] {
  const keys = new Set(BARS[view].map((item) => item.key));
  return (['haushalt', 'liste'] as const).filter((key) => !keys.has(key));
}
