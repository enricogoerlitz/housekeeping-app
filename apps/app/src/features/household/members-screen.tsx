import {
  activeHousehold,
  switchHousehold,
  useActiveHouseholdId,
  useHouseholdsMap,
} from '@housekeeping/api';
import {
  Icon,
  IconButton,
  List,
  ListRow,
  openKeyboardNow,
  Screen,
  ScreenHeader,
  Section,
  Stack,
  Text,
  afterSheetLeaves,
  crossfadeScreen,
  toast,
  useBreakpoint,
} from '@housekeeping/ui';
import type { RefObject } from 'react';
import { View } from 'react-native';

import { useOnlineOnly } from '@/features/shell/offline';
import { useOriginBack, usePageParams } from '@/lib/url-state';

import { CreateHouseholdForm, InviteForm, MemberList, MyInvitations } from './household-forms';
import { DeleteHouseholdBlock, RenameHouseholdSheet } from './household-sheets';

/** Spec 0171, REQ-001: the switch did not take; nothing claims it did. */
const SWITCH_FAILED = 'Wechseln hat nicht geklappt – bitte noch einmal.';

/**
 * "Verwalten" → "Haushalt & Mitglieder" (spec 0005, AC-056): the active household with its
 * members and invitations, invitations to me, and the other households. Moved from the settings;
 * the actions behave as in spec 0003, AC-008 to AC-010.
 */
export function MembersScreen() {
  // Spec 0197, REQ-001: two columns only from the split width.
  const { split: isWide } = useBreakpoint();
  const households = useHouseholdsMap();
  const activeId = useActiveHouseholdId();
  const active = households[activeId]?.household;
  const online = useOnlineOnly();
  const address = usePageParams('mitglieder');
  // "‹ Verwalten", or the page it was opened from with `von` (spec 0031, REQ-036).
  const back = useOriginBack(address.params.von, 'verwalten');
  const renaming = address.params.fenster === 'umbenennen';

  const members = (
    <Section title="Mitglieder" testID="settings-household">
      <Stack gap={14}>
        <MemberList />
        <InviteForm />
        <DeleteHouseholdBlock />
      </Stack>
    </Section>
  );
  const others = (
    <>
      <MyInvitations />
      <Section title="Haushalte" testID="members-households">
        <Stack gap={14}>
          <HouseholdList />
          <CreateHouseholdForm />
        </Stack>
      </Section>
    </>
  );

  return (
    <Screen
      testID="members-screen"
      clearFab={false}
      header={
        <ScreenHeader
          title={active?.name ?? 'Haushalt'}
          kicker="Haushalt & Mitglieder"
          {...back.header}
          right={
            <IconButton
              icon="pencil"
              label="Haushalt umbenennen"
              variant="soft"
              disabled={online.disabled}
              hint={online.hint}
              onPress={() => {
                // "Name" has the cursor (iPhone: the keyboard with the tap).
                // Spec 0199, REQ-001: with the name field's suggestion bar at once.
                openKeyboardNow({ autoCorrect: true });
                address.open({ fenster: 'umbenennen' });
              }}
              testID="household-rename"
            />
          }
        />
      }
    >
      {renaming ? (
        <RenameHouseholdSheet onClose={() => address.close({ fenster: undefined })} />
      ) : null}
      {isWide ? (
        <View style={{ flexDirection: 'row', gap: 32, alignItems: 'flex-start' }}>
          <View style={{ flex: 1, minWidth: 0 }}>{members}</View>
          <View style={{ flex: 1, minWidth: 0, gap: 16 }}>{others}</View>
        </View>
      ) : (
        <View style={{ gap: 16 }}>
          {members}
          {others}
        </View>
      )}
    </Screen>
  );
}

/**
 * Every household of mine; choosing another one switches to it (spec 0003, AC-011). Also in the
 * sidebar's "Haushalt wechseln" (AC-057), there with its own test ids.
 */
export function HouseholdList(props: {
  testIDPrefix?: string;
  onSwitched?: () => void;
  /** Something on the page behind the window: the page crossfades to the household (U-37). */
  pageAnchor?: RefObject<unknown>;
}) {
  const households = useHouseholdsMap();
  const activeId = useActiveHouseholdId();
  const prefix = props.testIDPrefix ?? 'household';
  return (
    <List testID={`${prefix}-list`}>
      {Object.values(households).map((data) => {
        const active = data.household.id === activeId;
        const count = data.household.memberIds.length;
        return (
          <ListRow
            key={data.household.id}
            title={data.household.name}
            subtitle={`${count} ${count === 1 ? 'Mitglied' : 'Mitglieder'}${active ? ' · aktiv' : ''}`}
            leading={<Icon name="house" color={active ? 'accent' : 'muted'} />}
            trailing={
              active ? (
                <Icon
                  name="check"
                  color="accent"
                  testID={`${prefix}-${data.household.id}-active`}
                />
              ) : (
                <Text variant="smallStrong" color="accent">
                  Wechseln
                </Text>
              )
            }
            accessibilityLabel={
              active ? `${data.household.name}, aktiv` : `Zu ${data.household.name} wechseln`
            }
            onPress={() => {
              if (active) return;
              const id = data.household.id;
              let switched = false;
              const switchNow = () => {
                switched = switchHousehold(id);
              };
              // Spec 0171, REQ-001 (BL-02): said only when it is the active household as the
              // toast shows.
              const tell = () =>
                toast.show({
                  message:
                    switched && activeHousehold() === id
                      ? `Du bist jetzt in „${data.household.name}“`
                      : SWITCH_FAILED,
                });
              if (!props.onSwitched) {
                switchNow();
                tell();
                return;
              }
              // In a window: the page behind changes under a copy of itself while the window
              // goes, and the copy fades as soon as the window is out (spec 0090, REQ-010; spec
              // 0116, REQ-003). The toast comes once the copy is gone, at its place on the new
              // page (spec 0171, REQ-010, BL-07; replaces N-18 here).
              props.onSwitched();
              crossfadeScreen(
                props.pageAnchor?.current,
                switchNow,
                undefined,
                afterSheetLeaves,
                tell,
              );
            }}
            testID={`${prefix}-${data.household.id}`}
          />
        );
      })}
    </List>
  );
}
