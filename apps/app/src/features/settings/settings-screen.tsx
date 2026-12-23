import {
  setAppView,
  syncNow,
  useAppView,
  useCurrentMember,
  useHousehold,
  useHouseholdClock,
  useSyncState,
} from '@housekeeping/api';
import {
  dietPreferenceLabel,
  syncDoneAnnouncement,
  syncRow,
  type AppView,
} from '@housekeeping/core';
import {
  announce,
  Avatar,
  Button,
  ChoiceChips,
  Icon,
  IconButton,
  List,
  ListDetail,
  ListRow,
  Screen,
  ScreenHeader,
  Section,
  Stack,
  SwitchRow,
  Text,
  toast,
  useBreakpoint,
} from '@housekeeping/ui';
import { useState } from 'react';
import { View } from 'react-native';

import { SearchIndexSettings } from '@/features/ai-agent/search-index';
import { SportColorChoice, SportReminderSection } from '@/features/sport/sport-settings';
import { useSignedInEmail } from '@/features/household/household-forms';
import { useOnlineOnly } from '@/features/shell/offline';
import { ScrollColumn } from '@/features/shell/scroll-column';
import { OTHER_EXPERIENCE } from '@/lib/app-variant';
import { ownAppVersion } from '@/lib/app-version';
import { features } from '@/lib/features';
import { openOtherApp } from '@/lib/open-link';
import { useOpenerBack, usePageParams } from '@/lib/url-state';
import { useSettings, type AppearancePreference } from '@/lib/settings';

import { DeleteAccountButton } from './delete-account';
import { ProfileSheet } from './profile-sheet';
import { useSignOut } from './sign-out';
import { ThemePicker } from './theme-picker';
import { errorMessage } from '@/features/shell/error-message';

export type SettingsSection = 'profile' | 'appearance' | 'ai' | 'reminder';

/** The section in the address, `?abschnitt=…` (spec 0019, REQ-014). */
const SECTION_OF_SLUG = {
  profil: 'profile',
  darstellung: 'appearance',
  ki: 'ai',
  // Spec 0152, REQ-006: Sport only.
  erinnerung: 'reminder',
} as const satisfies Record<string, SettingsSection>;
const SLUG_OF_SECTION = {
  profile: 'profil',
  appearance: 'darstellung',
  ai: 'ki',
  reminder: 'erinnerung',
} as const satisfies Record<SettingsSection, keyof typeof SECTION_OF_SLUG>;

/** Spec 0078: the section is there for the agent's search too; the switches only with `ai`. */
const hasAiSection = features.ai || features.aiAgent;

const SECTION_TITLES: Record<SettingsSection, string> = {
  profile: 'Profil',
  appearance: 'Darstellung',
  ai: 'KI',
  reminder: 'Erinnerung',
};

/**
 * The personal settings behind the avatar (spec 0005, AC-055): profile, appearance, AI, sign-out.
 * Everything about the household is under "Verwalten". Phones show the sections one below the
 * other; from tablet width the settings are a list with the chosen section beside it. Spec 0051:
 * "Benachrichtigungen" is gone with Web Push; notices live behind the bell.
 */
