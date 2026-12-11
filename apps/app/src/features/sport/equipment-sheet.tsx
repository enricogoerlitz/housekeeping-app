import {
  createEquipment,
  createEquipmentConfirmed,
  deleteEquipment,
  removeEquipmentImage,
  regenerateEquipmentImage,
  setEquipmentPhoto,
  updateEquipment,
  useEquipment,
  useEquipmentImagePending,
  useExercises,
  usePhoto,
  adoptEquipmentPhoto,
} from '@housekeeping/api';
import {
  catalogNameProblem,
  CATALOG_NAME_MAX,
  EQUIPMENT_KINDS,
  parseAliases,
  type BodyPart,
  type Equipment,
  type EquipmentKind,
  type Id,
  type NewEquipmentSuggestion,
} from '@housekeeping/core';
import {
  Button,
  Menu,
  Photo,
  pickImageFile,
  Row,
  Sheet,
  Stack,
  Text,
  TextField,
  toast,
} from '@housekeeping/ui';
import { useState } from 'react';

import { confirmFirst, discardFirst } from '@/features/shell/confirm-dialog';
import { errorMessage, FAILED_MESSAGE } from '@/features/shell/error-message';
import { useOnlineOnly } from '@/features/shell/offline';

import { AliasesField, BodyPartChips } from './catalog-fields';
import type { CatalogEditing } from './catalog-screen';
import { inBackground, prepareEquipmentPhoto, type EquipmentPhoto } from './equipment-photo';

export const EQUIPMENT_GENERATING = 'Bild entsteht …';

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
export function EquipmentSheet(props: {
  editing: CatalogEditing;
  onClose: () => void;
  /** Spec 0134, AC-006: „Neues Gerät“ from the AI's suggestion. */
  prefill?: NewEquipmentSuggestion;
  /** Spec 0134: the photo that goes to the new device after „Speichern“. */
  photo?: EquipmentPhoto;
  /** The new device is on the server (only with `photo`). */
  onSaved?: (equipmentId: Id) => void;
}) {
  const equipment = useEquipment();
  const exercises = useExercises();
  const online = useOnlineOnly();
  const editing = props.editing;
  const existing = 'id' in editing ? equipment.find((entry) => entry.id === editing.id) : undefined;
  const isNew = existing === undefined;
  const [name, setName] = useState(
    existing?.name ?? ('newName' in props.editing ? props.editing.newName : ''),
  );
  const [kind, setKind] = useState<EquipmentKind | undefined>(
    existing?.kind ?? props.prefill?.kind,
  );
  const [bodyParts, setBodyParts] = useState<BodyPart[]>(
    existing?.bodyParts ?? props.prefill?.bodyParts ?? [],
  );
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
    const photo = props.photo;
    try {
      if (existing) updateEquipment(existing.id, draft);
      else if (photo) {
        const saved = createEquipmentConfirmed(draft);
        inBackground(async () => {
          const id = await saved;
          props.onSaved?.(id);
          await adoptEquipmentPhoto(id, photo.source, photo.template);
        });
      } else createEquipment(draft);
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
        {existing ? <EquipmentImage device={existing} /> : null}
        {!existing && props.photo ? (
          <Row gap={12} align="center">
            <Photo
              source={{ uri: props.photo.uri }}
              width={72}
              height={72}
              alt="Dein Foto"
              testID="equipment-new-photo"
            />
            <Text variant="small" color="muted" style={{ flex: 1 }}>
              Aus dem Foto entsteht nach dem Speichern das Gerätebild.
            </Text>
          </Row>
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

/**
 * The Gerätebild in „Gerät bearbeiten“ (spec 0134, REQ-003, AC-011, AC-012, AC-017): large (the
 * full picture, loaded only here), the Ausgangsfoto small beside the actions; „Neues Foto“ replaces
 * both, „Neu erzeugen“ makes a new image from the Ausgangsfoto, „Bild entfernen“ deletes both
 * after asking. Online only; a stored picture shows offline.
 */
function EquipmentImage(props: { device: Equipment }) {
  const { device } = props;
  const online = useOnlineOnly();
  const pending = useEquipmentImagePending(device.id);
  const image = usePhoto(device.imagePath, 'full');
  const source = usePhoto(device.sourcePhotoPath, 'thumb');
  const [busy, setBusy] = useState(false);
  const locked = online.disabled || pending || busy;

  const newPhoto = () =>
    pickImageFile((file) => {
      setBusy(true);
      inBackground(async () => {
        try {
          const photo = await prepareEquipmentPhoto(file);
          setBusy(false);
          await setEquipmentPhoto(device.id, photo.source, photo.template);
        } finally {
          setBusy(false);
        }
      });
    });

  const remove = () =>
    confirmFirst({
      title: 'Bild entfernen?',
      message: 'Gerätebild und Ausgangsfoto werden gelöscht.',
      confirmLabel: 'Entfernen',
      testID: 'equipment-image-remove-confirm',
      onConfirm: () => {
        inBackground(() => removeEquipmentImage(device.id));
        return undefined;
      },
    });

  return (
    <Stack gap={10}>
      <Photo
        source={image.uri ? { uri: image.uri } : undefined}
        loading={image.loading}
        generating={pending ? EQUIPMENT_GENERATING : undefined}
        placeholderIcon="dumbbell"
        aspectRatio={4 / 3}
        alt={device.imagePath ? `Gerätebild ${device.name}` : undefined}
        testID="equipment-image-photo"
      />
      {pending ? (
        <Text variant="small" color="muted" testID="equipment-image-pending">
          {EQUIPMENT_GENERATING}
        </Text>
      ) : null}
      <Row gap={8} wrap align="center">
        {device.sourcePhotoPath ? (
          <Photo
            source={source.uri ? { uri: source.uri } : undefined}
            loading={source.loading}
            width={44}
            height={44}
            alt="Ausgangsfoto"
            testID="equipment-image-source"
          />
        ) : null}
        <Button
          label="Neues Foto"
          icon="camera"
          variant="secondary"
          disabled={locked}
          hint={online.hint}
          onPress={newPhoto}
          testID="equipment-image-new"
        />
        {device.sourcePhotoPath ? (
          <Button
            label="Neu erzeugen"
            icon="sparkles"
            variant="secondary"
            disabled={locked}
            hint={online.hint}
            onPress={() => inBackground(() => regenerateEquipmentImage(device.id))}
            testID="equipment-image-regenerate"
          />
        ) : null}
        {device.imagePath || device.sourcePhotoPath ? (
          <Button
            label="Bild entfernen"
            icon="trash"
            variant="link"
            quiet
            disabled={locked}
            hint={online.hint}
            onPress={remove}
            testID="equipment-image-remove"
          />
        ) : null}
      </Row>
    </Stack>
  );
}
