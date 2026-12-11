import { setOffline, useAppView, useOffline } from '@housekeeping/api';
import {
  Button,
  Icon,
  List,
  ListRow,
  Screen,
  ScreenHeader,
  Section,
  SwitchRow,
  useBreakpoint,
} from '@housekeeping/ui';
import type { Origin } from '@housekeeping/core';
import { View } from 'react-native';

import { OTHER_EXPERIENCE } from '@/lib/app-variant';
import { authConfig } from '@/lib/auth-config';
import { openOtherApp } from '@/lib/open-link';

import { features } from '@/lib/features';
import { useOpenerBack, useOriginBack } from '@/lib/url-state';

import { manageGroups, SHOWROOM_ENTRY, type ManageEntry } from './manage-entries';
import { useOpenManageEntry } from './navigation';

/** The tabs with ⊞ in the header of their first page. */
const TABS = new Set<Origin>(['uebersicht', 'essen', 'kalender', 'liste', 'haushalt']);

/**
 * "Verwalten" on phones, behind ⊞ in the header of every tab's first page (spec 0005, AC-054):
 * the same entries and blocks as the sidebar on wider screens.
 */
export function ManageScreen() {
  const { isWide, isPhone } = useBreakpoint();
  // Named like its sub pages ("‹ Erleben"), back to the tab it was opened from; from anywhere
  // else (a page under it loaded directly) to the Übersicht (final walk-through 04.12.).
  const opened = useOpenerBack('uebersicht');
  const home = useOriginBack(undefined, 'uebersicht');
  const back = TABS.has(opened.section) ? opened : home;
  const groups = manageGroups(useAppView(), features.aiAgent);
  return (
    <Screen
      testID="manage-screen"
      clearFab={false}
      header={
        <ScreenHeader
          title="Verwalten"
          onBack={back.back}
          backLabel={back.label}
          // Spec 0152, REQ-007 (Entscheidung 4): phones' headers have no room left for „Zu Sport“;
          // wider screens have it beside the household's name in the sidebar.
          right={
            isPhone ? (
              <Button
                label={OTHER_EXPERIENCE.label}
                icon={OTHER_EXPERIENCE.icon}
                variant="secondary"
                size="sm"
                onPress={() => openOtherApp(OTHER_EXPERIENCE.url)}
                testID="experience-switch"
              />
            ) : undefined
          }
        />
      }
    >
      <View style={isWide ? { flexDirection: 'row', gap: 32, flexWrap: 'wrap' } : undefined}>
        {groups.map((group) => (
          <View key={group.key} style={isWide ? { flexBasis: 300, flexGrow: 1 } : undefined}>
            <Section title={group.title} testID={`manage-group-${group.key}`}>
              <List>
                {group.entries.map((entry) => (
                  <EntryRow key={entry.key} entry={entry} />
                ))}
              </List>
            </Section>
          </View>
        ))}
      </View>
      {authConfig.devLogin ? <DevelopmentGroup /> : null}
    </Screen>
  );
}

function EntryRow(props: { entry: ManageEntry }) {
  const open = useOpenManageEntry();
  return (
    <ListRow
      title={props.entry.label}
      leading={<Icon name={props.entry.icon} color="muted" />}
      trailing={<Icon name="chevron-right" size={20} color="muted" />}
      onPress={() => open(props.entry.href)}
      testID={`manage-entry-${props.entry.key}`}
    />
  );
}

/** Only in local development builds (EXPO_PUBLIC_DEV_LOGIN=1, AC-059). */
function DevelopmentGroup() {
  const offline = useOffline();
  return (
    <Section title="Entwicklung" testID="manage-group-dev">
      <List>
        <EntryRow entry={SHOWROOM_ENTRY} />
      </List>
      <View style={{ marginTop: 8 }}>
        <SwitchRow
          label="Offline simulieren"
          description="Kappt die Verbindung zum Server: Lesen und Abhaken gehen weiter."
          value={offline}
          onValueChange={setOffline}
          testID="setting-offline"
        />
      </View>
    </Section>
  );
}
