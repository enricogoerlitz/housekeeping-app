import {
  deleteBodyProfile,
  useBodyProfiles,
  useCurrentMemberId,
  useMembers,
  useSportColors,
  useToday,
  useWeightEntries,
} from '@housekeeping/api';
import {
  choreDayLabel,
  daysBetween,
  FORMER_MEMBER,
  formatDecimal,
  formatShortDate,
  hasProfileValues,
  maxPulseText,
  profileSummary,
  relativeDayLabel,
  restingPulseText,
  weightChangeText,
  weightEntryText,
  weightHistory,
  weightLine,
  weightText,
  type BodyProfile,
  type Id,
} from '@housekeeping/core';
import {
  Button,
  Chip,
  EmptyState,
  List,
  ListRow,
  Row,
  Screen,
  ScreenHeader,
  Section,
  Stack,
  Surface,
  Text,
  toast,
  TrendLine,
  useBreakpoint,
} from '@housekeeping/ui';
import { useMemo, useState } from 'react';
import { View } from 'react-native';

import { confirmFirst } from '@/features/shell/confirm-dialog';
import { errorMessage, FAILED_MESSAGE } from '@/features/shell/error-message';
import { useOnlineOnly } from '@/features/shell/offline';
import { useOriginBack } from '@/lib/url-state';

import { BodyProfileSheet } from './body-profile-sheet';
import { WeightSheet } from './weight-sheet';

/** The person shown: a member's id, or all former members together (Entscheidung 12). */
type Person = Id | typeof FORMER;
const FORMER = 'former';

/** What the page edits: the own profile, an entry, or a new entry. */
type Editing = { kind: 'profile' } | { kind: 'weight'; entryId?: Id };

/**
 * „Körper“ (spec 0133, REQ-004): for one person — me first — the newest weight with its change,
 * the line of the weight over time, the entries and the Körperdaten. Everyone in the household
 * sees everyone; only the own data can be changed (REQ-001, REQ-003), a former member's only
 * deleted (REQ-008). Reading works offline; writing needs the network.
 */
