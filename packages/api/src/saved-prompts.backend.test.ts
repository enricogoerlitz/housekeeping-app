// Spec 0101: saved prompts of the AI Agent — created, changed and deleted by every member of the
// household through apply_changes, the author set by the server, synced to the other device.
import { describe, expect, it } from 'vitest';

import { H, withBackend } from './backend-test-helpers';
import { householdToRows, rowsToHousehold } from './db/mapping';
import { createSavedPrompt, deleteSavedPrompt, updateSavedPrompt } from './saved-prompts';
import { ENRICO, NADJA } from './seed/demo';
import { getData, OfflineError } from './store';

const fx = withBackend();

const NADJAS = '00000000-0000-4000-8000-0000000001a1';

function nadjasPrompt(): void {
  fx.server.insertRows(H, {
    saved_prompts: [
      {
        id: NADJAS,
        household_id: H,
        title: 'Einkauf sortieren',
        prompt: 'Sortiere meine Liste nach Laden.',
        author_id: NADJA,
      },
    ],
  });
}

describe('saved prompts (spec 0101)', () => {
  it('AC-005: "Resteessen" is saved with her as author and shows on Nadja\'s device', async () => {
    await fx.startEnrico();
    const id = createSavedPrompt({
      title: '  Resteessen ',
      prompt: 'Was koche ich aus den Resten?\r\nBitte vegetarisch.',
    });
    expect(getData().savedPrompts).toEqual([
      expect.objectContaining({ id, title: 'Resteessen', authorId: ENRICO }),
    ]);
    await fx.settle();
    expect(fx.server.rows(H, 'saved_prompts')).toEqual([
      expect.objectContaining({
        id,
        title: 'Resteessen',
        prompt: 'Was koche ich aus den Resten?\nBitte vegetarisch.',
        author_id: ENRICO,
      }),
    ]);
    const nadja = await fx.startNadja();
    await fx.settle(nadja);
    expect(fx.nadjaData(nadja).savedPrompts).toEqual([
      expect.objectContaining({ id, title: 'Resteessen', authorId: ENRICO }),
    ]);
  });

  it('AC-015: the prompt reaches the server with its line breaks at the start and end', async () => {
    await fx.startEnrico();
    createSavedPrompt({ title: 'Anschauen', prompt: '\nschau dir das an:\n\n' });
    await fx.settle();
    expect(fx.server.rows(H, 'saved_prompts')).toEqual([
      expect.objectContaining({ title: 'Anschauen', prompt: '\nschau dir das an:\n\n' }),
    ]);
  });

  it('AC-006: an empty title says "Bitte einen Titel eintragen" and sends nothing', async () => {
    await fx.startEnrico();
    fx.clearCalls();
    expect(() => createSavedPrompt({ title: ' ', prompt: 'Text' })).toThrow(
      'Bitte einen Titel eintragen',
    );
    expect(() => createSavedPrompt({ title: 'Resteessen', prompt: 'x'.repeat(8001) })).toThrow(
      'Höchstens 8000 Zeichen',
    );
    await fx.settle();
    expect(fx.calls).toEqual([]);
    expect(getData().savedPrompts).toEqual([]);
  });

  it("AC-007: Enrico edits Nadja's prompt, she stays its author; then he deletes it", async () => {
    nadjasPrompt();
    await fx.startEnrico();
    const nadja = await fx.startNadja();
    updateSavedPrompt(NADJAS, { title: 'Einkauf nach Laden', prompt: 'Sortiere nach Bereichen.' });
    await fx.settle(nadja);
    expect(fx.server.row(H, 'saved_prompts', NADJAS)).toMatchObject({
      title: 'Einkauf nach Laden',
      prompt: 'Sortiere nach Bereichen.',
      author_id: NADJA,
    });
    expect(fx.calls.find((call) => call.fn === 'applyChanges')?.args[1]).toEqual([
      {
        kind: 'patch',
        table: 'saved_prompts',
        id: NADJAS,
        changes: { title: 'Einkauf nach Laden', prompt: 'Sortiere nach Bereichen.' },
      },
    ]);

    deleteSavedPrompt(NADJAS);
    expect(getData().savedPrompts).toEqual([]);
    await fx.settle(nadja);
    expect(fx.server.rows(H, 'saved_prompts')).toEqual([]);
    expect(fx.nadjaData(nadja).savedPrompts).toEqual([]);
  });

  it('AC-007: a prompt deleted meanwhile cannot be changed', async () => {
    await fx.startEnrico();
    expect(() => updateSavedPrompt(NADJAS, { title: 'Neu', prompt: 'Text' })).toThrow(
      'Den Prompt gibt es nicht mehr.',
    );
    expect(() => deleteSavedPrompt(NADJAS)).toThrow('Den Prompt gibt es nicht mehr.');
  });

  it('AC-008: another household and a forged author are refused by the server', async () => {
    await fx.startEnrico();
    const row = { id: crypto.randomUUID(), title: 'Fremd', prompt: 'Text', author_id: NADJA };
    await expect(
      fx.server
        .transport(ENRICO)
        .applyChanges(crypto.randomUUID(), [{ kind: 'insert', table: 'saved_prompts', row }]),
    ).rejects.toMatchObject({ kind: 'permanent', code: 'not_member' });
    await fx.server
      .transport(ENRICO)
      .applyChanges(H, [{ kind: 'insert', table: 'saved_prompts', row }]);
    expect(fx.server.row(H, 'saved_prompts', row.id)).toMatchObject({ author_id: ENRICO });
    await expect(
      fx.server.transport(ENRICO).applyChanges(H, [
        {
          kind: 'patch',
          table: 'saved_prompts',
          id: row.id,
          changes: { author_id: NADJA },
        },
      ]),
    ).rejects.toMatchObject({ code: 'invalid_change' });
    await expect(
      fx.server.transport(ENRICO).applyChanges(H, [
        {
          kind: 'patch',
          table: 'saved_prompts',
          id: row.id,
          changes: { title: 'Zwei\nZeilen' },
        },
      ]),
    ).rejects.toMatchObject({ code: '23514' });
  });

  it('REQ-003: offline nothing is created, changed or deleted', async () => {
    nadjasPrompt();
    await fx.startEnrico();
    fx.environment.setOnline(false);
    expect(() => createSavedPrompt({ title: 'Resteessen', prompt: 'Text' })).toThrow(OfflineError);
    expect(() => updateSavedPrompt(NADJAS, { title: 'Neu', prompt: 'Text' })).toThrow(OfflineError);
    expect(() => deleteSavedPrompt(NADJAS)).toThrow(OfflineError);
    expect(getData().savedPrompts).toEqual([
      expect.objectContaining({ id: NADJAS, title: 'Einkauf sortieren' }),
    ]);
  });

  it('a removed author (null) reads as an empty id and goes back as null', async () => {
    nadjasPrompt();
    await fx.startEnrico();
    const data = getData();
    const rows = householdToRows({
      ...data,
      savedPrompts: data.savedPrompts.map((prompt) => ({ ...prompt, authorId: '' })),
    });
    expect(rows.saved_prompts).toEqual([expect.objectContaining({ id: NADJAS, author_id: null })]);
    const tables = { saved_prompts: { [NADJAS]: { ...rows.saved_prompts![0]!, id: NADJAS } } };
    const small = {
      households: rows.households ?? [],
      household_members: rows.household_members ?? [],
    };
    expect(rowsToHousehold(tables, small, H).savedPrompts).toEqual([
      expect.objectContaining({ id: NADJAS, authorId: '' }),
    ]);
  });
});
