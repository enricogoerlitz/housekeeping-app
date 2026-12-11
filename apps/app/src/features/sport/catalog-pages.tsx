import { useEquipment, useEquipmentImagePending, useExercises, usePhoto } from '@housekeeping/api';
import {
  bodyPartLabel,
  equipmentGroups,
  equipmentListView,
  exerciseGroups,
  exerciseSubtitle,
  filterEquipmentByBodyPart,
  galleryBodyParts,
  type BodyPart,
  type Equipment,
  type ListView,
} from '@housekeeping/core';
import {
  Chip,
  ChipBar,
  columnsFor,
  MediaCard,
  pickImageFile,
  Text,
  toast,
  useBreakpoint,
  ViewTabs,
} from '@housekeeping/ui';
import { useRouter } from 'expo-router';
import { useMemo, useState, type ReactNode } from 'react';
import { View } from 'react-native';

import { errorMessage, FAILED_MESSAGE } from '@/features/shell/error-message';
import {
  ListEntry,
  ListViewSwitch,
  useListView,
  useRowPhoto,
  useRowTitleLines,
} from '@/features/shell/list-view';
import { OwnPhoto } from '@/features/shell/own-photo';
import { usePageParams } from '@/lib/url-state';

import { CatalogScreen } from './catalog-screen';
import { prepareEquipmentPhoto, type EquipmentPhoto } from './equipment-photo';
import { EquipmentRecognitionSheet } from './equipment-recognition-sheet';
import { EQUIPMENT_GENERATING, EquipmentSheet } from './equipment-sheet';
import { exerciseHref } from './exercise-links';
import { ExerciseSheet } from './exercise-sheet';

type CatalogTab = 'uebungen' | 'geraete';

/**
 * „Übungen“ with its tabs „Übungen · Geräte“ (spec 0152, REQ-003, S-05): the tab in the address
 * (`?reiter=geraete`), so the old page „Geräte“ is a link to it (REQ-004).
 */
export function CatalogPage() {
  const address = usePageParams('uebungen');
  const tab = address.params.reiter ?? 'uebungen';
  const tabs = (
    <ViewTabs<CatalogTab>
      label="Übungen"
      value={tab}
      onChange={(next) => address.replace({ reiter: next === 'uebungen' ? undefined : next })}
      options={[
        { value: 'uebungen', label: 'Übungen' },
        { value: 'geraete', label: 'Geräte' },
      ]}
      testID="sport-catalog-tab"
    />
  );
  return tab === 'geraete' ? <EquipmentScreen tabs={tabs} /> : <ExercisesScreen tabs={tabs} />;
}

/**
 * „Übungen“ (spec 0130, REQ-003): by first Körperteil, „Gewicht × Wdh. · Langhantel“ (AC-008). A
 * tap opens the exercise's page with its history (spec 0152, REQ-005, S-11); ✎ there edits.
 */
function ExercisesScreen(props: { tabs: ReactNode }) {
  const router = useRouter();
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
      onOpen={(id) => router.push(exerciseHref(id, true))}
      tabs={props.tabs}
      testID="sport-exercises"
    />
  );
}

/**
 * „Geräte“ (spec 0130, REQ-004; spec 0134, REQ-004): by Art with the preview of the Gerätebild
 * (else the symbol), the Körperteile and how many exercises use it; above them the Körperteil
 * filter. „Per Foto erkennen“ in „Neues Gerät“ recognises a device from a photo („Gerät erkannt“;
 * spec 0152, REQ-008: no second create button in the head). A list until a device has a photo;
 * only then „Kacheln“ or „Liste“ with the switch of Zuhause, remembered on this device (spec 0145;
 * spec 0152, AC-022).
 */