export function BodyScreen() {
  const { isPhone } = useBreakpoint();
  const me = useCurrentMemberId();
  const members = useMembers();
  const profiles = useBodyProfiles();
  const entries = useWeightEntries();
  const colors = useSportColors();
  const today = useToday();
  const online = useOnlineOnly();
  const { label: backLabel, back } = useOriginBack(undefined, 'koerper', {
    label: 'Einstellungen',
    href: '/sport/einstellungen',
  });
  const [person, setPerson] = useState<Person>(me);
  const [editing, setEditing] = useState<Editing | undefined>();

  const hasFormer =
    profiles.some((profile) => profile.memberId === null) ||
    entries.some((entry) => entry.memberId === null);
  const people = useMemo(() => {
    const ordered = [
      ...members.filter((member) => member.id === me),
      ...members.filter((member) => member.id !== me),
    ].map((member) => ({ key: member.id as Person, label: member.name, dot: colors[member.id] }));
    return hasFormer
      ? [...ordered, { key: FORMER as Person, label: FORMER_MEMBER, dot: undefined }]
      : ordered;
  }, [members, me, colors, hasFormer]);
  const shownPerson = people.some((each) => each.key === person) ? person : me;
  const memberId = shownPerson === FORMER ? null : shownPerson;
  const own = memberId === me;
  const history = useMemo(() => weightHistory(entries, memberId), [entries, memberId]);
  const personProfiles = profiles.filter((profile) => profile.memberId === memberId);
  const addWeight = () => setEditing({ kind: 'weight' });

  const header = (
    <ScreenHeader
      title="Körper"
      backLabel={isPhone ? backLabel : undefined}
      onBack={isPhone ? back : undefined}
      right={
        own && !isPhone ? (
          <Button
            label="Gewicht eintragen"
            icon="plus"
            disabled={online.disabled}
            hint={online.hint}
            onPress={addWeight}
            testID="body-add-weight"
          />
        ) : undefined
      }
      testID="sport-body-header"
    />
  );

  const weight = (
    <WeightPart
      history={history}
      own={own}
      color={memberId ? colors[memberId] : undefined}
      today={today}
      onAdd={addWeight}
      onOpen={(entryId) => setEditing({ kind: 'weight', entryId })}
      addDisabled={online.disabled}
      addHint={online.hint}
      showAdd={isPhone}
    />
  );
  const profile = (
    <ProfilePart
      profiles={personProfiles}
      own={own}
      former={memberId === null}
      today={today}
      onEdit={() => setEditing({ kind: 'profile' })}
      editDisabled={online.disabled}
      editHint={online.hint}
    />
  );

  return (
    <Screen testID="sport-body" header={header}>
      <Stack gap={24}>
        {people.length > 1 ? (
          <Row wrap gap={8}>
            {people.map((each) => (
              <Chip
                key={each.key}
                label={each.label}
                dot={each.dot}
                selected={shownPerson === each.key}
                onPress={() => setPerson(each.key)}
                testID={`body-person-${each.key}`}
              />
            ))}
          </Row>
        ) : null}
        {online.hint ? (
          <Text variant="small" color="warn" testID="body-offline">
            {online.hint}
          </Text>
        ) : null}
        {isPhone ? (
          <Stack gap={24}>
            {weight}
            {profile}
          </Stack>
        ) : (
          <View style={{ flexDirection: 'row', gap: 24, alignItems: 'flex-start' }}>
            <View style={{ flex: 3, minWidth: 0 }}>{weight}</View>
            <View style={{ flex: 2, minWidth: 0 }}>{profile}</View>
          </View>
        )}
      </Stack>
      {editing?.kind === 'weight' ? (
        <WeightSheet entryId={editing.entryId} onClose={() => setEditing(undefined)} />
      ) : null}
      {editing?.kind === 'profile' ? (
        <BodyProfileSheet
          profile={profiles.find((candidate) => candidate.memberId === me)}
          onClose={() => setEditing(undefined)}
        />
      ) : null}
    </Screen>
  );
}

/** „Gewicht“: the newest value and its change, the line from two entries on, the entries. */
function WeightPart(props: {
  history: ReturnType<typeof weightHistory>;
  own: boolean;
  color: string | undefined;
  today: string;
  onAdd: () => void;
  onOpen: (entryId: Id) => void;
  addDisabled: boolean;
  addHint: string | undefined;
  showAdd: boolean;
}) {
  const { history } = props;
  const last = history.at(-1);
  const first = history[0];
  const addButton = props.own ? (
    <Button
      label="Gewicht eintragen"
      icon="plus"
      variant="secondary"
      disabled={props.addDisabled}
      hint={props.addHint}
      onPress={props.onAdd}
      testID="body-add-weight-inline"
    />
  ) : null;
  if (!last || !first) {
    return (
      <Section title="Gewicht" testID="body-weight">
        <EmptyState
          icon="weight"
          title="Noch kein Gewicht"
          text={
            props.own
              ? 'Trag dein Gewicht ein, wann du willst – hier siehst du dann den Verlauf.'
              : 'Hier steht der Verlauf, sobald Gewicht eingetragen ist.'
          }
          testID="body-weight-empty"
        >
          {addButton}
        </EmptyState>
      </Section>
    );
  }
  const line = weightLine(history);
  const values = line.map((entry) => entry.weightKg);
  const change = weightChangeText(history);
  const min = Math.min(...values);
  const max = Math.max(...values);
  return (
    <Section title="Gewicht" testID="body-weight">
      <Stack gap={16}>
        <Surface>
          <Stack gap={12}>
            <View>
              <Text variant="display" testID="body-weight-last">
                {weightText(last.weightKg)}
              </Text>
              <Text variant="small" color="muted" testID="body-weight-change">
                {[relativeDayLabel(last.date, props.today), change].filter(Boolean).join(' · ')}
              </Text>
            </View>
            <TrendLine
              points={line.map((entry) => ({
                x: daysBetween(first.date, entry.date),
                y: entry.weightKg,
              }))}
              labels={{
                min: formatDecimal(min),
                max: formatDecimal(max),
                start: formatShortDate(first.date),
                end: formatShortDate(last.date),
              }}
              label={`Gewicht von ${formatDecimal(line[0]?.weightKg ?? first.weightKg)} auf ${weightText(last.weightKg)}, ${formatShortDate(first.date)} bis ${formatShortDate(last.date)}`}
              color={props.color}
              testID="body-weight-line"
            />
          </Stack>
        </Surface>
        {props.showAdd ? addButton : null}
        <List>
          {[...history].reverse().map((entry) => (
            <ListRow
              key={entry.id}
              title={weightEntryText(entry)}
              subtitle={choreDayLabel(entry.date, props.today)}
              onPress={() => props.onOpen(entry.id)}
              testID={`body-weight-${entry.id}`}
            />
          ))}
        </List>
      </Stack>
    </Section>
  );
}

