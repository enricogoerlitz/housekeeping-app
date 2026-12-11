import { useEquipment, useEquipmentImagePending, useExercises, usePhoto } from '@housekeeping/api';
import {
  bodyPartLabel,
  equipmentGroups,
  exerciseGroups,
  exerciseSubtitle,
  filterEquipmentByBodyPart,
  galleryBodyParts,
  type BodyPart,
  type Equipment,
} from '@housekeeping/core';
import {
  Button,
  Chip,
  ChipBar,
  columnsFor,
  IconButton,
  MediaCard,
  pickImageFile,
  toast,
  useBreakpoint,
} from '@housekeeping/ui';
import { useMemo, useState } from 'react';
import { View } from 'react-native';

import { errorMessage, FAILED_MESSAGE } from '@/features/shell/error-message';
import { useOnlineOnly } from '@/features/shell/offline';

import { CatalogScreen } from './catalog-screen';
import { prepareEquipmentPhoto, type EquipmentPhoto } from './equipment-photo';
import { EquipmentRecognitionSheet } from './equipment-recognition-sheet';
import { EQUIPMENT_GENERATING, EquipmentSheet } from './equipment-sheet';
import { ExerciseSheet } from './exercise-sheet';

/** „Übungen“ (spec 0130, REQ-003): by first Körperteil, „Gewicht × Wdh. · Langhantel“ (AC-008). */
export function ExercisesScreen() {
  const exercises = useExercises();
  const equipment = useEquipment();
  const equipmentById = useMemo(
    () => Object.fromEntries(equipment.map((device) => [device.id, device])),
    [equipment],
  ) as Record<string, Equipment | undefined>;
  const groups = useMemo(() => exerciseGroups(exercises), [exercises]);
  return (
    <CatalogScreen
      title="Übungen"
      singular="Übung"
      plural="Übungen"
      newLabel="Neue Übung"
      searchPlaceholder="Übung suchen oder anlegen …"
      emptyIcon="person-standing"
      emptyText="Mit „Neue Übung“ legst du die erste an."
      entries={exercises}
      groups={groups}
      subtitle={(exercise) => exerciseSubtitle(exercise, equipmentById)}
      renderEditor={(editing, close) => <ExerciseSheet editing={editing} onClose={close} />}
      testID="sport-exercises"
    />
  );
}

/**
 * „Geräte“ (spec 0130, REQ-004; spec 0134, REQ-004): the Geräte-Galerie — tiles by Art with the
 * preview of the Gerätebild (else the symbol), the Körperteile and how many exercises use it; above
 * them the Körperteil filter. „Foto“ recognises a device from a photo („Gerät erkannt“).
 */
export function EquipmentScreen() {
  const equipment = useEquipment();
  const exercises = useExercises();
  const online = useOnlineOnly();
  const [bodyPart, setBodyPart] = useState<BodyPart | undefined>();
  const [photo, setPhoto] = useState<EquipmentPhoto | undefined>();
  const parts = useMemo(() => galleryBodyParts(equipment), [equipment]);
  const shownPart = bodyPart && parts.includes(bodyPart) ? bodyPart : undefined;
  const groups = useMemo(
    () => equipmentGroups(filterEquipmentByBodyPart(equipment, shownPart)),
    [equipment, shownPart],
  );
  const usage = useMemo(() => {
    const counts = new Map<string, number>();
    for (const exercise of exercises) {
      if (exercise.equipmentId) {
        counts.set(exercise.equipmentId, (counts.get(exercise.equipmentId) ?? 0) + 1);
      }
    }
    return counts;
  }, [exercises]);
  const subtitle = (device: Equipment) => {
    const count = usage.get(device.id) ?? 0;
    return [
      device.bodyParts.map(bodyPartLabel).join(', '),
      count === 0 ? undefined : count === 1 ? '1 Übung' : `${count} Übungen`,
    ]
      .filter(Boolean)
      .join(' · ');
  };
  const takePhoto = () =>
    pickImageFile((file) => {
      prepareEquipmentPhoto(file).then(setPhoto, (caught: unknown) =>
        toast.show({ message: errorMessage(caught, FAILED_MESSAGE) }),
      );
    });

  return (
    <CatalogScreen
      title="Geräte"
      singular="Gerät"
      plural="Geräte"
      newLabel="Neues Gerät"
      searchPlaceholder="Gerät suchen oder anlegen …"
      emptyIcon="dumbbell"
      emptyText="Mit „Neues Gerät“ legst du das erste an."
      entries={equipment}
      groups={groups}
      subtitle={subtitle}
      headerAction={
        <PhotoButton disabled={online.disabled} hint={online.hint} onPress={takePhoto} />
      }
      filter={
        parts.length > 0 ? (
          <ChipBar
            chips={[undefined, ...parts].map((part) => (
              <Chip
                key={part ?? 'all'}
                label={part ? bodyPartLabel(part) : 'Alle'}
                selected={part === shownPart}
                onPress={() => setBodyPart(part)}
                testID={`sport-equipment-filter-${part ?? 'all'}`}
              />
            ))}
            testID="sport-equipment-filter"
          />
        ) : null
      }
      renderItems={(items, open) => (
        <EquipmentTiles items={items} subtitle={subtitle} onOpen={open} />
      )}
      renderEditor={(editing, close) => <EquipmentSheet editing={editing} onClose={close} />}
      extra={(open) =>
        photo ? (
          <EquipmentRecognitionSheet
            photo={photo}
            primaryLabel="Zum Gerät"
            onDone={(result) => {
              setPhoto(undefined);
              if (!result.created) open(result.equipmentId);
            }}
            onClose={() => setPhoto(undefined)}
          />
        ) : null
      }
      testID="sport-equipment"
    />
  );
}

