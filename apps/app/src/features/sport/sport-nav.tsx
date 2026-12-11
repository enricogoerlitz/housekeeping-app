import type { Origin } from '@housekeeping/core';
import { Sidebar, type NavItem, type SidebarGroup } from '@housekeeping/ui';
import { useRouter, type Href } from 'expo-router';
import { View } from 'react-native';

import { SportNoticeBell } from '@/features/notices/notice-bell';
import { ProfileEntry } from '@/features/shell/app-sidebar';
import type { ExperienceSidebarProps } from '@/features/shell/experience-tabs';

import { TimerBar } from './timer-bar';

// Sport's frame (spec 0110, REQ-001; spec 0111, REQ-002). Phones: the tab bar „Heute · Trainings ·
// ⊕ · Fortschritt · Kalender“ (specs 0137, 0136), ⊕ opens „Training starten“ (spec 0132, REQ-001), the avatar sits in the header. Tablets and desktops:
// the sidebar „Kuschel-Nest · Sport“ with „Heute“, „Trainings“ and „Kalender“, the group „Verwalten“ with
// „Übungen“ and „Geräte“ (spec 0130, REQ-009), and the person with „Einstellungen“ at the bottom
// (design desk-heute.png); „Training starten“ is the button top right of the page, not a second
// one in the sidebar. Nothing of Zuhause. On phones „Übungen“ and „Geräte“ sit in the settings.
// Spec 0133, REQ-005: the group „Auswertung“ with „Körper“ above „Verwalten“; on phones „Körper“
// sits in the settings too. Spec 0137, REQ-011: „Fortschritt“ is a tab on phones („Heute · Trainings
// · ⊕ · Fortschritt“, design phone-heute.png) and the first entry under „Auswertung“ on wider
// screens, not beside „Heute“ (Entscheidung 13).

/** The key of ⊕ in the tab bar; it has no section, ExperienceTabs hands it to `onAction`. */
export const SPORT_ADD_KEY = 'starten';

/** The tab of „Fortschritt“; wider screens show it under „Auswertung“ instead. */
const SPORT_PROGRESS_KEY = 'fortschritt';

// Spec 0136, REQ-004, Entscheidung 19: „Kalender“ is the fifth tab, so ⊕ stands in the middle.
export const SPORT_NAV: NavItem[] = [
  { key: 'index', label: 'Heute', icon: 'house' },
  { key: 'trainings', label: 'Trainings', icon: 'list-checks' },
  { key: SPORT_ADD_KEY, label: 'Training starten', icon: 'play', action: true },
  { key: SPORT_PROGRESS_KEY, label: 'Fortschritt', icon: 'chart-line' },
  { key: 'kalender', label: 'Kalender', icon: 'calendar-days' },
];

export const SPORT_SECTION_OF_KEY: Record<string, Origin> = {
  index: 'sport',
  trainings: 'trainings',
  [SPORT_PROGRESS_KEY]: 'fortschritt',
  kalender: 'sportkalender',
};

/** The catalogue pages under „Verwalten“ (spec 0130, REQ-009). */
export const SPORT_MANAGE_ENTRIES = [
  { key: 'uebungen', label: 'Übungen', icon: 'person-standing', href: '/sport/uebungen' },
  { key: 'geraete', label: 'Geräte', icon: 'dumbbell', href: '/sport/geraete' },
] as const;

/**
 * The pages under „Auswertung“ (spec 0133, REQ-005, Entscheidung 13; spec 0138, REQ-012), with the
 * longer title they carry in the phone's settings.
 */
export const SPORT_REVIEW_ENTRIES = [
  {
    key: 'koerper',
    label: 'Körper',
    settingsLabel: 'Körper und Gewicht',
    icon: 'weight',
    href: '/sport/koerper',
  },
  { key: 'ziele', label: 'Ziele', settingsLabel: 'Ziele', icon: 'target', href: '/sport/ziele' },
] as const;

export const SPORT_SCREENS = [
  { name: 'index', title: 'Heute' },
  { name: 'trainings', title: 'Trainings' },
  { name: SPORT_PROGRESS_KEY, title: 'Fortschritt' },
  { name: 'kalender', title: 'Kalender' },
  // Not in the bar: the catalogue, the personal settings behind the avatar, and unknown
  // addresses below /sport.
  { name: 'uebungen', title: 'Übungen' },
  { name: 'geraete', title: 'Geräte' },
  { name: 'koerper', title: 'Körper' },
  { name: 'ziele', title: 'Ziele' },
  { name: 'einstellungen', title: 'Einstellungen' },
  // Spec 0131: the timer on the whole screen, opened from „Heute“ and from its bar.
  { name: 'timer', title: 'Timer' },
  // Spec 0148, REQ-004: the old address of the Trainingsmodus leads to the training's page.
  { name: 'training', title: 'Training' },
  // Spec 0148, REQ-008: „Im Studio“, the training's page dark on the whole screen.
  { name: 'studio', title: 'Im Studio' },
  { name: '[...unbekannt]', title: 'Nicht gefunden' },
] as const;

/** Sport's offline note: entering trainings works without network (spec 0111, REQ-007). */
export const SPORT_OFFLINE_TEXT = 'Offline – Trainings eintragen geht, sie werden später gesendet';

export function SportSidebar(props: ExperienceSidebarProps) {
  const router = useRouter();
  const groups: SidebarGroup[] = [
    {
      key: 'review',
      title: 'Auswertung',
      blocks: [
        [
          {
            key: SPORT_PROGRESS_KEY,
            label: 'Fortschritt',
            icon: 'chart-line',
            active: props.activeKey === SPORT_PROGRESS_KEY,
            onPress: () => props.onSelect(SPORT_PROGRESS_KEY),
            testID: `sport-nav-${SPORT_PROGRESS_KEY}`,
          },
          ...SPORT_REVIEW_ENTRIES.map((entry) => ({
            key: entry.key,
            label: entry.label,
            icon: entry.icon,
            active: props.activeRoute === entry.key,
            onPress: () => router.navigate(entry.href as Href),
            testID: `sport-nav-${entry.key}`,
          })),
        ],
      ],
    },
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
      items={props.items.filter((item) => item.key !== SPORT_PROGRESS_KEY)}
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
          {/* Spec 0131, REQ-010: the way back to the timer, above the person. */}
          <TimerBar />
          {/* Spec 0141, REQ-001: the bell beside the person, as in Zuhause's sidebar. */}
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
            <View style={{ flex: 1, minWidth: 0 }}>
              <ProfileEntry
                active={props.activeRoute === 'einstellungen'}
                href="/sport/einstellungen"
              />
            </View>
            <SportNoticeBell />
          </View>
        </>
      }
    />
  );
}
