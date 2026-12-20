// Spec 0165: the agent's collection lines applied through the collection page's commands – each
// line one apply_changes against the fake server, "Rückgängig" with the usual snapshot; deleting a
// collection is the recipe page's delete_recipe, its recipes stay.
import { resolveAction, type AgentAction } from '@housekeeping/core';
import { describe, expect, it } from 'vitest';

import { agentProposalData, runAgentCommand } from './agent-actions';
import { H, withBackend } from './backend-test-helpers';
import { getData, snapshot } from './store';

const fx = withBackend();

const GRILLABEND = 'rec-grillabend';
const NUDELSALAT = 'rec-nudelsalat';
const SALAT = 'rec-gemischter-salat';
const DAL = 'rec-linsen-dal';

const titleOf = (id: string) => getData().recipes.find((recipe) => recipe.id === id)?.title ?? id;
const contentsOf = (collectionId: string) =>
  getData()
    .collectionRecipes.filter((row) => row.collectionId === collectionId)
    .sort((a, b) => a.sort - b.sort)
    .map((row) => row.recipeId);

const change = (fields: [string, string][], extra: Partial<AgentAction> = {}): AgentAction => ({
  kind: 'change_entry',
  entity: 'collection',
  id: GRILLABEND,
  name: 'Grillabend',
  fields: fields.map(([field, value]) => ({ field, value })),
  ...extra,
});

function command(action: AgentAction) {
  const entry = resolveAction(action, agentProposalData());
  if (!entry.command) throw new Error(entry.problem);
  return entry.command;
}

describe('spec 0165: applying a collection line', () => {
  it('AC-018, AC-019: add, remove and move are one applyChanges; "Rückgängig" takes it back', async () => {
    await fx.startEnrico();
    const before = contentsOf(GRILLABEND);
    expect(before).toEqual([NUDELSALAT, SALAT]);
    const restore = snapshot();
    fx.clearCalls();
    const touched = await runAgentCommand(
      command(
        change([
          ['add_recipe', titleOf(DAL)],
          ['remove_recipe', titleOf(NUDELSALAT)],
          ['move_recipe', `${titleOf(DAL)} = 1`],
        ]),
      ),
    );
    await fx.settle();
    expect(touched).toEqual({ kind: 'collection', id: GRILLABEND });
    expect(contentsOf(GRILLABEND)).toEqual([DAL, SALAT]);
    expect(fx.calls.map((call) => call.fn)).toEqual(['applyChanges']);
    expect(fx.server.row(H, 'recipes', NUDELSALAT)).toBeDefined();

    restore();
    await fx.settle();
    expect(contentsOf(GRILLABEND)).toEqual(before);
  });

  it('AC-004, AC-009: title, portions and a contained recipe’s portions and variant in one call', async () => {
    await fx.startEnrico();
    const variant = getData().recipes.find((recipe) => recipe.id === NUDELSALAT)?.variants[1];
    if (!variant) throw new Error('fixture: Nudelsalat has two variants');
    fx.clearCalls();
    await runAgentCommand(
      command(
        change([
          ['title', 'Grillabend 2027'],
          ['servings', '10'],
          ['recipe_servings', `${titleOf(NUDELSALAT)} = 3`],
          ['recipe_variant', `${titleOf(NUDELSALAT)} = ${variant.name}`],
        ]),
      ),
    );
    await fx.settle();
    expect(fx.calls.map((call) => call.fn)).toEqual(['applyChanges']);
    expect(fx.server.row(H, 'recipes', GRILLABEND)).toMatchObject({
      title: 'Grillabend 2027',
      servings: 10,
    });
    const row = getData().collectionRecipes.find(
      (entry) => entry.collectionId === GRILLABEND && entry.recipeId === NUDELSALAT,
    );
    expect(row).toMatchObject({ servings: 3, variantId: variant.id });
  });

  it('AC-002: a new collection with its recipes in their order is one call', async () => {
    await fx.startEnrico();
    fx.clearCalls();
    const touched = await runAgentCommand(
      command(
        change(
          [
            ['servings', '6'],
            ['add_recipe', titleOf(SALAT)],
            ['add_recipe', `${titleOf(DAL)} = 1`],
          ],
          { kind: 'create_entry', id: undefined, name: 'Neujahr' },
        ),
      ),
    );
    await fx.settle();
    expect(fx.calls.map((call) => call.fn)).toEqual(['applyChanges']);
    const made = getData().recipes.find((recipe) => recipe.title === 'Neujahr');
    expect(made).toMatchObject({ kind: 'collection', servings: 6 });
    expect(touched).toEqual({ kind: 'collection', id: made?.id });
    expect(contentsOf(made!.id)).toEqual([DAL, SALAT]);
  });

  it('AC-020: deleting a collection keeps its recipes', async () => {
    await fx.startEnrico();
    fx.clearCalls();
    await runAgentCommand(
      command({ kind: 'delete_collection', id: GRILLABEND, name: 'Grillabend' }),
    );
    await fx.settle();
    expect(getData().recipes.some((recipe) => recipe.id === GRILLABEND)).toBe(false);
    expect(getData().recipes.some((recipe) => recipe.id === NUDELSALAT)).toBe(true);
    expect(fx.calls.map((call) => call.fn)).toEqual(['deleteRecipe']);
  });

  it('AC-020: deleting a collection never deletes an ordinary recipe', async () => {
    await fx.startEnrico();
    fx.clearCalls();
    await expect(
      runAgentCommand({ type: 'deleteCollection', collectionId: NUDELSALAT }),
    ).rejects.toThrow('Die Sammlung gibt es nicht mehr.');
    expect(getData().recipes.some((recipe) => recipe.id === NUDELSALAT)).toBe(true);
    expect(fx.calls).toEqual([]);
  });

  it('AC-017: a line that cannot run any more says why and sends nothing', async () => {
    await fx.startEnrico();
    const entry = resolveAction(change([['remove_recipe', 'Linsen-Dal']]), agentProposalData());
    expect(entry.problem).toBe('„Linsen-Dal“ ist nicht in der Sammlung');
    expect(entry.command).toBeUndefined();
  });
});
