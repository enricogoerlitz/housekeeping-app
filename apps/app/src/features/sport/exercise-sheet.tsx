import {
  createExercise,
  deleteExercise,
  updateExercise,
  useEquipment,
  useExercises,
} from '@housekeeping/api';
import {
  catalogNameProblem,
  CATALOG_NAME_MAX,
  equipmentGroups,
  EXERCISE_LOG_TYPES,
  parseAliases,
  type BodyPart,
  type ExerciseLogType,
  type Id,
} from '@housekeeping/core';
import { Button, ChoiceChips, Menu, Sheet, Stack, Text, TextField, toast } from '@housekeeping/ui';
import { useState } from 'react';

import { confirmFirst, discardFirst } from '@/features/shell/confirm-dialog';
import { errorMessage, FAILED_MESSAGE } from '@/features/shell/error-message';
import { undoAction, useOnlineOnly } from '@/features/shell/offline';

import { AliasesField, BodyPartChips } from './catalog-fields';
import type { CatalogEditing } from './catalog-screen';

const NO_DEVICE = 'ohne';

/**
 * „Übung anlegen“ and „Übung bearbeiten“ (spec 0130, REQ-003): Name, Erfassungsart, Körperteile,
 * Gerät and „Andere Namen“; „Übung löschen“ asks first and offers „Rückgängig“. Trainings keep the exercise's name as a
 * copy, so deleting never changes one (REQ-005). Offline everything is shown, nothing is saved.
 * Spec 0140, REQ-007: „Fortschreibung“ (Steigern or Halten) and „Steigern um“ for everyone in the
 * household. Spec 0157, REQ-002: both are gone with „+2,5 kg“.
 */
export function ExerciseSheet(props: { editing: CatalogEditing; onClose: () => void }) {
  const exercises = useExercises();
  const equipment = useEquipment();
  const online = useOnlineOnly();
  const editing = props.editing;
  const existing = 'id' in editing ? exercises.find((entry) => entry.id === editing.id) : undefined;
  const isNew = existing === undefined;
  const [name, setName] = useState(
    existing?.name ?? ('newName' in props.editing ? props.editing.newName : ''),
  );
  const [logType, setLogType] = useState<ExerciseLogType | ''>(
    // Spec 0200, REQ-017 (SA11-15): as in „Übung hinzufügen“, the most common kind is chosen.
    existing?.logType ?? 'weight_reps',
  );
  const [bodyParts, setBodyParts] = useState<BodyPart[]>(existing?.bodyParts ?? []);
  const [equipmentId, setEquipmentId] = useState<Id | undefined>(existing?.equipmentId);
  const [aliases, setAliases] = useState((existing?.aliases ?? []).join(', '));
  const [error, setError] = useState<string | undefined>();
  const [dirty, setDirty] = useState(false);
  const touch = () => {
    setDirty(true);
    setError(undefined);
  };

  const device = equipment.find((entry) => entry.id === equipmentId);
  const nameProblem = catalogNameProblem(name);
  const canSave = !online.disabled && !nameProblem && logType !== '';

  const save = () => {
    if (logType === '') return;
    const draft = {
      name,
      logType,
      bodyParts,
      aliases: parseAliases(aliases),
      equipmentId,
    };
    try {
      if (existing) updateExercise(existing.id, draft);
      else createExercise(draft);
    } catch (caught) {
      setError(errorMessage(caught, FAILED_MESSAGE));
      return;
    }
    toast.show({ message: isNew ? `„${name.trim()}“ angelegt` : 'Übung gespeichert' });
    props.onClose();
  };

  const remove = () => {
    if (!existing) return;
    confirmFirst({
      title: `„${existing.name}“ löschen?`,
      message: 'Trainings mit dieser Übung behalten sie unter ihrem Namen.',
      confirmLabel: 'Löschen',
      testID: 'exercise-delete-confirm',
      onConfirm: () => {
        let undo: () => void;
        try {
          undo = deleteExercise(existing.id);
        } catch (caught) {
          return errorMessage(caught, FAILED_MESSAGE);
        }
        // Spec 0170, AC-029 (SP-26): like a training, a template or a weight.
        toast.show({
          message: `„${existing.name}“ gelöscht`,
          actionLabel: 'Rückgängig',
          onAction: undoAction(undo),
        });
        props.onClose();
        return undefined;
      },
    });
  };

  return (
    <Sheet
      visible
      size="m"
      // Spec 0156, REQ-008 (R-27): „X anlegen“ with „Anlegen“ for something new (DESIGN.md, „Wörter“).
      title={isNew ? 'Übung anlegen' : 'Übung bearbeiten'}
      onClose={() => discardFirst(dirty, props.onClose, 'exercise-discard')}
      actions={{
        primary: {
          label: isNew ? 'Anlegen' : 'Speichern',
          onPress: save,
          disabled: !canSave,
          testID: 'exercise-save',
        },
      }}
      testID="exercise-sheet"
    >
      <Stack gap={18}>
        {online.hint ? (
          <Text variant="small" color="warn" testID="exercise-offline">
            {online.hint}
          </Text>
        ) : null}
        <TextField
          label="Name"
          value={name}
          onChangeText={(value) => {
            setName(value);
            touch();
          }}
          maxLength={CATALOG_NAME_MAX}
          error={error}
          testID="exercise-name"
        />
        <Stack gap={8}>
          <Text variant="smallStrong">Erfassungsart</Text>
          <ChoiceChips
            label="Erfassungsart"
            options={EXERCISE_LOG_TYPES.map((type) => ({ value: type.key, label: type.label }))}
            value={logType as ExerciseLogType}
            onChange={(value) => {
              setLogType(value);
              touch();
            }}
            testID="exercise-log-type"
          />
        </Stack>
        <BodyPartChips
          value={bodyParts}
          onChange={(value) => {
            setBodyParts(value);
            touch();
          }}
          testID="exercise-body-part"
        />
        <Stack gap={8}>
          <Text variant="smallStrong">Gerät</Text>
          <Menu
            label={device?.name ?? 'Kein Gerät'}
            accessibilityLabel={`Gerät: ${device?.name ?? 'Kein Gerät'}`}
            icon="dumbbell"
            value={equipmentId ?? NO_DEVICE}
            onChange={(value: string) => {
              setEquipmentId(value === NO_DEVICE ? undefined : value);
              touch();
            }}
            options={[
              { value: NO_DEVICE, label: 'Kein Gerät' },
              ...equipmentGroups(equipment).flatMap((group) =>
                group.items.map((entry) => ({
                  value: entry.id,
                  label: entry.name,
                  group: group.label,
                })),
              ),
            ]}
            testID="exercise-equipment"
          />
        </Stack>
        <AliasesField
          value={aliases}
          onChange={(value) => {
            setAliases(value);
            touch();
          }}
          testID="exercise-aliases"
        />
        {existing ? (
          <Button
            label="Übung löschen"
            icon="trash"
            variant="link"
            quiet
            disabled={online.disabled}
            hint={online.hint}
            onPress={remove}
            testID="exercise-delete"
          />
        ) : null}
      </Stack>
    </Sheet>
  );
}
