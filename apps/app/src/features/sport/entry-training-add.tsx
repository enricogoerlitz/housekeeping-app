import {
  addEveryoneToTraining,
  addTrainingToEntry,
  sharedTrainingToOpen,
  useCurrentMemberId,
  useMembers,
  useSportColors,
  useSportTypes,
  useWorkouts,
  useWorkoutTemplates,
} from '@housekeeping/api';
import {
  compactSportKeys,
  entryLinkFields,
  recentSportKeys,
  SPORT_TYPES,
  sportTypeOf,
  sportUsesExercises,
  startSportKeys,
  templateChoices,
  type Id,
  type MealPlanEntry,
} from '@housekeeping/core';
import {
  Button,
  Chip,
  GroupLabel,
  Icon,
  List,
  ListRow,
  Row,
  Sheet,
  Stack,
  Text,
  toast,
} from '@housekeeping/ui';
import { useMemo, useState } from 'react';

import { useOnlineOnly } from '@/features/shell/offline';

import { firstName, sharedStartedText, sportIcon, useMemberNames } from './sport-labels';

type ForWhom = { kind: 'me' } | { kind: 'member'; id: Id } | { kind: 'together' };

/**
 * „Training hinzufügen“ (spec 0160, REQ-002): a small sheet at an entry or Termin of Zuhause: for
 * whom, which Sportart (that of the activity preset) and a Vorlage or „Leer“; it plans the training
 * at this entry. Online only, as every write of Zuhause.
 */
