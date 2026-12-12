// Gerät per Foto (spec 0134): what the sheet „Gerät erkannt“ offers from the answer of
// ai-equipment, and the Körperteil filter of the Geräte-Galerie. Pure, so the app only shows it.
import type { EquipmentRecognitionReply } from './ai-contract';
import {
  BODY_PARTS,
  type BodyPart,
  type Equipment,
  type EquipmentKind,
  type Exercise,
} from './sport-catalog';
import { normalizeText } from './text';
import type { Id } from './types';

export type EquipmentLikelihood = EquipmentRecognitionReply['matches'][number]['likelihood'];

/** A device the catalogue lacks, as „Neues Gerät“ starts with it (REQ-002). */
export interface NewEquipmentSuggestion {
  name: string;
  kind?: EquipmentKind;
  bodyParts: BodyPart[];
}

export interface RecognitionChoices {
  /** False: the photo shows no training device (AC-003). */
  recognized: boolean;
  /** Devices of the household, most likely first, each once (AC-001, AC-002). */
  candidates: { equipment: Equipment; likelihood: EquipmentLikelihood }[];
  /** Only when no device of that name exists (AC-007). */
  suggestion?: NewEquipmentSuggestion;
  /** Catalogue exercises the AI named for the photo (Entscheidung 10). */
  exerciseIds: Id[];
}

/**
 * The answer as the sheet shows it: only devices the household has, none twice; a suggested new
 * device whose name exists is that device among the candidates instead.
 */
export function recognitionChoices(
  reply: EquipmentRecognitionReply,
  equipment: readonly Equipment[],
): RecognitionChoices {
  const byId = new Map(equipment.map((device) => [device.id, device]));
  const candidates: RecognitionChoices['candidates'] = [];
  const add = (device: Equipment | undefined, likelihood: EquipmentLikelihood) => {
    if (device && !candidates.some((candidate) => candidate.equipment.id === device.id)) {
      candidates.push({ equipment: device, likelihood });
    }
  };
  for (const match of reply.matches) add(byId.get(match.equipmentId), match.likelihood);
  let suggestion: NewEquipmentSuggestion | undefined;
  if (reply.suggestion) {
    const key = normalizeText(reply.suggestion.name);
    const existing = equipment.find((device) => normalizeText(device.name) === key);
    if (existing) add(existing, 'medium');
    else {
      suggestion = {
        name: reply.suggestion.name.trim(),
        ...(reply.suggestion.kind ? { kind: reply.suggestion.kind } : {}),
        bodyParts: [...new Set(reply.suggestion.bodyParts)],
      };
    }
  }
  return {
    recognized: reply.recognized,
    candidates,
    ...(suggestion ? { suggestion } : {}),
    exerciseIds: [...new Set(reply.exerciseIds)],
  };
}

const byName = (a: { name: string }, b: { name: string }) =>
  a.name.localeCompare(b.name, 'de-DE', { sensitivity: 'base' });

/**
 * „Übungen daran“ (Entscheidung 10): the exercises on the chosen device by name; when it has none
 * (or nothing is chosen), the catalogue exercises the AI named, in its order.
 */
export function exercisesForChoice(
  equipmentId: Id | undefined,
  suggestedIds: readonly Id[],
  exercises: readonly Exercise[],
): Exercise[] {
  const onIt = equipmentId
    ? exercises.filter((exercise) => exercise.equipmentId === equipmentId).sort(byName)
    : [];
  if (onIt.length > 0) return onIt;
  const byId = new Map(exercises.map((exercise) => [exercise.id, exercise]));
  return [...new Set(suggestedIds)].flatMap((id) => {
    const exercise = byId.get(id);
    return exercise ? [exercise] : [];
  });
}

/** AC-016: the Körperteil filters of the gallery, only those some device has, in catalogue order. */
export function galleryBodyParts(equipment: readonly Equipment[]): BodyPart[] {
  const present = new Set(equipment.flatMap((device) => device.bodyParts));
  return BODY_PARTS.map((part) => part.key).filter((key) => present.has(key));
}

/** AC-016: the devices with the Körperteil; all of them for „Alle“ (undefined). */
export function filterEquipmentByBodyPart(
  equipment: readonly Equipment[],
  bodyPart: BodyPart | undefined,
): Equipment[] {
  return bodyPart
    ? equipment.filter((device) => device.bodyParts.includes(bodyPart))
    : [...equipment];
}
