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
  equipmentLinkHits,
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
  SearchOrCreate,
  Sheet,
  Stack,
  Text,
  TextField,
  toast,
} from '@housekeeping/ui';
import { useState } from 'react';
import { View } from 'react-native';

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
 * „Gerät anlegen“ and „Gerät bearbeiten“ (spec 0130, REQ-004): Name, Art, Körperteile, „Andere
 * Namen“ and the exercises on it; „Gerät löschen“ asks first and names how many exercises lose
 * their device (they stay). Offline everything is shown, nothing is saved.
 */
export function EquipmentSheet(props: {
  editing: CatalogEditing;
  onClose: () => void;
  /** Spec 0134, AC-006: „Gerät anlegen“ from the AI's suggestion. */
  prefill?: NewEquipmentSuggestion;
  /** Spec 0134: the photo that goes to the new device after „Anlegen“. */
  photo?: EquipmentPhoto;
  /** The new device is on the server (only with `photo`). */
  onSaved?: (equipmentId: Id) => void;
  /** Spec 0152, REQ-008: „Per Foto erkennen“ in „Gerät anlegen“, instead of a second head button. */
  onPhoto?: () => void;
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
  // Spec 0201, REQ-017 (SA11-16): exercises put on this device with „Speichern“.
  const [linked, setLinked] = useState<readonly Id[]>([]);
  const [linkQuery, setLinkQuery] = useState('');
  const [dirty, setDirty] = useState(false);
  const touch = () => {
    setDirty(true);
    setError(undefined);
  };

  const onIt = existing
    ? exercises
        .filter((exercise) => exercise.equipmentId === existing.id || linked.includes(exercise.id))
        .sort((a, b) => a.name.localeCompare(b.name, 'de-DE'))
    : [];
  const linkHits = existing
    ? equipmentLinkHits(
        linkQuery,
        exercises.filter((exercise) => !linked.includes(exercise.id)),
        existing.id,
      )
    : [];
  const deviceName = (id: Id | undefined) =>
    equipment.find((device) => device.id === id)?.name ?? '';
  const kindLabel = EQUIPMENT_KINDS.find((entry) => entry.key === kind)?.label ?? 'Ohne Art';
  const canSave = !online.disabled && !catalogNameProblem(name);

  const save = () => {
    const draft = { name, kind, bodyParts, aliases: parseAliases(aliases) };
    const photo = props.photo;
    try {
      if (existing) updateEquipment(existing.id, draft, linked);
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
      // Spec 0156, REQ-008 (R-27).
      title={isNew ? 'Gerät anlegen' : 'Gerät bearbeiten'}
      onClose={() => discardFirst(dirty, props.onClose, 'equipment-discard')}
      actions={{
        primary: {
          label: isNew ? 'Anlegen' : 'Speichern',
          onPress: save,
          disabled: !canSave,
          testID: 'equipment-save',
        },
      }}
      testID="equipment-sheet"
    >
      <Stack gap={18}>
        {online.hint ? (
          <Text variant="small" color="warn" testID="equipment-offline">
            {online.hint}
          </Text>
        ) : null}
        {/* Spec 0152, REQ-008 (S-15): the name first, the picture small beside it. */}
        <Row gap={12} align="flex-end">
          {existing ? <EquipmentThumb device={existing} /> : null}
          {!existing && props.photo ? (
            <Photo
              source={{ uri: props.photo.uri }}
              width={THUMB}
              height={THUMB}
              alt="Dein Foto"
              testID="equipment-new-photo"
            />
          ) : null}
          <View style={{ flex: 1, minWidth: 0 }}>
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
          </View>
        </Row>
        {existing ? <EquipmentImageActions device={existing} /> : null}
        {!existing && props.photo ? (
          <Text variant="small" color="muted">
            Aus dem Foto entsteht nach dem Anlegen das Gerätebild.
          </Text>
        ) : null}
        {!existing && !props.photo && props.onPhoto ? (
          <Row>
            <Button
              label="Per Foto erkennen"
              icon="camera"
              variant="secondary"
              size="sm"
              disabled={online.disabled}
              hint={online.hint}
              onPress={props.onPhoto}
              testID="equipment-photo"
            />
          </Row>
        ) : null}
        {/* Spec 0201, REQ-017: high in the window, so the hits of the search show below it. */}
        {existing ? (
          <Stack gap={6}>
            <Text variant="smallStrong">Übungen an diesem Gerät</Text>
            <Text variant="small" color="muted" testID="equipment-exercises">
              {onIt.length === 0 ? 'Noch keine' : onIt.map((exercise) => exercise.name).join(', ')}
            </Text>
            {online.disabled ? null : (
              <SearchOrCreate
                query={linkQuery}
                onQueryChange={setLinkQuery}
                label="Übung verknüpfen"
                placeholder="Übung verknüpfen …"
                clearLabel="Suche leeren"
                hits={linkHits.map((exercise) => ({
                  key: exercise.id,
                  title: exercise.name,
                  // It moves from its device to this one.
                  detail: exercise.equipmentId
                    ? `jetzt an „${deviceName(exercise.equipmentId)}“`
                    : undefined,
                }))}
                onSelect={(id) => {
                  setLinked((current) => [...current, id]);
                  setLinkQuery('');
                  touch();
                }}
                createOptions={[]}
                onCreate={() => undefined}
                testID="equipment-link"
              />
            )}
          </Stack>
        ) : null}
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

/** The side of the picture beside the name (spec 0152, REQ-008). */
const THUMB = 72;

/**
 * The Gerätebild small beside the name (spec 0134, REQ-003; spec 0152, REQ-008): the preview,
 * the symbol without one, „Bild entsteht …“ while it is made.
 */
function EquipmentThumb(props: { device: Equipment }) {
  const { device } = props;
  const pending = useEquipmentImagePending(device.id);
  const image = usePhoto(device.imagePath, 'thumb');
  return (
    <Photo
      source={image.uri ? { uri: image.uri } : undefined}
      loading={image.loading}
      generating={pending ? EQUIPMENT_GENERATING : undefined}
      placeholderIcon="dumbbell"
      width={THUMB}
      height={THUMB}
      alt={device.imagePath ? `Gerätebild ${device.name}` : undefined}
      testID="equipment-image-photo"
    />
  );
}

/**
 * The actions of the Gerätebild in „Gerät bearbeiten“ (spec 0134, REQ-003, AC-011, AC-012,
 * AC-017): the Ausgangsfoto small beside them; „Neues Foto“ replaces both, „Neu erzeugen“ makes a
 * new image from the Ausgangsfoto, „Bild entfernen“ deletes both after asking. Online only.
 */
function EquipmentImageActions(props: { device: Equipment }) {
  const { device } = props;
  const online = useOnlineOnly();
  const pending = useEquipmentImagePending(device.id);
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
          label={device.imagePath ? 'Neues Foto' : 'Foto hinzufügen'}
          icon="camera"
          variant="secondary"
          size="sm"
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
            size="sm"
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
