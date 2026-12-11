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
  defaultStepLabel,
  equipmentGroups,
  EXERCISE_LOG_TYPES,
  formatKg,
  parseAliases,
  parseProgressionStep,
  progressionStepProblem,
  type BodyPart,
  type ExerciseLogType,
  type Id,
  type ProgressionRule,
} from '@housekeeping/core';
import { Button, ChoiceChips, Menu, Sheet, Stack, Text, TextField, toast } from '@housekeeping/ui';
import { useState } from 'react';

import { confirmFirst, discardFirst } from '@/features/shell/confirm-dialog';
import { errorMessage, FAILED_MESSAGE } from '@/features/shell/error-message';
import { useOnlineOnly } from '@/features/shell/offline';

import { AliasesField, BodyPartChips } from './catalog-fields';
import type { CatalogEditing } from './catalog-screen';

const NO_DEVICE = 'ohne';

/**
 * „Übung anlegen“ and „Übung bearbeiten“ (spec 0130, REQ-003): Name, Erfassungsart, Körperteile,
 * Gerät and „Andere Namen“; „Übung löschen“ asks first. Trainings keep the exercise's name as a
 * copy, so deleting never changes one (REQ-005). Offline everything is shown, nothing is saved.
 * Spec 0140, REQ-007: „Fortschreibung“ (Steigern or Halten) and „Steigern um“ for everyone in the
 * household; an empty step is the exercise's standard, named in the field.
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
  const [logType, setLogType] = useState<ExerciseLogType | ''>(existing?.logType ?? '');
  const [bodyParts, setBodyParts] = useState<BodyPart[]>(existing?.bodyParts ?? []);
  const [equipmentId, setEquipmentId] = useState<Id | undefined>(existing?.equipmentId);
  const [aliases, setAliases] = useState((existing?.aliases ?? []).join(', '));
  const [rule, setRule] = useState<ProgressionRule>(existing?.progressionRule ?? 'increase');
  const [step, setStep] = useState(
    existing?.progressionStep === undefined ? '' : formatKg(existing.progressionStep),
  );
  const [error, setError] = useState<string | undefined>();
  const [dirty, setDirty] = useState(false);
  const touch = () => {
    setDirty(true);
    setError(undefined);
  };

  const device = equipment.find((entry) => entry.id === equipmentId);
  const nameProblem = catalogNameProblem(name);
  const stepProblem = rule === 'increase' ? progressionStepProblem(step) : undefined;
  const canSave = !online.disabled && !nameProblem && logType !== '' && !stepProblem;

  const save = () => {
    if (logType === '') return;
    const draft = {
      name,
      logType,
      bodyParts,
      aliases: parseAliases(aliases),
      equipmentId,
      progressionRule: rule,
      // „Halten“ keeps no step of its own: switching back to „Steigern“ starts at the standard.
      progressionStep: rule === 'increase' ? parseProgressionStep(step) : undefined,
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
        try {
          deleteExercise(existing.id);
        } catch (caught) {
          return errorMessage(caught, FAILED_MESSAGE);
        }
        toast.show({ message: `„${existing.name}“ gelöscht` });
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
        <Stack gap={8}>
          <Text variant="smallStrong">Fortschreibung</Text>
          <ChoiceChips
            label="Fortschreibung"
            options={[
              { value: 'increase', label: 'Steigern' },
              { value: 'hold', label: 'Halten' },
            ]}
            value={rule}
            onChange={(value: ProgressionRule) => {
              setRule(value);
              touch();
            }}
            testID="exercise-progression-rule"
          />
        </Stack>
        {rule === 'increase' ? (
          <TextField
            label="Steigern um"
            value={step}
            placeholder={defaultStepLabel(logType || 'weight_reps', {
              name,
              bodyParts,
              equipmentName: device?.name,
            })}
            onChangeText={(value) => {
              setStep(value);
              touch();
            }}
            keyboardType="decimal-pad"
            maxLength={7}
            error={stepProblem}
            testID="exercise-progression-step"
          />
        ) : null}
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