function EquipmentScreen(props: { tabs: ReactNode }) {
  const equipment = useEquipment();
  const exercises = useExercises();
  const [bodyPart, setBodyPart] = useState<BodyPart | undefined>();
  const [photo, setPhoto] = useState<EquipmentPhoto | undefined>();
  const listView = useListView('equipment');
  const anyPhoto = equipment.some((device) => !!device.imagePath);
  const view = equipmentListView({ equipment: listView.view }, anyPhoto);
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
      title="Übungen"
      singular="Gerät"
      plural="Geräte"
      newLabel="Neues Gerät"
      searchPlaceholder="Gerät suchen oder anlegen …"
      emptyIcon="dumbbell"
      emptyText="Mit „Neues Gerät“ legst du das erste an."
      entries={equipment}
      groups={groups}
      subtitle={subtitle}
      filter={
        // The switch at the end of the filter row, as in Zuhause (spec 0038, decision 1).
        <ChipBar
          chips={
            parts.length > 0
              ? [undefined, ...parts].map((part) => (
                  <Chip
                    key={part ?? 'all'}
                    label={part ? bodyPartLabel(part) : 'Alle'}
                    selected={part === shownPart}
                    onPress={() => setBodyPart(part)}
                    testID={`sport-equipment-filter-${part ?? 'all'}`}
                  />
                ))
              : null
          }
          trailing={
            anyPhoto ? (
              <ListViewSwitch
                value={view}
                onChange={listView.setView}
                testID="sport-equipment-view"
              />
            ) : null
          }
          testID="sport-equipment-filter"
        />
      }
      renderItems={(items, open) => (
        <EquipmentItems
          view={view}
          items={items}
          subtitle={subtitle}
          onOpen={open}
          withPhotos={anyPhoto}
        />
      )}
      renderEditor={(editing, close) => (
        <EquipmentSheet
          editing={editing}
          onClose={close}
          onPhoto={() => {
            close();
            takePhoto();
          }}
        />
      )}
      tabs={props.tabs}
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

const GAP = 12;
const TILE_MIN = 150;
/** As the rows of Zuhause's lists on the desktop (activities, restaurants). */
const ROW_MIN = 320;

/**
 * The devices of one Art: tiles, as many columns as the width allows (two on phones), or rows as in
 * Zuhause's lists (spec 0145): one column on phones, two on tablets, desktop by width.
 */
function EquipmentItems(props: {
  view: ListView;
  items: Equipment[];
  subtitle: (device: Equipment) => string;
  onOpen: (id: string) => void;
  /** Without any photo the rows carry no placeholder picture (spec 0152, REQ-008). */
  withPhotos: boolean;
}) {
  const { isPhone, bp } = useBreakpoint();
  const [width, setWidth] = useState(0);
  const tiles = props.view === 'tiles';
  const columns = tiles
    ? width > 0
      ? columnsFor(width, { minColumnWidth: TILE_MIN, minColumns: 2, gap: GAP })
      : 2
    : isPhone
      ? 1
      : bp !== 'desktop' || width === 0
        ? 2
        : columnsFor(width, { minColumnWidth: ROW_MIN, minColumns: 2, gap: GAP });
  const cellWidth =
    columns === 1
      ? '100%'
      : width > 0
        ? (width - GAP * (columns - 1)) / columns
        : tiles
          ? '47%'
          : '48.5%';
  return (
    <View
      testID={tiles ? 'sport-equipment-tiles' : 'sport-equipment-list'}
      onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
      style={{ flexDirection: 'row', flexWrap: 'wrap', gap: GAP }}
    >
      {props.items.map((device) => (
        <View key={device.id} style={{ width: cellWidth }}>
          {tiles ? (
            <EquipmentTile
              device={device}
              subtitle={props.subtitle(device)}
              onOpen={props.onOpen}
            />
          ) : (
            <EquipmentRow
              device={device}
              subtitle={props.subtitle(device)}
              onOpen={props.onOpen}
              withPhoto={props.withPhotos}
            />
          )}
        </View>
      ))}
    </View>
  );
}

/** „Liste“ (spec 0145, REQ-001): a row as in Zuhause, the preview small, else the symbol. */
function EquipmentRow(props: {
  device: Equipment;
  subtitle: string;
  onOpen: (id: string) => void;
  withPhoto: boolean;
}) {
  const { device } = props;
  const photo = useRowPhoto(56);
  const titleLines = useRowTitleLines();
  const pending = useEquipmentImagePending(device.id);
  const meta = pending ? EQUIPMENT_GENERATING : props.subtitle;
  const id = `sport-equipment-row-${device.id}`;
  return (
    <ListEntry
      testID={id}
      label={device.name}
      selected={false}
      onPress={() => props.onOpen(device.id)}
    >
      {props.withPhoto ? (
        <OwnPhoto
          photoPath={device.imagePath}
          name={device.name}
          placeholderIcon="dumbbell"
          size="thumb"
          width={photo}
          height={photo}
          testID={id}
        />
      ) : null}
      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
        <Text variant="rowTitle" numberOfLines={titleLines}>
          {device.name}
        </Text>
        {meta ? (
          <Text variant="small" color="muted" numberOfLines={1}>
            {meta}
          </Text>
        ) : null}
      </View>
    </ListEntry>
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