export function SettingsScreen(props: { experience?: 'home' | 'sport' }) {
  // Spec 0110, REQ-005; spec 0152, REQ-006 (S-18): Sport's settings hold only what is personal —
  // profile without diet, colour and appearance, the weight reminder, sign-out and „Zu Zuhause“;
  // nothing of Zuhause (view, theme, AI) and no content pages.
  const sport = props.experience === 'sport';
  const withAi = hasAiSection && !sport;
  // Spec 0197, REQ-001: the sections side by side only from the split width.
  const { split } = useBreakpoint();
  const address = usePageParams('einstellungen');
  const slug = address.params.abschnitt;
  const chosen: SettingsSection = slug ? SECTION_OF_SLUG[slug] : 'profile';
  const setChosen = (next: SettingsSection) =>
    address.replace({ abschnitt: next === 'profile' ? undefined : SLUG_OF_SECTION[next] });

  // Named like every other page, back where it was opened from (review 03.12., finding 44).
  const back = useOpenerBack(sport ? 'sport' : 'verwalten');
  const header = <ScreenHeader title="Einstellungen" {...back.header} />;

  if (!split) {
    return (
      <Screen testID="settings" clearFab={false} header={header}>
        <ProfileSection withSignOut sport={sport} />
        <AppearanceSection sport={sport} />
        {sport ? <SportReminderSection /> : null}
        {withAi ? <AiSection /> : null}
        <ExperienceLink />
        <VersionLine />
      </Screen>
    );
  }

  const sections: SettingsSection[] = [
    'profile',
    'appearance',
    ...(sport ? (['reminder'] as const) : []),
    ...(withAi ? (['ai'] as const) : []),
  ];
  // A section this app does not have (e.g. „KI“ in Sport) shows the profile.
  const shown = sections.includes(chosen) ? chosen : 'profile';
  return (
    <Screen
      testID="settings"
      clearFab={false}
      header={header}
      scroll={false}
      style={{ flex: 1, paddingBottom: 0 }}
    >
      <ListDetail
        detailKey={shown}
        list={
          <ScrollColumn>
            <Stack gap={16}>
              <SettingsList sections={sections} chosen={shown} onChoose={setChosen} />
              <ExperienceLink />
              <VersionLine />
            </Stack>
          </ScrollColumn>
        }
        detail={
          shown === 'profile' ? (
            <ProfileSection sport={sport} />
          ) : shown === 'appearance' ? (
            <AppearanceSection sport={sport} />
          ) : shown === 'reminder' ? (
            <SportReminderSection />
          ) : (
            <AiSection />
          )
        }
        placeholder={{ icon: 'settings', title: 'Wähl links eine Einstellung' }}
        testID="settings-split"
      />
    </Screen>
  );
}

/** The list on the left (tablet and desktop): the sections, then "Abmelden". */
function SettingsList(props: {
  sections: SettingsSection[];
  chosen: SettingsSection;
  onChoose: (section: SettingsSection) => void;
}) {
  const signOut = useSignOut();
  return (
    <>
      <List>
        {props.sections.map((section) => (
          <ListRow
            key={section}
            title={SECTION_TITLES[section]}
            selected={section === props.chosen}
            onPress={() => props.onChoose(section)}
            testID={`settings-nav-${section}`}
          />
        ))}
        <ListRow
          title="Abmelden"
          leading={<Icon name="log-out" color="muted" />}
          hint="Meldet dich ab und löscht die Daten auf diesem Gerät"
          onPress={signOut.request}
          testID="settings-sign-out"
        />
      </List>
      {signOut.dialog}
    </>
  );
}

function ProfileSection(props: { withSignOut?: boolean; sport?: boolean }) {
  const me = useCurrentMember();
  const email = useSignedInEmail();
  const signOut = useSignOut();
  const online = useOnlineOnly();
  const address = usePageParams('einstellungen');
  const editing = address.params.fenster === 'profil';
  return (
    <Section title="Profil" testID="settings-profile">
      <Stack gap={12}>
        <List>
          <ListRow
            title={me.name}
            // Spec 0152, AC-018: no diet in Sport.
            subtitle={[
              email,
              props.sport ? undefined : `Ernährung: ${dietPreferenceLabel(me.dietPreference)}`,
            ]
              .filter(Boolean)
              .join(' · ')}
            leading={<Avatar name={me.name} color={me.color} size="m" />}
            trailing={
              <IconButton
                icon="pencil"
                label="Profil bearbeiten"
                disabled={online.disabled}
                hint={online.hint}
                onPress={() => address.open({ fenster: 'profil' })}
                testID="profile-edit"
              />
            }
            testID="profile-current"
          />
        </List>
        {editing ? (
          <ProfileSheet
            email={email}
            sport={props.sport}
            onClose={() => address.close({ fenster: undefined })}
          />
        ) : null}
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
          {/* From tablet width "Abmelden" is the last row of the list on the left. */}
          {props.withSignOut ? (
            <Button
              label="Abmelden"
              icon="log-out"
              variant="ghost"
              size="sm"
              hint="Meldet dich ab und löscht die Daten auf diesem Gerät"
              onPress={signOut.request}
              testID="settings-sign-out"
            />
          ) : null}
          <SyncLine />
        </View>
        {/* Spec 0222: last in the section, away from "Abmelden". */}
        <View style={{ alignItems: 'flex-start' }}>
          <DeleteAccountButton />
        </View>
        {signOut.dialog}
      </Stack>
    </Section>
  );
}

