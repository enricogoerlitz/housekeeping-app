import {
  adoptEquipmentPhoto,
  EQUIPMENT_AI_UNAVAILABLE_MESSAGE,
  recognizeEquipmentAsync,
  useEquipment,
  useExercises,
} from '@housekeeping/api';
import {
  exercisesForChoice,
  recognitionChoices,
  type EquipmentRecognitionReply,
  type Id,
} from '@housekeeping/core';
import {
  Button,
  ChoiceChips,
  LoadingLines,
  Photo,
  Row,
  Sheet,
  Stack,
  Text,
} from '@housekeeping/ui';
import { useCallback, useEffect, useMemo, useState } from 'react';

import { errorMessage } from '@/features/shell/error-message';
import { useOnlineOnly } from '@/features/shell/offline';

import { EquipmentSheet } from './equipment-sheet';
import { inBackground, type EquipmentPhoto } from './equipment-photo';

const LIKELIHOOD: Record<'high' | 'medium' | 'low', string> = {
  high: 'sicher',
  medium: 'wahrscheinlich',
  low: 'vielleicht',
};

/** What „Gerät erkannt“ hands back: the device, and the exercise when one was picked. */
export interface EquipmentRecognitionResult {
  equipmentId: Id;
  exerciseId?: Id;
  /** True when the device was just made with „Neues Gerät anlegen“. */
  created: boolean;
}

type Answer =
  | { state: 'asking' }
  | { state: 'answered'; reply: EquipmentRecognitionReply }
  | { state: 'failed'; message: string };

/**
 * „Gerät erkannt“ (spec 0134, REQ-001 – REQ-003): the photo goes to the AI, which names up to three
 * devices of the catalogue („Das ist wahrscheinlich“) and the exercises on them, or suggests a new
 * device. The primary takes the chosen device: a device without a Gerätebild gets the photo and its
 * image (in the background), one with an image keeps it (AC-010). „Neues Gerät anlegen“ opens „Neues
 * Gerät“ filled from the suggestion; after „Speichern“ the photo goes to the new device.
 *
 * The entry point for the training mode (spec 0132, Entscheidung 9): open it with the prepared photo
 * (`prepareEquipmentPhoto`) and `primaryLabel` „Hinzufügen“ and `chooseExercise`; `onDone` names the
 * device and the picked exercise. Online only: the caller disables its „Foto“ offline.
 */
