// Timer-Vorlagen of the Zirkel-Timer (spec 0234, REQ-004, REQ-005): the household's, on the diff path,
// online only (rule 4); read and started offline. Every member changes and deletes every one, the
// creator stays. Names and settings are checked here first, the database again.
import {
  CIRCUIT_NAME_MAX,
  CircuitConfigSchema,
  circuitTemplateName,
  circuitTemplateNamed,
  templatesToTake,
  type CircuitConfig,
  type CircuitTemplate,
  type Id,
  type TimerTemplate,
} from '@housekeeping/core';

import {
  commit,
  commitConfirmed,
  getData,
  getState,
  isOffline,
  newId,
  snapshot,
  updateData,
} from './store';

function newTemplate(name: string, config: CircuitConfig): CircuitTemplate {
  const clean = circuitTemplateName(name).slice(0, CIRCUIT_NAME_MAX).trim();
  if (clean === '') throw new Error('Gib der Vorlage einen Namen.');
  if (circuitTemplateNamed(getData().circuitTemplates, clean)) {
    throw new Error(`Eine Vorlage „${clean}“ gibt es schon.`);
  }
  return {
    id: newId(),
    name: clean,
    config: CircuitConfigSchema.parse(config),
    // As the device shows it; the server sets the creator itself (AC-018).
    createdBy: getState().currentMemberId ?? null,
  };
}

const add = (template: CircuitTemplate) => () => {
  updateData((data) => ({ ...data, circuitTemplates: [...data.circuitTemplates, template] }));
  return template.id;
};

/** „Als Vorlage speichern“ (AC-013). Returns its id. */
export function createCircuitTemplate(name: string, config: CircuitConfig): Id {
  return commit({ path: 'diff' }, add(newTemplate(name, config)));
}

/** „Vorlage ändern“ (AC-015): the settings; returns „Rückgängig“. */
export function changeCircuitTemplate(id: Id, config: CircuitConfig): () => boolean {
  if (!getData().circuitTemplates.some((template) => template.id === id)) {
    throw new Error('Diese Vorlage gibt es nicht mehr.');
  }
  const next = CircuitConfigSchema.parse(config);
  const undo = snapshot();
  commit({ path: 'diff' }, () =>
    updateData((data) => ({
      ...data,
      circuitTemplates: data.circuitTemplates.map((template) =>
        template.id === id ? { ...template, config: next } : template,
      ),
    })),
  );
  return undo;
}

/** „Löschen“ (AC-016), for everyone; returns „Rückgängig“, which inserts it again with its id. */
export function deleteCircuitTemplate(id: Id): () => boolean {
  const undo = snapshot();
  commit({ path: 'diff', maxDeletes: { circuit_templates: 1 } }, () =>
    updateData((data) => ({
      ...data,
      circuitTemplates: data.circuitTemplates.filter((template) => template.id !== id),
    })),
  );
  return undo;
}

/**
 * REQ-005: brings this device's templates to the household, one after the other. `onArrived` is
 * called with a template's id on the device only once the server has it (or the household had it
 * already), so nothing is dropped from the device before. True when none is left; otherwise a later
 * call takes the rest, without doubles (`templatesToTake`).
 */
export async function takeOverCircuits(
  templates: readonly TimerTemplate[],
  onArrived: (deviceId: string, id: Id | undefined) => void,
): Promise<boolean> {
  const householdId = getState().activeHouseholdId;
  const plan = templatesToTake(templates, getData().circuitTemplates);
  for (const { deviceId, id } of plan.known) onArrived(deviceId, id);
  let complete = true;
  for (const { deviceId, name, config } of plan.create) {
    try {
      // Offline, signed out or in another household meanwhile: the rest waits on the device.
      if (isOffline() || getState().activeHouseholdId !== householdId) return false;
      const id = await commitConfirmed(
        {
          path: 'diff',
          rejectedMessage: () => `Die Zirkel-Vorlage „${name}“ bleibt auf diesem Gerät.`,
        },
        add(newTemplate(name, config)),
      );
      onArrived(deviceId, id);
    } catch {
      complete = false;
    }
  }
  return complete;
}