/** „Foto“ (AC-001, AC-004): on phones a camera symbol beside the „+“, wider a small button. */
function PhotoButton(props: { disabled: boolean; hint?: string; onPress: () => void }) {
  const { isPhone } = useBreakpoint();
  return isPhone ? (
    <IconButton
      icon="camera"
      label="Gerät per Foto erkennen"
      disabled={props.disabled}
      hint={props.hint}
      onPress={props.onPress}
      testID="sport-equipment-photo"
    />
  ) : (
    <Button
      label="Foto"
      icon="camera"
      size="sm"
      variant="secondary"
      disabled={props.disabled}
      hint={props.hint}
      onPress={props.onPress}
      testID="sport-equipment-photo"
    />
  );
}

const TILE_GAP = 12;
const TILE_MIN = 150;

/** The tiles of one Art, as many columns as the width allows (two on phones). */
function EquipmentTiles(props: {
  items: Equipment[];
  subtitle: (device: Equipment) => string;
  onOpen: (id: string) => void;
}) {
  const [width, setWidth] = useState(0);
  const columns =
    width > 0 ? columnsFor(width, { minColumnWidth: TILE_MIN, minColumns: 2, gap: TILE_GAP }) : 2;
  const tileWidth = width > 0 ? (width - TILE_GAP * (columns - 1)) / columns : undefined;
  return (
    <View
      onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
      style={{ flexDirection: 'row', flexWrap: 'wrap', gap: TILE_GAP }}
    >
      {props.items.map((device) => (
        <View
          key={device.id}
          style={tileWidth !== undefined ? { width: tileWidth } : { width: '47%' }}
        >
          <EquipmentTile device={device} subtitle={props.subtitle(device)} onOpen={props.onOpen} />
        </View>
      ))}
    </View>
  );
}

/** A tile: only the preview (480 px) is loaded here; the full picture in „Gerät bearbeiten“. */
function EquipmentTile(props: {
  device: Equipment;
  subtitle: string;
  onOpen: (id: string) => void;
}) {
  const { device } = props;
  const thumb = usePhoto(device.imagePath, 'thumb');
  const pending = useEquipmentImagePending(device.id);
  const uri = thumb.uri;
  const image = useMemo(() => (uri ? { uri } : undefined), [uri]);
  return (
    <MediaCard
      title={device.name}
      meta={pending ? EQUIPMENT_GENERATING : props.subtitle || undefined}
      image={image}
      placeholderIcon="dumbbell"
      layout="photoTop"
      photoAspectRatio={4 / 3}
      generating={pending ? EQUIPMENT_GENERATING : undefined}
      onPress={() => props.onOpen(device.id)}
      testID={`sport-equipment-row-${device.id}`}
    />
  );
}
