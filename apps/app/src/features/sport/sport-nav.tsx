import type { Origin } from '@housekeeping/core';
import { Sidebar, type NavItem } from '@housekeeping/ui';

import { ProfileEntry } from '@/features/shell/app-sidebar';
import type { ExperienceSidebarProps } from '@/features/shell/experience-tabs';

// Spec 0110, REQ-001: Sport's frame. Phones: no tab bar while there is only "Heute", the avatar in
// the header. Tablets and desktops: the sidebar "Kuschel-Nest · Sport" with "Heute" and the person
// with "Einstellungen" at the bottom (design desk-heute.png). Nothing of Zuhause in it (AC-002).

export const SPORT_NAV: NavItem[] = [{ key: 'index', label: 'Heute', icon: 'house' }];

export const SPORT_SECTION_OF_KEY: Record<string, Origin> = { index: 'sport' };

export const SPORT_SCREENS = [
  { name: 'index', title: 'Heute' },
  // Not in the bar: the personal settings behind the avatar, and unknown addresses below /sport.
  { name: 'einstellungen', title: 'Einstellungen' },
  { name: '[...unbekannt]', title: 'Nicht gefunden' },
] as const;

export function SportSidebar(props: ExperienceSidebarProps) {
  return (
    <Sidebar
      items={props.items}
      activeKey={props.activeKey}
      onSelect={props.onSelect}
      brand="Kuschel-Nest"
      brandCaption="Sport"
      brandIcon="dumbbell"
      brandLabel="Kuschel-Nest Sport"
      footer={
        <ProfileEntry active={props.activeRoute === 'einstellungen'} href="/sport/einstellungen" />
      }
    />
  );
}