export function EquipmentRecognitionSheet(props: {
  photo: EquipmentPhoto;
  primaryLabel: string;
  /** The exercises are a choice (training mode); otherwise they are only listed. */
  chooseExercise?: boolean;
  onDone: (result: EquipmentRecognitionResult) => void;
  onClose: () => void;
}) {
  const equipment = useEquipment();
  const exercises = useExercises();
  const online = useOnlineOnly();
  const [answer, setAnswer] = useState<Answer>({ state: 'asking' });
  const [chosen, setChosen] = useState<Id | undefined>();
  const [exerciseId, setExerciseId] = useState<Id | undefined>();
  const [creating, setCreating] = useState(false);
  const template = props.photo.template;

  // The answer arrives after the sheet may have closed: a late one is dropped.
  const send = useCallback(
    (alive: () => boolean = () => true) => {
      recognizeEquipmentAsync(template).then(
        (reply) => {
          if (alive()) setAnswer({ state: 'answered', reply });
        },
        (caught: unknown) => {
          if (alive())
            setAnswer({
              state: 'failed',
              message: errorMessage(caught, EQUIPMENT_AI_UNAVAILABLE_MESSAGE),
            });
        },
      );
    },
    [template],
  );
  useEffect(() => {
    let alive = true;
    send(() => alive);
    return () => {
      alive = false;
    };
  }, [send]);
  const ask = () => {
    setAnswer({ state: 'asking' });
    send();
  };

  const choices = useMemo(
    () => (answer.state === 'answered' ? recognitionChoices(answer.reply, equipment) : undefined),
    [answer, equipment],
  );
  const selectedId = chosen ?? choices?.candidates[0]?.equipment.id;
  const selected = equipment.find((device) => device.id === selectedId);
  const onlyCreate = choices !== undefined && choices.candidates.length === 0;
  const onIt = useMemo(
    () => (choices ? exercisesForChoice(selectedId, choices.exerciseIds, exercises) : []),
    [choices, selectedId, exercises],
  );

  if (creating) {
    return (
      <EquipmentSheet
        editing={{ newName: choices?.suggestion?.name ?? '' }}
        prefill={choices?.suggestion}
        photo={props.photo}
        onSaved={(equipmentId) => props.onDone({ equipmentId, created: true })}
        onClose={props.onClose}
      />
    );
  }

  const take = () => {
    if (!selected) return;
    const picked = props.chooseExercise ? exerciseId : undefined;
    if (!selected.imagePath) {
      inBackground(() =>
        adoptEquipmentPhoto(selected.id, props.photo.source, props.photo.template),
      );
    }
    props.onDone({
      equipmentId: selected.id,
      ...(picked ? { exerciseId: picked } : {}),
      created: false,
    });
  };

  return (
    <Sheet
      visible
      size="m"
      title="Gerät erkannt"
      onClose={props.onClose}
      actions={{
        // Nothing of the catalogue fits: creating is the way on (AC-003, AC-006).
        primary: onlyCreate
          ? {
              label: 'Neues Gerät anlegen',
              onPress: () => setCreating(true),
              disabled: online.disabled,
              hint: online.hint,
              testID: 'equipment-recognition-create',
            }
          : {
              label: props.primaryLabel,
              onPress: take,
              disabled: !selected || online.disabled,
              hint: online.hint,
              testID: 'equipment-recognition-take',
            },
      }}
      testID="equipment-recognition"
    >
      <Stack gap={18}>
        <Photo
          source={{ uri: props.photo.uri }}
          aspectRatio={4 / 3}
          alt="Dein Foto"
          testID="equipment-recognition-photo"
        />
        {answer.state === 'asking' ? (
          <LoadingLines
            label="Die KI sieht sich das Foto an …"
            lines={3}
            testID="equipment-recognition-asking"
          />
        ) : answer.state === 'failed' ? (
          <Stack gap={8}>
            <Text variant="small" color="warn" testID="equipment-recognition-error">
              {answer.message}
            </Text>
            <Row gap={8}>
              <Button
                label="Nochmal"
                icon="refresh-cw"
                variant="secondary"
                disabled={online.disabled}
                hint={online.hint}
                onPress={ask}
                testID="equipment-recognition-retry"
              />
            </Row>
          </Stack>
        ) : (
          <Stack gap={18}>
            {choices && !choices.recognized ? (
              <Text variant="small" color="muted" testID="equipment-recognition-none">
                Auf dem Foto ist kein Trainingsgerät zu erkennen.
              </Text>
            ) : null}
            {choices && choices.candidates.length > 0 ? (
              <Stack gap={8}>
                <Text variant="smallStrong">Das ist wahrscheinlich</Text>
                <ChoiceChips
                  label="Das ist wahrscheinlich"
                  value={selectedId ?? ''}
                  onChange={(value: string) => {
                    setChosen(value);
                    setExerciseId(undefined);
                  }}
                  options={choices.candidates.map((candidate) => ({
                    value: candidate.equipment.id,
                    label: candidate.equipment.name,
                    detail: LIKELIHOOD[candidate.likelihood],
                  }))}
                  testID="equipment-recognition-candidate"
                />
                {selected?.imagePath ? (
                  <Text variant="small" color="muted" testID="equipment-recognition-has-image">
                    Das Gerät hat schon ein Bild – dein Foto wird nicht gespeichert.
                  </Text>
                ) : null}
              </Stack>
            ) : null}
            {onIt.length > 0 ? (
              <Stack gap={8}>
                <Text variant="smallStrong">Übungen daran</Text>
                {props.chooseExercise ? (
                  <ChoiceChips
                    label="Übungen daran"
                    value={exerciseId ?? ''}
                    onChange={(value: string) => setExerciseId(value)}
                    options={onIt.map((exercise) => ({ value: exercise.id, label: exercise.name }))}
                    testID="equipment-recognition-exercise"
                  />
                ) : (
                  <Text variant="small" color="muted" testID="equipment-recognition-exercises">
                    {onIt.map((exercise) => exercise.name).join(', ')}
                  </Text>
                )}
              </Stack>
            ) : null}
            <Stack gap={6}>
              {choices?.suggestion ? (
                <Text variant="small" color="muted" testID="equipment-recognition-suggestion">
                  {onlyCreate ? 'Neues Gerät' : 'Nicht dabei? Vorschlag'}: „
                  {choices.suggestion.name}“
                </Text>
              ) : null}
              {onlyCreate ? null : (
                <Row gap={8}>
                  <Button
                    label="Neues Gerät anlegen"
                    icon="plus"
                    variant="secondary"
                    disabled={online.disabled}
                    hint={online.hint}
                    onPress={() => setCreating(true)}
                    testID="equipment-recognition-create"
                  />
                </Row>
              )}
            </Stack>
          </Stack>
        )}
      </Stack>
    </Sheet>
  );
}
