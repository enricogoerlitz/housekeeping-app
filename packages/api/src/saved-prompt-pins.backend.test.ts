// Spec 0146: pinned prompts, per person — set and removed through set_saved_prompt_pin, read from
// the cache, invisible to the other members (RLS), gone with their prompt.
import { describe, expect, it } from 'vitest';

import { H, withBackend } from './backend-test-helpers';
import { householdToRows, rowsToHousehold } from './db/mapping';
import { deleteSavedPrompt, toggleSavedPromptPin } from './saved-prompts';
import { ENRICO, NADJA } from './seed/demo';
import { getData, OfflineError } from './store';

const fx = withBackend();

const NADJAS = '00000000-0000-4000-8000-0000000001a1';
const OWN = '00000000-0000-4000-8000-0000000001a2';

function prompts(): void {
  fx.server.insertRows(H, {
    saved_prompts: [
      {
        id: NADJAS,
        household_id: H,
        title: 'P0146 Einkauf sortieren',
        prompt: 'Sortiere meine Liste nach Laden.',
        author_id: NADJA,
      },
      {
        id: OWN,
        household_id: H,
        title: 'P0146 Resteessen',
        prompt: 'Was koche ich aus den Resten?',
        author_id: ENRICO,
      },
    ],
  });
}

const pinOf = (promptId: string) =>
  getData().savedPrompts.find((prompt) => prompt.id === promptId)?.pins?.[ENRICO];

describe('pinned prompts (spec 0146)', () => {
  it("AC-006: Enrico pins Nadja's prompt with one call; it shows at once and stays after the sync", async () => {
    prompts();
    await fx.startEnrico();
    fx.clearCalls();
    toggleSavedPromptPin(NADJAS);
    expect(pinOf(NADJAS)).toEqual(expect.any(String));
    await fx.settle();
    expect(fx.calls.filter((call) => call.fn !== 'syncPull')).toEqual([
      { fn: 'setSavedPromptPin', args: [NADJAS, true] },
    ]);
    expect(fx.server.rows(H, 'saved_prompt_pins')).toEqual([
      expect.objectContaining({ prompt_id: NADJAS, member_id: ENRICO }),
    ]);
    expect(pinOf(NADJAS)).toEqual(expect.any(String));
    expect(pinOf(OWN)).toBeUndefined();
  });

  it('AC-007: the second toggle removes the pin', async () => {
    prompts();
    await fx.startEnrico();
    toggleSavedPromptPin(OWN);
    await fx.settle();
    fx.clearCalls();
    toggleSavedPromptPin(OWN);
    expect(pinOf(OWN)).toBeUndefined();
    await fx.settle();
    expect(fx.calls.filter((call) => call.fn !== 'syncPull')).toEqual([
      { fn: 'setSavedPromptPin', args: [OWN, false] },
    ]);
    expect(fx.server.rows(H, 'saved_prompt_pins')).toEqual([]);
    expect(pinOf(OWN)).toBeUndefined();
  });

  it("AC-010: Enrico's pin never reaches Nadja's device; hers stays her own", async () => {
    prompts();
    await fx.startEnrico();
    const nadja = await fx.startNadja();
    toggleSavedPromptPin(OWN);
    await fx.settle(nadja);
    expect(fx.nadjaData(nadja).savedPrompts.every((prompt) => prompt.pins === undefined)).toBe(
      true,
    );
    await fx.server.transport(NADJA).setSavedPromptPin(NADJAS, true);
    await fx.settle(nadja);
    expect(getData().savedPrompts.find((prompt) => prompt.id === NADJAS)?.pins).toBeUndefined();
    expect(pinOf(OWN)).toEqual(expect.any(String));
  });

  it('AC-012: deleting a pinned prompt sends only the prompt; the pin goes along everywhere', async () => {
    prompts();
    await fx.startEnrico();
    const nadja = await fx.startNadja();
    toggleSavedPromptPin(OWN);
    await fx.server.transport(NADJA).setSavedPromptPin(OWN, true);
    await fx.settle(nadja);
    fx.clearCalls();
    deleteSavedPrompt(OWN);
    await fx.settle(nadja);
    expect(fx.calls.find((call) => call.fn === 'applyChanges')?.args[1]).toEqual([
      { kind: 'delete', table: 'saved_prompts', id: OWN },
    ]);
    expect(fx.server.rows(H, 'saved_prompt_pins')).toEqual([]);
    expect(fx.nadjaData(nadja).savedPrompts.map((prompt) => prompt.id)).toEqual([NADJAS]);
  });

  it('AC-012: a prompt Nadja deleted meanwhile cannot be pinned; nothing is sent', async () => {
    await fx.startEnrico();
    fx.clearCalls();
    expect(() => toggleSavedPromptPin(NADJAS)).toThrow('Den Prompt gibt es nicht mehr.');
    await fx.settle();
    expect(fx.calls.filter((call) => call.fn !== 'syncPull')).toEqual([]);
  });

  it('AC-008: offline pinning is refused and nothing changes', async () => {
    prompts();
    await fx.startEnrico();
    fx.environment.setOnline(false);
    expect(() => toggleSavedPromptPin(NADJAS)).toThrow(OfflineError);
    expect(pinOf(NADJAS)).toBeUndefined();
  });

  it('AC-013: a prompt of another household is not found', async () => {
    await fx.startEnrico();
    await expect(
      fx.server.transport(ENRICO).setSavedPromptPin(crypto.randomUUID(), true),
    ).rejects.toMatchObject({ kind: 'permanent', code: 'prompt_not_found' });
  });

  it('AC-009: a pin maps to a row keyed prompt_id:member_id with its time, and back', async () => {
    prompts();
    await fx.startEnrico();
    const data = getData();
    const at = '2026-12-11T10:00:00.000Z';
    const rows = householdToRows({
      ...data,
      savedPrompts: data.savedPrompts.map((prompt) =>
        prompt.id === OWN ? { ...prompt, pins: { [ENRICO]: at } } : prompt,
      ),
    });
    expect(rows.saved_prompt_pins).toEqual([
      {
        id: `${OWN}:${ENRICO}`,
        household_id: H,
        prompt_id: OWN,
        member_id: ENRICO,
        created_at: at,
      },
    ]);
    const tables = {
      saved_prompts: Object.fromEntries((rows.saved_prompts ?? []).map((row) => [row.id, row])),
      saved_prompt_pins: { [`${OWN}:${ENRICO}`]: rows.saved_prompt_pins![0]! },
    };
    const small = {
      households: rows.households ?? [],
      household_members: rows.household_members ?? [],
    };
    const back = rowsToHousehold(tables, small, H).savedPrompts;
    expect(back.find((prompt) => prompt.id === OWN)?.pins).toEqual({ [ENRICO]: at });
    expect(back.find((prompt) => prompt.id === NADJAS)?.pins).toBeUndefined();
  });
});
