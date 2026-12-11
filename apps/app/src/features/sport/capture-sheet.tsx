import {
  enterCapture,
  readCaptureAsync,
  storeCaptureImages,
  useExercises,
  useSportTypes,
  type WorkoutListItem,
} from '@housekeeping/api';
import {
  captureProposalSummary,
  captureReadingText,
  captureWaitingText,
  changeProposalSet,
  chooseProposalTarget,
  EXERCISE_LOG_TYPES,
  formatDuration,
  isRouteSport,
  isTrackSport,
  localCaptureProposal,
  mergeAiProposal,
  proposalBadge,
  proposalRouteText,
  proposalSetFields,
  proposalTrackText,
  stepProposalSet,
  toggleProposalRoute,
  toggleProposalSet,
  toggleProposalTraining,
  type CaptureProposal,
  type CaptureTarget,
  type ProposalExercise,
  type ProposalFieldInfo,
  type ProposalSet,
} from '@housekeeping/core';
import {
  Checkbox,
  Chip,
  IconButton,
  LoadingLines,
  Notice,
  Row,
  Sheet,
  Stack,
  Text,
  toast,
  useTheme,
} from '@housekeeping/ui';
import { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';

import { errorMessage } from '@/features/shell/error-message';
import { useOnlineOnly } from '@/features/shell/offline';

/** What „Eintragen“ under the Mitschrift hands the sheet: the new lines and new pictures. */
export interface CaptureRequest {
  lines: string[];
  imageIds: string[];
}

type Ai =
  | { state: 'none' }
  | { state: 'waiting' }
  | { state: 'reading' }
  | { state: 'failed'; message: string };

const newKey = () => crypto.randomUUID();
const logTypeLabel = (logType: string) =>
  EXERCISE_LOG_TYPES.find((type) => type.key === logType)?.label ?? 'Gewicht × Wdh.';

/**
 * „Aus der Mitschrift“ (spec 0135, REQ-003 – REQ-007, Entwurf `phone-vorschlag.png`): what the app
 * read itself stands at once; the unread lines and the new pictures go to the AI in one call
 * (online), whose part joins with „KI“. Each exercise shows its mapping to the catalogue and its
 * sets with `−`/`+` and ✓; a run brings „Dauer“ and „Notiz“. „Eintragen“ writes the chosen sets
 * ticked into the training and marks the read lines; read pictures are then stored small.
 */
export function CaptureSheet(props: {
  visible: boolean;
  workout: WorkoutListItem;
  request: CaptureRequest;
  onClose: () => void;
}) {
  const { workout, request } = props;
  const catalog = useExercises();
  const online = useOnlineOnly();
  const sportTypes = useSportTypes();
  // Spec 0139, Entscheidung 11: a Strecken-Sportart reads „5,2 km 28:30“ itself.
  const [track] = useState(() => isTrackSport(workout.sportKey, sportTypes));
  // Spec 0144, REQ-009: a Routen-Sportart reads „6a flash“ and „gelb top 3 Versuche“ itself.
  const [routeSport] = useState(() =>
    isRouteSport(workout.sportKey, sportTypes) ? workout.sportKey : undefined,
  );
  const [start] = useState(() =>
    localCaptureProposal(request.lines, catalog, workout.exercises, newKey, {
      track,
      status: workout.status,
      routeSport,
    }),
  );
  const [proposal, setProposal] = useState<CaptureProposal>(start.proposal);
  const unread = start.unread;
  const photos = request.imageIds.length;
  const forAi = unread.length > 0 || photos > 0;
  const [ai, setAi] = useState<Ai>(() =>
    !forAi ? { state: 'none' } : online.offline ? { state: 'waiting' } : { state: 'reading' },
  );
  const [readImages, setReadImages] = useState<string[]>([]);

  // Entscheidung 10: one call per „Eintragen“; an answer after closing is dropped.
  const asked = useRef(false);
  useEffect(() => {
    if (asked.current || ai.state !== 'reading') return undefined;
    asked.current = true;
    let open = true;
    readCaptureAsync(workout.id, unread, request.imageIds).then(
      (reply) => {
        if (!open) return;
        setProposal((current) =>
          mergeAiProposal(
            current,
            reply,
            {
              lines: unread,
              photos,
              catalog,
              training: workout.exercises,
              status: workout.status,
              track,
            },
            newKey,
          ),
        );
        setReadImages(request.imageIds);
        setAi({ state: 'none' });
      },
      (error: unknown) => {
        if (open) setAi({ state: 'failed', message: errorMessage(error) });
      },
    );
    return () => {
      open = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, with what the sheet opened with
  }, []);

  const reading = ai.state === 'reading';
  const nothing =
    proposal.lines.length === 0 &&
    proposal.photos === 0 &&
    !proposal.exercises.some((exercise) => exercise.sets.some((set) => set.chosen)) &&
    !proposal.routes?.some((route) => route.chosen) &&
    !proposal.training?.durationChosen &&
    !proposal.training?.noteChosen &&
    !(proposal.training?.track && proposal.training.trackChosen);
  const enter = () => {
    try {
      enterCapture(workout.id, proposal);
    } catch (error) {
      toast.show({ message: errorMessage(error) });
      return;
    }
    if (readImages.length > 0) {
      storeCaptureImages(workout.id, readImages).catch((error: unknown) =>
        toast.show({ message: errorMessage(error) }),
      );
    }
    props.onClose();
  };

  return (
    <Sheet
      visible={props.visible}
      onClose={props.onClose}
      title="Aus der Mitschrift"
      size="l"
      testID="capture-sheet"
      actions={{
        primary: {
          label: 'Eintragen',
          onPress: enter,
          disabled: reading || nothing,
          hint: reading ? 'Die KI liest noch' : undefined,
          testID: 'capture-sheet-enter',
        },
      }}
    >
      <Stack gap={18}>
        {reading && nothing ? null : (
          <Text color="muted" testID="capture-summary">
            {captureProposalSummary(proposal)}
          </Text>
        )}
        {proposal.exercises.map((exercise, index) => (
          <ProposalExerciseView
            key={exercise.key}
            exercise={exercise}
            index={index}
            onChange={setProposal}
          />
        ))}
        {proposal.routes && proposal.routes.length > 0 ? (
          <View testID="capture-routes" style={{ gap: 10 }}>
            <Text variant="bodyStrong">Routen</Text>
            <Row gap={8} wrap>
              {proposal.routes.map((route, index) => (
                <Chip
                  key={route.key}
                  label={proposalRouteText(route.values, (workout.routes?.length ?? 0) + index)}
                  hold={route.values.color}
                  icon={route.chosen ? 'check' : undefined}
                  selected={route.chosen}
                  onPress={() => setProposal((current) => toggleProposalRoute(current, route.key))}
                  testID={`capture-route-${index}`}
                />
              ))}
            </Row>
          </View>
        ) : null}
        {ai.state === 'reading' ? (
          <LoadingLines
            label={captureReadingText(unread.length, photos)}
            lines={2}
            testID="capture-ai-reading"
          />
        ) : null}
        {ai.state === 'reading' ? (
          <Text variant="small" color="muted" testID="capture-ai-reading-text">
            {captureReadingText(unread.length, photos)}
          </Text>
        ) : null}
        {ai.state === 'waiting' ? (
          <Notice
            icon="wifi-off"
            text={captureWaitingText(unread.length, photos)}
            testID="capture-ai-waiting"
          />
        ) : null}
        {ai.state === 'failed' ? (
          <Notice icon="circle-alert" text={ai.message} testID="capture-ai-error" />
        ) : null}
        {proposal.training ? (
          <TrainingRows proposal={proposal} sportKey={workout.sportKey} onChange={setProposal} />
        ) : null}
        <Text variant="small" color="muted">
          Eingetragene Zeilen werden in der Mitschrift durchgestrichen und nicht noch einmal
          gelesen. Die Mitschrift selbst bleibt.
        </Text>
      </Stack>
    </Sheet>
  );
}

function ProposalExerciseView(props: {
  exercise: ProposalExercise;
  index: number;
  onChange: (change: (proposal: CaptureProposal) => CaptureProposal) => void;
}) {
  const { exercise, index, onChange } = props;
  const theme = useTheme();
  const badge = proposalBadge(exercise);
  const id = `capture-exercise-${index}`;
  const choose = (target: string) =>
    onChange((current) => chooseProposalTarget(current, exercise.key, target));
  const createLabel = (choice: CaptureTarget) =>
    `„${exercise.typed}“ anlegen · ${logTypeLabel(choice.logType)}`;
  return (
    <View testID={id} style={{ gap: 10 }}>
      <Row justify="space-between" align="flex-start" gap={8}>
        <View style={{ flex: 1, gap: 2 }}>
          <Text variant="bodyStrong" testID={`${id}-name`}>
            {exercise.choice.name}
          </Text>
          {exercise.kind === 'known' &&
          exercise.typed.toLocaleLowerCase('de') !==
            exercise.choice.name.toLocaleLowerCase('de') ? (
            <Text variant="small" color="muted" testID={`${id}-mapping`}>
              {`„${exercise.typed}“ → ${exercise.choice.name}`}
            </Text>
          ) : null}
        </View>
        <Row gap={6}>
          {exercise.origin === 'ai' ? (
            <Text variant="smallStrong" color="accent" testID={`${id}-ai`}>
              KI
            </Text>
          ) : null}
          {badge ? (
            <Text
              variant="smallStrong"
              color={exercise.choice.create ? 'accent' : 'muted'}
              testID={`${id}-badge`}
            >
              {badge}
            </Text>
          ) : null}
        </Row>
      </Row>
      {exercise.kind !== 'known' ? (
        <Stack gap={8}>
          {exercise.kind === 'guess' ? (
            <Notice text={`Keine Übung „${exercise.typed}“ gefunden. Meintest du:`} />
          ) : null}
          <Row gap={8} wrap>
            {exercise.options.map((option) => (
              <Chip
                key={option.exerciseId}
                label={option.name}
                icon={exercise.choice.exerciseId === option.exerciseId ? 'check' : undefined}
                selected={exercise.choice.exerciseId === option.exerciseId}
                onPress={() => option.exerciseId && choose(option.exerciseId)}
                testID={`${id}-option-${option.exerciseId}`}
              />
            ))}
            <Chip
              label={createLabel(exercise.choice)}
              icon={exercise.choice.create ? 'check' : 'plus'}
              selected={exercise.choice.create === true}
              onPress={() => choose('create')}
              testID={`${id}-create`}
            />
          </Row>
        </Stack>
      ) : null}
      {exercise.sets.map((set, setIndex) => (
        <ProposalSetRow
          key={set.key}
          set={set}
          index={setIndex}
          fields={proposalSetFields(exercise.choice.logType, set.values)}
          testID={`${id}-set-${setIndex}`}
          onToggle={() => onChange((current) => toggleProposalSet(current, exercise.key, set.key))}
          onStep={(field, direction) =>
            onChange((current) =>
              changeProposalSet(
                current,
                exercise.key,
                set.key,
                stepProposalSet(set.values, field, direction),
              ),
            )
          }
        />
      ))}
      <View style={{ height: 1, backgroundColor: theme.colors.border }} />
    </View>
  );
}

function ProposalSetRow(props: {
  set: ProposalSet;
  index: number;
  fields: ProposalFieldInfo[];
  testID: string;
  onToggle: () => void;
  onStep: (field: ProposalFieldInfo['key'], direction: 1 | -1) => void;
}) {
  const { set, testID } = props;
  const label = `Satz ${props.index + 1}`;
  return (
    <View testID={testID} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
      <Text color="muted" numberOfLines={1} style={{ width: 48, opacity: set.chosen ? 1 : 0.5 }}>
        {label}
      </Text>
      {props.fields.map((field) => (
        <Stepper
          key={field.key}
          text={field.format(set.values[field.key] ?? 0)}
          label={`${label} ${field.key === 'reps' ? 'Wiederholungen' : field.key === 'weightKg' ? 'Gewicht' : field.key === 'durationS' ? 'Zeit' : 'Strecke'}`}
          dimmed={!set.chosen}
          onStep={(direction) => props.onStep(field.key, direction)}
          testID={`${testID}-${field.key}`}
        />
      ))}
      <Checkbox
        checked={set.chosen}
        label={`${label} eintragen`}
        onChange={props.onToggle}
        testID={`${testID}-chosen`}
      />
    </View>
  );
}

function Stepper(props: {
  text: string;
  label: string;
  dimmed: boolean;
  onStep: (direction: 1 | -1) => void;
  testID: string;
}) {
  const theme = useTheme();
  return (
    <View
      style={{
        flex: 1,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        borderRadius: theme.shape.radius.chip,
        backgroundColor: theme.colors.surfaceSunken,
        opacity: props.dimmed ? 0.5 : 1,
      }}
    >
      <IconButton
        icon="minus"
        size={30}
        touchFrame
        label={`${props.label} weniger`}
        onPress={() => props.onStep(-1)}
        testID={`${props.testID}-minus`}
      />
      <Text
        variant="bodyStrong"
        numberOfLines={1}
        style={{ flexShrink: 1, fontVariant: ['tabular-nums'] }}
        testID={props.testID}
      >
        {props.text}
      </Text>
      <IconButton
        icon="plus"
        size={30}
        touchFrame
        label={`${props.label} mehr`}
        onPress={() => props.onStep(1)}
        testID={`${props.testID}-plus`}
      />
    </View>
  );
}

function TrainingRows(props: {
  proposal: CaptureProposal;
  sportKey: string;
  onChange: (change: (proposal: CaptureProposal) => CaptureProposal) => void;
}) {
  const training = props.proposal.training;
  if (!training) return null;
  return (
    <View testID="capture-training" style={{ gap: 10 }}>
      <Text variant="bodyStrong">Training</Text>
      {training.track ? (
        <Row gap={8} wrap>
          <Chip
            label={`Strecke ${proposalTrackText(training, props.sportKey)}`}
            icon={training.trackChosen ? 'check' : undefined}
            selected={training.trackChosen}
            onPress={() => props.onChange((current) => toggleProposalTraining(current, 'track'))}
            testID="capture-training-track"
          />
        </Row>
      ) : null}
      {training.durationS !== undefined ? (
        <Stack gap={4}>
          <Row gap={8} wrap>
            <Chip
              label={`Dauer ${formatDuration(training.durationS)}`}
              icon={training.durationChosen ? 'check' : undefined}
              selected={training.durationChosen}
              disabled={!training.durationAllowed}
              hint={training.durationAllowed ? undefined : 'Die Dauer setzt du bei „Fertig“.'}
              onPress={() =>
                props.onChange((current) => toggleProposalTraining(current, 'duration'))
              }
              testID="capture-training-duration"
            />
          </Row>
          {training.durationAllowed ? null : (
            <Text variant="small" color="muted" testID="capture-training-duration-hint">
              Die Dauer setzt du bei „Fertig“.
            </Text>
          )}
        </Stack>
      ) : null}
      {training.note ? (
        <Row gap={8} wrap>
          <Chip
            label={`Notiz: ${training.note}`}
            icon={training.noteChosen ? 'check' : undefined}
            selected={training.noteChosen}
            onPress={() => props.onChange((current) => toggleProposalTraining(current, 'note'))}
            testID="capture-training-note"
          />
        </Row>
      ) : null}
    </View>
  );
}