function AddTrainingSheet(props: {
  entry: MealPlanEntry;
  sportKeys: readonly string[];
  visible: boolean;
  onClose: () => void;
}) {
  const { entry } = props;
  const workouts = useWorkouts();
  const sportTypes = useSportTypes();
  const members = useMembers();
  const colors = useSportColors();
  const me = useCurrentMemberId();
  const names = useMemberNames();
  const online = useOnlineOnly();
  const templates = useWorkoutTemplates();
  const others = members.filter((member) => member.id !== me);
  const [forWhom, setForWhom] = useState<ForWhom>({ kind: 'me' });
  const memberId = forWhom.kind === 'member' ? forWhom.id : me;
  const recent = useMemo(() => recentSportKeys(workouts, SPORT_TYPES.length), [workouts]);
  const sportKeys = startSportKeys(props.sportKeys, recent);
  const [pickedSport, setSport] = useState<string>();
  const sportKey = pickedSport ?? props.sportKeys[0] ?? recent[0] ?? SPORT_TYPES[0]?.key;
  const [allSports, setAllSports] = useState(false);
  const shown = allSports ? sportKeys : compactSportKeys(sportKeys, sportKey);
  const offered = useMemo(
    () =>
      sportKey !== undefined && sportUsesExercises(sportKey, sportTypes)
        ? templateChoices(templates, sportKey, workouts)
        : [],
    [templates, sportKey, workouts, sportTypes],
  );
  const [pickedTemplate, setTemplate] = useState<Id>();
  const template = offered.find((item) => item.id === pickedTemplate);
  const [error, setError] = useState<string>();

  const add = async () => {
    if (sportKey === undefined || memberId === undefined) return;
    try {
      // Spec 0230, REQ-001: the shared training of this Termin is there already: no second pair.
      const link = entryLinkFields(entry);
      if (forWhom.kind === 'together' && entry.date !== null) {
        const shared = await sharedTrainingToOpen({ date: entry.date, sportKey, link });
        if (shared) {
          toast.show({ message: sharedStartedText(shared, me, names) });
          props.onClose();
          return;
        }
      }
      const created = addTrainingToEntry({
        entry,
        sportKey,
        name: template?.name ?? null,
        memberId,
        exercises: template?.exercises,
      });
      if (forWhom.kind === 'together') addEveryoneToTraining(created.id);
      props.onClose();
    } catch (caught) {
      setError(
        caught instanceof Error && caught.name === 'Error'
          ? caught.message
          : 'Das Training ließ sich nicht anlegen.',
      );
    }
  };

  return (
    <Sheet
      visible={props.visible}
      onClose={props.onClose}
      title="Training hinzufügen"
      size="m"
      testID="entry-training-add-sheet"
      actions={{
        primary: {
          label: 'Hinzufügen',
          onPress: () => void add(),
          disabled: online.disabled || sportKey === undefined,
          hint: online.hint,
          testID: 'entry-training-add-submit',
        },
      }}
    >
      <Stack gap={20}>
        {others.length > 0 ? (
          <Stack gap={8}>
            <GroupLabel>Für</GroupLabel>
            <Row wrap gap={8}>
              <Chip
                label="Ich"
                dot={me ? colors[me] : undefined}
                selected={forWhom.kind === 'me'}
                onPress={() => setForWhom({ kind: 'me' })}
                testID="entry-training-add-for-me"
              />
              {others.map((member) => (
                <Chip
                  key={member.id}
                  label={firstName(member.name)}
                  dot={colors[member.id]}
                  selected={forWhom.kind === 'member' && forWhom.id === member.id}
                  onPress={() => setForWhom({ kind: 'member', id: member.id })}
                  testID={`entry-training-add-for-${member.id}`}
                />
              ))}
              <Chip
                label="Gemeinsam"
                icon="users"
                selected={forWhom.kind === 'together'}
                onPress={() => setForWhom({ kind: 'together' })}
                testID="entry-training-add-for-together"
              />
            </Row>
          </Stack>
        ) : null}
        <Stack gap={8}>
          <GroupLabel>Sportart</GroupLabel>
          <Row wrap gap={8}>
            {shown.map((key) => {
              const sport = sportTypeOf(key, sportTypes);
              return (
                <Chip
                  key={key}
                  label={sport.name}
                  icon={sportIcon(sport.icon)}
                  selected={sportKey === key}
                  onPress={() => {
                    setSport(key);
                    setTemplate(undefined);
                  }}
                  testID={`entry-training-add-sport-${key}`}
                />
              );
            })}
            {shown.length < sportKeys.length ? (
              <Chip label="Mehr …" icon="ellipsis" onPress={() => setAllSports(true)} />
            ) : null}
          </Row>
        </Stack>
        <Stack gap={8}>
          <GroupLabel>Womit</GroupLabel>
          <List testID="entry-training-add-templates">
            {[
              <ListRow
                key="empty"
                title="Leer"
                trailing={!template ? <Icon name="check" size={18} color="accent" /> : undefined}
                selected={!template}
                onPress={() => setTemplate(undefined)}
                testID="entry-training-add-empty"
              />,
              ...offered.map((item) => (
                <ListRow
                  key={item.id}
                  title={item.name}
                  subtitle={
                    item.exercises.length === 1 ? '1 Übung' : `${item.exercises.length} Übungen`
                  }
                  leading={<Icon name="star" size={18} color="accent" />}
                  trailing={
                    template?.id === item.id ? (
                      <Icon name="check" size={18} color="accent" />
                    ) : undefined
                  }
                  selected={template?.id === item.id}
                  onPress={() => setTemplate(item.id)}
                  testID={`entry-training-add-template-${item.id}`}
                />
              )),
            ]}
          </List>
        </Stack>
        {error ? (
          <Text variant="small" color="warn" testID="entry-training-add-error">
            {error}
          </Text>
        ) : null}
      </Stack>
    </Sheet>
  );
}

/** The button of the section; the sheet opens on tap. */
export function AddTrainingButton(props: { entry: MealPlanEntry; sportKeys: readonly string[] }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Row>
        <Button
          label="Training hinzufügen"
          icon="plus"
          variant="secondary"
          onPress={() => setOpen(true)}
          testID="entry-training-add"
        />
      </Row>
      {open ? (
        <AddTrainingSheet
          entry={props.entry}
          sportKeys={props.sportKeys}
          visible={open}
          onClose={() => setOpen(false)}
        />
      ) : null}
    </>
  );
}
