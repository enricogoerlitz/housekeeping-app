import { useEquipment, useExercises } from '@housekeeping/api';
import {
  bodyPartLabel,
  equipmentGroups,
  exerciseGroups,
  exerciseSubtitle,
  type Equipment,
} from '@housekeeping/core';
import { useMemo } from 'react';

import { CatalogScreen } from './catalog-screen';
import { EquipmentSheet } from './equipment-sheet';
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
 * „Geräte“ (spec 0130, REQ-004): by Art (AC-016), each with its Körperteile and how many exercises
 * use it — the Art is the group heading, so the line does not repeat it.
 */
export function EquipmentScreen() {
  const equipment = useEquipment();
  const exercises = useExercises();
  const groups = useMemo(() => equipmentGroups(equipment), [equipment]);
  const usage = useMemo(() => {
    const counts = new Map<string, number>();
    for (const exercise of exercises) {
      if (exercise.equipmentId) {
        counts.set(exercise.equipmentId, (counts.get(exercise.equipmentId) ?? 0) + 1);
      }
    }
    return counts;
  }, [exercises]);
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
      subtitle={(device) => {
        const count = usage.get(device.id) ?? 0;
        return [
          device.bodyParts.map(bodyPartLabel).join(', '),
          count === 0 ? undefined : count === 1 ? '1 Übung' : `${count} Übungen`,
        ]
          .filter(Boolean)
          .join(' · ');
      }}
      renderEditor={(editing, close) => <EquipmentSheet editing={editing} onClose={close} />}
      testID="sport-equipment"
    />
  );
}
