import type { AppView } from '@housekeeping/core';
import type { IconName } from '@housekeeping/ui';
import type { Href } from 'expo-router';

import { leftOutAreas } from '@/features/shell/nav-items';

/** One page under "Verwalten" (spec 0005, REQ-010). */
export interface ManageEntry {
  /** Test ids: `manage-entry-<key>` on the phone page, `nav-manage-<key>` in the sidebar. */
  key: string;
  label: string;
  icon: IconName;
  href: Href;
  /**
   * The tab route that shows the page, so the sidebar highlights the entry there and on its
   * sub-pages (a store keeps "Märkte & Bereiche" highlighted, AC-052).
   */
  route?: string;
}

export interface ManageGroup {
  key: string;
  title: string;
  entries: ManageEntry[];
}

// "Reisetaschen" (spec 0012) got its entry with its page (spec 0005, open question 1); the activities
// moved to "Erleben", their kinds stay here (spec 0070).
const MANAGE_GROUPS: ManageGroup[] = [
  {
    key: 'plan',
    title: 'Planen',
    entries: [
      {
        // Spec 0070: the kinds of activities, like the other master data; the window opens over
        // the activities of "Erleben".
        key: 'activity-kinds',
        label: 'Aktivitätsarten',
        icon: 'layers',
        href: { pathname: '/erleben', params: { ansicht: 'aktivitaeten', fenster: 'arten' } },
      },
      {
        key: 'packing-bags',
        label: 'Reisetaschen',
        icon: 'luggage',
        href: '/reisetaschen',
        route: '(reisetaschen)',
      },
      {
        key: 'trips',
        label: 'Urlaub & Reisen',
        icon: 'calendar-off',
        href: '/reisen',
        route: 'reisen',
      },
    ],
  },
  {
    key: 'shopping',
    title: 'Einkauf',
    entries: [
      {
        key: 'articles',
        label: 'Artikel',
        icon: 'package',
        href: '/artikel',
        route: '(artikel)',
      },
      {
        key: 'stores',
        label: 'Märkte & Bereiche',
        icon: 'store',
        href: '/maerkte',
        route: '(maerkte)',
      },
      // Spec 0060, REQ-001.
      {
        key: 'recurring',
        label: 'Dauerposten',
        icon: 'repeat',
        href: '/dauerposten',
        route: 'dauerposten',
      },
    ],
  },
  {
    key: 'household',
    title: 'Haushalt & Konto',
    entries: [
      {
        key: 'members',
        label: 'Haushalt & Mitglieder',
        icon: 'users',
        href: '/mitglieder',
        route: 'mitglieder',
      },
      {
        key: 'feedback',
        label: 'Feedback',
        icon: 'message-square-plus',
        href: '/feedback',
        route: 'feedback',
      },
    ],
  },
];

const AREA_ENTRIES: Record<'haushalt' | 'liste', ManageEntry> = {
  haushalt: {
    key: 'household',
    label: 'Haushalt',
    icon: 'list-checks',
    href: '/haushalt',
    route: 'haushalt',
  },
  liste: { key: 'list', label: 'Liste', icon: 'shopping-basket', href: '/liste', route: '(liste)' },
};

/**
 * Spec 0067, REQ-001/REQ-002 and spec 0069, REQ-004/REQ-010: the first group depends on the
 * person's view. In "Standard" the agent opens from here ("AI Agent", AC-004); a view with the agent
 * in the tab bar lists here, first, the area it left out of the bar ("Haushalt" or "Liste", AC-035).
 */
export function manageGroups(view: AppView, agent: boolean): ManageGroup[] {
  const left = leftOutAreas(view);
  if (left.length > 0)
    return [
      { key: 'areas', title: 'Bereiche', entries: left.map((area) => AREA_ENTRIES[area]) },
      ...MANAGE_GROUPS,
    ];
  if (!agent) return MANAGE_GROUPS;
  return [
    {
      key: 'agent',
      title: 'KI',
      entries: [
        { key: 'agent', label: 'AI Agent', icon: 'sparkles', href: '/ki-agent', route: 'ki-agent' },
      ],
    },
    ...MANAGE_GROUPS,
  ];
}

/** The developer group, only in development builds (AC-059). */
export const SHOWROOM_ENTRY: ManageEntry = {
  key: 'showroom',
  label: 'Showroom',
  icon: 'palette',
  href: '/showroom',
};

/** The ⊞ glyph of the concept. */
export const MANAGE_ICON: IconName = 'layout-grid';