/**
 * „Zu Sport“ in Housekeeping, „Zu Zuhause“ in Sport (spec 0110, REQ-004): the other build's address
 * of this environment. The only switch between the two; from an installed web app it opens the
 * browser or the other installed app.
 */
function ExperienceLink() {
  return (
    <View style={{ alignItems: 'flex-start' }}>
      <Button
        label={OTHER_EXPERIENCE.label}
        icon={OTHER_EXPERIENCE.icon}
        variant="secondary"
        size="sm"
        onPress={() => openOtherApp(OTHER_EXPERIENCE.url)}
        testID="settings-other-experience"
      />
    </View>
  );
}

/** „Version 2026.12.4“ at the very bottom (spec 0014, AC-021); locally „Version dev“. */
function VersionLine() {
  return (
    <Text variant="caption" color="muted" align="center" testID="settings-version">
      Version {ownAppVersion}
    </Text>
  );
}

/**
 * „Zuletzt abgeglichen: heute, 16:58 · Jetzt abgleichen“ (spec 0027, REQ-010): a button that sends
 * what waits and then pulls; a second tap while it runs starts nothing. Offline it is greyed out.
 */
function SyncLine() {
  const sync = useSyncState();
  const household = useHousehold();
  const online = useOnlineOnly();
  const [syncing, setSyncing] = useState(false);
  const clock = useHouseholdClock();
  const row = syncRow({
    lastSyncedAt: sync.lastSyncedAt,
    syncing,
    now: clock().now,
    timeZone: household.timeZone,
  });
  const run = async () => {
    if (syncing) return;
    setSyncing(true);
    try {
      await syncNow();
      // Spec 0205, REQ-008 (Y12-10): screen readers hear that it is done; the row only changes
      // its time.
      announce(syncDoneAnnouncement(clock().now, household.timeZone));
    } catch (error) {
      toast.show({
        message: errorMessage(error),
      });
    } finally {
      setSyncing(false);
    }
  };
  // The status reads in grey; only "Jetzt abgleichen" is the link (review 0003, B-13).
  return (
    <View
      style={{
        maxWidth: '100%',
        flexDirection: 'row',
        flexWrap: 'wrap',
        alignItems: 'center',
        columnGap: 6,
      }}
      testID="sync-row"
    >
      <Text variant="small" color="muted" testID="sync-status">
        {`${row.status} ·`}
      </Text>
      <Button
        label={row.action}
        accessibilityLabel={row.accessibilityLabel}
        variant="link"
        size="sm"
        disabled={online.disabled}
        hint={online.hint}
        onPress={() => void run()}
        testID="sync-last"
      />
    </View>
  );
}

/**
 * Spec 0067, REQ-001: "Normal" or "KI zuerst" for this person only (AC-002); offline greyed out
 * with the usual hint, the chosen view stays (AC-003).
 */
