import type { Origin } from '@housekeeping/core';
import { Sidebar, type NavItem, type SidebarGroup } from '@housekeeping/ui';
import { useRouter, type Href } from 'expo-router';

import { ProfileEntry } from '@/features/shell/app-sidebar';
import type { ExperienceSidebarProps } from '@/features/shell/experience-tabs';

import { TimerBar } from './timer-bar';

// Sport's frame (spec 0110, REQ-001; spec 0111, REQ-002). Phones: the tab bar „Heute · ⊕ ·
// Trainings“, ⊕ opens „Training eintragen“, the avatar sits in the header. Tablets and desktops:
// the sidebar „Kuschel-Nest · Sport“ with „Heute“ and „Trainings“, the group „Verwalten“ with
// „Übungen“ and „Geräte“ (spec 0130, REQ-009), and the person with „Einstellungen“ at the bottom
// (design desk-heute.png); „Training eintragen“ is the button top right of the page, not a second
// one in the sidebar. Nothing of Zuhause. On phones „Übungen“ and „Geräte“ sit in the settings.

/** The key of ⊕ in the tab bar; it has no section, ExperienceTabs hands it to `onAction`. */
export const SPORT_ADD_KEY = 'eintragen';

export const SPORT_NAV: NavItem[] = [
  { key: 'index', label: 'Heute', icon: 'house' },
  { key: SPORT_ADD_KEY, label: 'Training eintragen', icon: 'plus', action: true },
  { key: 'trainings', label: 'Trainings', icon: 'list-checks' },
];

export const SPORT_SECTION_OF_KEY: Record<string, Origin> = {
  index: 'sport',
  trainings: 'trainings',
};

/** The catalogue pages under „Verwalten“ (spec 0130, REQ-009). */
export const SPORT_MANAGE_ENTRIES = [
  { key: 'uebungen', label: 'Übungen', icon: 'person-standing', href: '/sport/uebungen' },
  { key: 'geraete', label: 'Geräte', icon: 'dumbbell', href: '/sport/geraete' },
] as const;

export const SPORT_SCREENS = [
  { name: 'index', title: 'Heute' },
  { name: 'trainings', title: 'Trainings' },
  // Not in the bar: the catalogue, the personal settings behind the avatar, and unknown
  // addresses below /sport.
  { name: 'uebungen', title: 'Übungen' },
  { name: 'geraete', title: 'Geräte' },
  { name: 'einstellungen', title: 'Einstellungen' },
  // Spec 0131: the timer on the whole screen, opened from „Heute“ and from its bar.
  { name: 'timer', title: 'Timer' },
  { name: '[...unbekannt]', title: 'Nicht gefunden' },
] as const;

/** Sport's offline note: entering trainings works without network (spec 0111, REQ-007). */
export const SPORT_OFFLINE_TEXT = 'Offline – Trainings eintragen geht, sie werden später gesendet';

export function SportSidebar(props: ExperienceSidebarProps) {
  const router = useRouter();
  const groups: SidebarGroup[] = [
    {
      key: 'manage',
      title: 'Verwalten',
      blocks: [
        SPORT_MANAGE_ENTRIES.map((entry) => ({
          key: entry.key,
          label: entry.label,
          icon: entry.icon,
          active: props.activeRoute === entry.key,
          onPress: () => router.navigate(entry.href as Href),
          testID: `sport-nav-${entry.key}`,
        })),
      ],
    },
  ];
  return (
    <Sidebar
      items={props.items}
      activeKey={props.activeKey}
      onSelect={props.onSelect}
      brand="Kuschel-Nest"
      brandCaption="Sport"
      brandIcon="dumbbell"
      brandLabel="Kuschel-Nest Sport"
      groups={groups}
      groupsTestID="sport-sidebar-manage"
      footer={
        <>
          {/* Spec 0131, REQ-010: the way back to a running timer, above the person. */}
          <TimerBar />
          <ProfileEntry
            active={props.activeRoute === 'einstellungen'}
            href="/sport/einstellungen"
          />
        </>
      }
    />
  );
}
