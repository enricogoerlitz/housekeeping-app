import {
  setOffline,
  useAppView,
  useCurrentMember,
  useHousehold,
  useOffline,
} from '@housekeeping/api';
import {
  Avatar,
  Button,
  Sheet,
  Sidebar,
  Stack,
  SwitchRow,
  Text,
  keyboardFocusRing,
  useHover,
  useTheme,
  type NavItem,
  type SidebarGroup,
} from '@housekeeping/ui';
import { useRouter, type Href } from 'expo-router';
import { useState } from 'react';
import { Pressable, View } from 'react-native';

import { CreateHouseholdForm } from '@/features/household/household-forms';
import { HouseholdList } from '@/features/household/members-screen';
import { manageGroups, SHOWROOM_ENTRY } from '@/features/manage/manage-entries';
import { useOpenManageEntry } from '@/features/manage/navigation';
import { NoticeBell } from '@/features/notices/notice-bell';
import { discardFirst } from '@/features/shell/confirm-dialog';
import { NAVIGATION_LABEL } from '@/features/shell/experience-tabs';
import { useAvatarColor } from '@/features/shell/profile-button';
import { authConfig } from '@/lib/auth-config';
import { useAssistant } from '@/lib/assistant';
import { features } from '@/lib/features';

// The sidebar of tablets and desktops (spec 0005, REQ-010; concept 3.12): household name with ▾,
// the five areas, the always visible group "Verwalten" in three blocks, in development builds
// "Entwicklung", and the avatar for the personal settings at the bottom, the bell of the
// notices beside it (spec 0051).

/** An entry's address as text, for its link (spec 0197, REQ-010). */
function linkOf(href: Href): string {
  if (typeof href === 'string') return href;
  const params = Object.entries(href.params ?? {}).map(([name, value]) => [name, String(value)]);
  const query = new URLSearchParams(params).toString();
  return query ? `${href.pathname}?${query}` : href.pathname;
}

export interface AppSidebarProps {
  items: NavItem[];
  activeKey: string;
  onSelect: (key: string) => void;
  /** The start page of an area, for its link (spec 0197, REQ-010). */
  itemHref: (key: string) => string | undefined;
  /** Tab route that is open, to highlight its "Verwalten" entry and the avatar. */
  activeRoute: string;
}

export function AppSidebar(props: AppSidebarProps) {
  const household = useHousehold();
  const assistant = useAssistant();
  const offline = useOffline();
  const open = useOpenManageEntry();
  const [switching, setSwitching] = useState(false);
  // Spec 0171, REQ-004 (TF-10): a typed "Neuer Haushalt" asks before ✕ drops it.
  const [typed, setTyped] = useState(false);
  const leaveSwitching = () => {
    setSwitching(false);
    setTyped(false);
  };
  const view = useAppView();

  const groups: SidebarGroup[] = [
    {
      key: 'manage',
      title: 'Verwalten',
      blocks: manageGroups(view, features.aiAgent).map((group) =>
        group.entries.map((entry) => ({
          key: entry.key,
          label: entry.label,
          icon: entry.icon,
          active: entry.route !== undefined && entry.route === props.activeRoute,
          onPress: () => open(entry.href),
          href: linkOf(entry.href),
          testID: `nav-manage-${entry.key}`,
        })),
      ),
    },
  ];
  // Only in local development builds (EXPO_PUBLIC_DEV_LOGIN=1, AC-059).
  if (authConfig.devLogin) {
    groups.push({
      key: 'development',
      title: 'Entwicklung',
      blocks: [
        [
          {
            key: SHOWROOM_ENTRY.key,
            label: SHOWROOM_ENTRY.label,
            icon: SHOWROOM_ENTRY.icon,
            onPress: () => open(SHOWROOM_ENTRY.href),
            testID: `nav-manage-${SHOWROOM_ENTRY.key}`,
          },
        ],
      ],
      extra: (
        <View style={{ paddingHorizontal: 12 }}>
          <SwitchRow
            label="Offline simulieren"
            value={offline}
            onValueChange={setOffline}
            testID="nav-manage-offline"
          />
        </View>
      ),
    });
  }

  return (
    <>
      <Sidebar
        label={NAVIGATION_LABEL}
        items={props.items}
        activeKey={props.activeKey}
        onSelect={props.onSelect}
        itemHref={props.itemHref}
        brand={household.name}
        brandLabel={`${household.name}, Haushalt wechseln`}
        onBrandPress={() => setSwitching(true)}
        belowItems={
          features.ai ? (
            <View style={{ marginTop: 16 }}>
              <Button
                label="Assistent"
                icon="sparkles"
                full
                onPress={() => assistant.open()}
                testID="assistant-open"
              />
            </View>
          ) : null
        }
        groups={groups}
        groupsTestID="sidebar-manage"
        footer={
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
            <View style={{ flex: 1, minWidth: 0 }}>
              <ProfileEntry active={props.activeRoute === 'einstellungen'} />
            </View>
            <NoticeBell />
          </View>
        }
      />
      {/* A sheet, not a menu: next to the households it holds the form for a new one. */}
      <Sheet
        visible={switching}
        onClose={() => discardFirst(typed, leaveSwitching)}
        title="Haushalt wechseln"
        testID="household-switch-sheet"
        size="s"
      >
        <Stack gap={16}>
          <HouseholdList testIDPrefix="brand-household" onSwitched={leaveSwitching} />
          <CreateHouseholdForm onDirtyChange={setTyped} />
        </Stack>
      </Sheet>
    </>
  );
}

/**
 * The avatar at the bottom: the personal settings (spec 0005, AC-055); Sport's own at
 * `/sport/einstellungen` (spec 0110, REQ-005).
 */
export function ProfileEntry(props: { active: boolean; href?: '/sport/einstellungen' }) {
  const theme = useTheme();
  const member = useCurrentMember();
  const color = useAvatarColor(props.href !== undefined);
  const router = useRouter();
  const hover = useHover();
  return (
    <Pressable
      testID="profile-button"
      accessibilityRole="button"
      // Spec 0194, REQ-009 (Y11-10): named by what it shows, "Enrico Einstellungen"; the avatar
      // beside the name is hidden from screen readers.
      onPress={() => router.navigate(props.href ?? '/einstellungen')}
      style={(state) => {
        const { hovered, focused } = state as { hovered?: boolean; focused?: boolean };
        return [
          {
            flexDirection: 'row',
            alignItems: 'center',
            gap: 10,
            padding: 8,
            borderRadius: theme.shape.radius.control,
            backgroundColor:
              props.active || hover(hovered) ? theme.colors.surfaceSunken : 'transparent',
          },
          keyboardFocusRing(theme, focused),
        ];
      }}
    >
      <Avatar name={member.name} color={color} size="m" decorative />
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text variant="smallStrong" numberOfLines={1}>
          {member.name}
        </Text>
        <Text variant="caption" color="muted">
          Einstellungen
        </Text>
      </View>
    </Pressable>
  );
}