function ViewChoice() {
  const view = useAppView();
  const online = useOnlineOnly();
  const choose = (next: AppView) => {
    if (next === view) return;
    try {
      setAppView(next);
    } catch (error) {
      toast.show({ message: errorMessage(error) });
    }
  };
  return (
    <Stack gap={8}>
      <Text variant="smallStrong">Ansicht</Text>
      <ChoiceChips<AppView>
        label="Ansicht"
        value={view}
        onChange={choose}
        disabled={online.disabled}
        hint={online.hint}
        options={[
          // Spec 0187, REQ-009 (B10-09): German words of the glossary, where the agent stands and
          // which area stays in the bar.
          { value: 'normal', label: 'Standard' },
          { value: 'ai_first', label: 'KI Mitte · Liste' },
          { value: 'ai_first_2', label: 'KI Mitte · Haushalt' },
          { value: 'ai_second_1', label: 'KI rechts · Liste' },
          { value: 'ai_second_2', label: 'KI rechts · Haushalt' },
        ]}
        testID="app-view"
      />
      <Text variant="small" color="muted" testID="app-view-hint">
        {VIEW_HINTS[view]} Gilt nur für dich.
      </Text>
      {online.disabled && online.hint ? (
        <Text variant="small" color="warn" testID="app-view-offline">
          {online.hint}
        </Text>
      ) : null}
    </Stack>
  );
}

// Spec 0069, REQ-004/REQ-010: what each view puts where.
const VIEW_HINTS: Record<AppView, string> = {
  normal: '„KI-Agent“ erreichst du über ⊞ Verwalten.',
  ai_first: '„KI-Agent“ steht in der Mitte der Leiste. „Haushalt“ findest du unter ⊞.',
  ai_first_2: '„KI-Agent“ steht in der Mitte der Leiste. „Liste“ findest du unter ⊞.',
  ai_second_1: '„KI-Agent“ steht rechts in der Leiste. „Haushalt“ findest du unter ⊞.',
  ai_second_2: '„KI-Agent“ steht rechts in der Leiste. „Liste“ findest du unter ⊞.',
};

function AppearanceSection(props: { sport?: boolean }) {
  const settings = useSettings();
  return (
    <Section title="Darstellung" testID="settings-appearance">
      <Stack gap={14}>
        {features.aiAgent && !props.sport ? <ViewChoice /> : null}
        {props.sport ? <SportColorChoice /> : <ThemePicker />}
        <Stack gap={8}>
          <Text variant="smallStrong">Erscheinungsbild</Text>
          <ChoiceChips<AppearancePreference>
            label="Erscheinungsbild"
            value={settings.appearance}
            onChange={(appearance) => settings.update({ appearance })}
            options={[
              { value: 'system', label: 'System' },
              { value: 'light', label: 'Hell' },
              { value: 'dark', label: 'Dunkel' },
            ]}
            testID="appearance"
          />
        </Stack>
      </Stack>
    </Section>
  );
}

function AiSection() {
  return (
    <Section title="KI" testID="settings-ai">
      <Stack gap={4}>
        {features.aiAgent ? <SearchIndexSettings /> : null}
        {features.ai ? <AiSwitches /> : null}
      </Stack>
    </Section>
  );
}

function AiSwitches() {
  const settings = useSettings();
  return (
    <>
      <SwitchRow
        label="KI-Suche in Rezepten"
        description="Versteht Suchen wie „was Schnelles mit Tofu“."
        value={settings.aiSearch}
        onValueChange={(aiSearch) => settings.update({ aiSearch })}
        testID="setting-ai-search"
      />
      <SwitchRow
        label="KI-Hilfe beim Anlegen"
        description="Schlägt beim Anlegen von Rezepten und Artikeln Werte vor."
        value={settings.aiAssist}
        onValueChange={(aiAssist) => settings.update({ aiAssist })}
        testID="setting-ai-assist"
      />
      <Text variant="small" color="muted">
        Wird nur auf diesem Gerät gespeichert. Die KI arbeitet nur, wenn du sie einschaltest oder
        fragst.
      </Text>
    </>
  );
}
