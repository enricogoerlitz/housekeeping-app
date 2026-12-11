import type { Origin } from '@housekeeping/core';
import { Sidebar, type NavItem } from '@housekeeping/ui';
import { View } from 'react-native';

import { SportNoticeBell } from '@/features/notices/notice-bell';
import { ProfileEntry } from '@/features/shell/app-sidebar';
import { ExperienceSwitch } from '@/features/shell/experience-switch';
import type { ExperienceSidebarProps } from '@/features/shell/experience-tabs';

import { TimerBar } from './timer-bar';

// Sport's frame (spec 0110, REQ-001; spec 0111, REQ-002; spec 0152, REQ-001). Phones: the tab bar
// „Heute · Trainings · ⊕ · Kalender · Fortschritt“, ⊕ opens „Training starten“ (spec 0132, REQ-001;
// spec 0150 decides what opens), the bell, „Zu Zuhause“ and the avatar sit in the header. Tablets and
// desktops: the sidebar „Kuschel-Nest · Sport“ with the same five places — Heute, Trainings,
// Kalender, Fortschritt and Übungen — and the person with „Einstellungen“ at the bottom. On phones
// „Übungen“ is reached from „Fortschritt“ and from „Übung hinzufügen“ (spec 0152, REQ-003). „Körper“
// and „Ziele“ are tabs of „Fortschritt“, „Geräte“ a tab of „Übungen“ (REQ-002, REQ-003).

/** The key of ⊕ in the tab bar; it has no section, ExperienceTabs hands it to `onAction`. */
export const SPORT_ADD_KEY = 'starten';

/** „Übungen“: in the sidebar only, not in the phone's bar (Entscheidung 2). */
const SPORT_EXERCISES_KEY = 'uebungen';

export const SPORT_NAV: NavItem[] = [
  { key: 'index', label: 'Heute', icon: 'house' },
  { key: 'trainings', label: 'Trainings', icon: 'list-checks' },
  // Spec 0156, REQ-007 (R-26): a plus, ▶ read as „läuft schon“.
  { key: SPORT_ADD_KEY, label: 'Training starten', icon: 'plus', action: true },
  { key: 'kalender', label: 'Kalender', icon: 'calendar-days' },
  { key: 'fortschritt', label: 'Fortschritt', icon: 'chart-line' },
];

const SPORT_EXERCISES_ITEM: NavItem = {
  key: SPORT_EXERCISES_KEY,
  label: 'Übungen',
  icon: 'person-standing',
};

export const SPORT_SECTION_OF_KEY: Record<string, Origin> = {
  index: 'sport',
  trainings: 'trainings',
  fortschritt: 'fortschritt',
  kalender: 'sportkalender',
  // A tap in the sidebar opens „Übungen“ as last left (Entscheidung 2).
  [SPORT_EXERCISES_KEY]: 'katalog',
};

/**
 * Phones: „Übungen“ and an exercise's page keep the tab they were opened from, else „Fortschritt“,
 * where „Alle Übungen“ leads there (spec 0156, REQ-005, R-35).
 */
export const SPORT_KEEP_TAB: Partial<Record<Origin, string>> = { katalog: 'fortschritt' };

export const SPORT_SCREENS = [
  { name: 'index', title: 'Heute' },
  { name: 'trainings', title: 'Trainings' },
  { name: 'kalender', title: 'Kalender' },
  { name: 'fortschritt', title: 'Fortschritt' },
  // Not in the bar: „Übungen“ with its exercises, the personal settings behind the avatar, the
  // old addresses (spec 0152, REQ-004) and unknown addresses below /sport.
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
  // „Übungen“ is no tab of the bar, so ExperienceTabs marks none while it is open (AC-004).
  const activeKey =
    props.activeKey || (props.activeRoute === SPORT_EXERCISES_KEY ? SPORT_EXERCISES_KEY : '');
  return (
    <Sidebar
      items={[...props.items, SPORT_EXERCISES_ITEM]}
      activeKey={activeKey}
      onSelect={props.onSelect}
      brand="Kuschel-Nest"
      brandCaption="Sport"
      brandIcon="dumbbell"
      brandLabel="Kuschel-Nest Sport"
      brandAccessory={<ExperienceSwitch />}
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
