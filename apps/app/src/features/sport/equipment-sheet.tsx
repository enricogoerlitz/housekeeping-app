import {
  createEquipment,
  deleteEquipment,
  updateEquipment,
  useEquipment,
  useExercises,
} from '@housekeeping/api';
import {
  catalogNameProblem,
  CATALOG_NAME_MAX,
  EQUIPMENT_KINDS,
  parseAliases,
  type BodyPart,
  type EquipmentKind,
} from '@housekeeping/core';
import { Button, Menu, Sheet, Stack, Text, TextField, toast } from '@housekeeping/ui';
import { useState } from 'react';

import { confirmFirst, discardFirst } from '@/features/shell/confirm-dialog';
import { errorMessage, FAILED_MESSAGE } from '@/features/shell/error-message';
import { useOnlineOnly } from '@/features/shell/offline';

import { AliasesField, BodyPartChips } from './catalog-fields';
import type { CatalogEditing } from './catalog-screen';

const NO_KIND = 'ohne';

/** „9 Übungen behalten ihren Namen und haben danach kein Gerät.“ (AC-017). */
function equipmentDeleteMessage(count: number): string {
  if (count === 0) return 'Keine Übung nutzt dieses Gerät.';
  if (count === 1) return '1 Übung behält ihren Namen und hat danach kein Gerät.';
  return `${count} Übungen behalten ihren Namen und haben danach kein Gerät.`;
}

/**
 * „Neues Gerät“ and „Gerät bearbeiten“ (spec 0130, REQ-004): Name, Art, Körperteile, „Andere
 * Namen“ and the exercises on it; „Gerät löschen“ asks first and names how many exercises lose
 * their device (they stay). Offline everything is shown, nothing is saved.
 */
export function EquipmentSheet(props: { editing: CatalogEditing; onClose: () => void }) {
  const equipment = useEquipment();
  const exercises = useExercises();
  const online = useOnlineOnly();
  const editing = props.editing;
  const existing = 'id' in editing ? equipment.find((entry) => entry.id === editing.id) : undefined;
  const isNew = existing === undefined;
  const [name, setName] = useState(
    existing?.name ?? ('newName' in props.editing ? props.editing.newName : ''),
  );
  const [kind, setKind] = useState<EquipmentKind | undefined>(existing?.kind);
  const [bodyParts, setBodyParts] = useState<BodyPart[]>(existing?.bodyParts ?? []);
  const [aliases, setAliases] = useState((existing?.aliases ?? []).join(', '));
  const [error, setError] = useState<string | undefined>();
  const [dirty, setDirty] = useState(false);
  const touch = () => {
    setDirty(true);
    setError(undefined);
  };

  const onIt = existing
    ? exercises
        .filter((exercise) => exercise.equipmentId === existing.id)
        .sort((a, b) => a.name.localeCompare(b.name, 'de-DE'))
    : [];
  const kindLabel = EQUIPMENT_KINDS.find((entry) => entry.key === kind)?.label ?? 'Ohne Art';
  const canSave = !online.disabled && !catalogNameProblem(name);

  const save = () => {
    const draft = { name, kind, bodyParts, aliases: parseAliases(aliases) };
    try {
      if (existing) updateEquipment(existing.id, draft);
      else createEquipment(draft);
    } catch (caught) {
      setError(errorMessage(caught, FAILED_MESSAGE));
      return;
    }
    toast.show({ message: isNew ? `„${name.trim()}“ angelegt` : 'Gerät gespeichert' });
    props.onClose();
  };

  const remove = () => {
    if (!existing) return;
    confirmFirst({
      title: `„${existing.name}“ löschen?`,
      message: equipmentDeleteMessage(onIt.length),
      confirmLabel: 'Löschen',
      testID: 'equipment-delete-confirm',
      onConfirm: () => {
        try {
          deleteEquipment(existing.id);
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
      title={isNew ? 'Neues Gerät' : 'Gerät bearbeiten'}
      onClose={() => discardFirst(dirty, props.onClose, 'equipment-discard')}
      actions={{ primary: { label: 'Speichern', onPress: save, disabled: !canSave } }}
      testID="equipment-sheet"
    >
      <Stack gap={18}>
        {online.hint ? (
          <Text variant="small" color="warn" testID="equipment-offline">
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
          testID="equipment-name"
        />
        <Stack gap={8}>
          <Text variant="smallStrong">Art</Text>
          <Menu
            label={kindLabel}
            accessibilityLabel={`Art: ${kindLabel}`}
            icon="layers"
            value={kind ?? NO_KIND}
            onChange={(value: string) => {
              setKind(EQUIPMENT_KINDS.find((entry) => entry.key === value)?.key);
              touch();
            }}
            options={[
              { value: NO_KIND, label: 'Ohne Art' },
              ...EQUIPMENT_KINDS.map((entry) => ({ value: entry.key, label: entry.label })),
            ]}
            testID="equipment-kind"
          />
        </Stack>
        <BodyPartChips
          value={bodyParts}
          onChange={(value) => {
            setBodyParts(value);
            touch();
          }}
          testID="equipment-body-part"
        />
        <AliasesField
          value={aliases}
          onChange={(value) => {
            setAliases(value);
            touch();
          }}
          testID="equipment-aliases"
        />
        {existing ? (
          <Stack gap={6}>
            <Text variant="smallStrong">Übungen an diesem Gerät</Text>
            <Text variant="small" color="muted" testID="equipment-exercises">
              {onIt.length === 0 ? 'Noch keine' : onIt.map((exercise) => exercise.name).join(', ')}
            </Text>
          </Stack>
        ) : null}
        {existing ? (
          <Button
            label="Gerät löschen"
            icon="trash"
            variant="link"
            quiet
            disabled={online.disabled}
            hint={online.hint}
            onPress={remove}
            testID="equipment-delete"
          />
        ) : null}
      </Stack>
    </Sheet>
  );
}