/** „Körperdaten“ of the person; a former member's profiles can only be deleted. */
function ProfilePart(props: {
  profiles: BodyProfile[];
  own: boolean;
  former: boolean;
  today: string;
  onEdit: () => void;
  editDisabled: boolean;
  editHint: string | undefined;
}) {
  const shown = props.profiles.length === 0 ? [undefined] : props.profiles;
  return (
    <Section
      title="Körperdaten"
      action={
        props.own ? (
          <Button
            label="Bearbeiten"
            icon="pencil"
            variant="link"
            disabled={props.editDisabled}
            hint={props.editHint}
            onPress={props.onEdit}
            accessibilityLabel="Körperdaten bearbeiten"
            testID="body-profile-edit"
          />
        ) : undefined
      }
      testID="body-profile"
    >
      <Stack gap={12}>
        {shown.map((profile, index) => (
          <ProfileCard
            key={profile?.id ?? index}
            profile={profile}
            former={props.former}
            today={props.today}
            deleteDisabled={props.editDisabled}
            deleteHint={props.editHint}
          />
        ))}
      </Stack>
    </Section>
  );
}

function ProfileCard(props: {
  profile: BodyProfile | undefined;
  former: boolean;
  today: string;
  deleteDisabled: boolean;
  deleteHint: string | undefined;
}) {
  const { profile } = props;
  const lines = [
    profileSummary(profile),
    restingPulseText(profile),
    maxPulseText(profile, props.today),
  ].filter((line): line is string => line !== undefined && line !== '');
  const remove = () => {
    if (!profile) return;
    confirmFirst({
      title: 'Körperdaten löschen?',
      message: `Die Körperdaten von „${FORMER_MEMBER}“ gehen für alle. Das lässt sich nicht rückgängig machen.`,
      confirmLabel: 'Löschen',
      testID: 'body-profile-delete-confirm',
      onConfirm: () => {
        try {
          deleteBodyProfile(profile.id);
        } catch (caught) {
          return errorMessage(caught, FAILED_MESSAGE);
        }
        toast.show({ message: 'Körperdaten gelöscht' });
        return undefined;
      },
    });
  };
  return (
    <Surface testID={profile ? `body-profile-${profile.id}` : 'body-profile-empty'}>
      <Stack gap={6}>
        {hasProfileValues(profile) ? (
          lines.map((line) => (
            <Text key={line} testID="body-profile-line">
              {line}
            </Text>
          ))
        ) : (
          <Text color="muted">Noch keine Körperdaten</Text>
        )}
        {props.former && profile ? (
          <Button
            label="Körperdaten löschen"
            icon="trash"
            variant="link"
            quiet
            disabled={props.deleteDisabled}
            hint={props.deleteHint}
            onPress={remove}
            testID="body-profile-delete"
          />
        ) : null}
      </Stack>
    </Surface>
  );
}
