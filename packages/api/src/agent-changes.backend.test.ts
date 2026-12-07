// Spec 0069, REQ-006: the agent's changes of any field run through the app's own commands; the
// database checks them as always, "Rückgängig" takes them back, offline nothing runs.
import { resolveAction, type AgentAction, type ChangeEntity, type Id } from '@housekeeping/core';
import { describe, expect, it } from 'vitest';

import { agentProposalData, runAgentCommand } from './agent-actions';
import { withBackend } from './backend-test-helpers';
import { setOffline } from './commands-household';
import { getData, getState, OfflineError, snapshot } from './store';

const fx = withBackend();

async function apply(
  entity: ChangeEntity,
  id: Id | undefined,
  fields: Record<string, string>,
  name = 'x',
) {
  const action: AgentAction = {
    kind: id ? 'change_entry' : 'create_entry',
    entity,
    ...(id ? { id } : {}),
    name,
    fields: Object.entries(fields).map(([field, value]) => ({ field, value })),
  };
  const entry = resolveAction(action, agentProposalData());
  if (!entry.command) throw new Error(entry.problem);
  const touched = await runAgentCommand(entry.command);
  await fx.settle();
  return touched;
}
const one = <T>(rows: readonly T[], match: (row: T) => boolean): T => {
  const row = rows.find(match);
  if (!row) throw new Error('missing');
  return row;
};

describe('REQ-006: changes of the agent through the app’s commands', () => {
  it('AC-010: an activity with kind, address, website, heart and stars; "Rückgängig" takes it back', async () => {
    await fx.startEnrico();
    const { activities, activityKinds } = getData();
    const before = activities[0]!;
    const kind = activityKinds.find((row) => row.id !== before.kindId)!;
    const restore = snapshot();
    const me = getState().currentMemberId;
    const touched = await apply('activity', before.id, {
      kind: kind.name,
      address: 'Museumsinsel 1, Berlin',
      website: 'https://example.com/zoo',
      favorite: before.favoriteOf.includes(me) ? 'nein' : 'ja',
      my_stars: '3.5',
    });
    expect(touched).toEqual({ kind: 'activity', id: before.id });
    const after = () => one(getData().activities, (row) => row.id === before.id);
    expect(after()).toMatchObject({
      kindId: kind.id,
      address: 'Museumsinsel 1, Berlin',
      websiteUrl: 'https://example.com/zoo',
    });
    expect(after().ratings[me]).toBe(3.5);
    expect(after().favoriteOf.includes(me)).toBe(!before.favoriteOf.includes(me));
    restore();
    await fx.settle();
    expect(after().kindId).toBe(before.kindId);
    expect(after().favoriteOf).toEqual(before.favoriteOf);
  });

  it('a recipe: head, classification, notes, link, amount and group of an ingredient', async () => {
    await fx.startEnrico();
    const recipe = one(
      getData().recipes,
      (row) => row.kind === 'recipe' && row.ingredients.length > 1,
    );
    const [first] = recipe.ingredients;
    const article = one(getData().articles, (row) => row.id === first!.articleId);
    await apply('recipe', recipe.id, {
      title: 'Neuer Titel',
      servings: '7',
      total_minutes: '55',
      cuisine: 'Thailändisch',
      tags: 'eins, zwei',
      notes: 'Notiz',
      lead_time: '8 Std. vorher: Einweichen',
      add_link: 'https://example.com/rezept',
      ingredient_amount: `${article.name} = 450 g`,
      ingredient_group: `${article.name} = Beilage/Salat`,
    });
    const after = one(getData().recipes, (row) => row.id === recipe.id);
    expect(after).toMatchObject({
      title: 'Neuer Titel',
      servings: 7,
      totalMinutes: 55,
      cuisine: 'Thailändisch',
      tags: ['eins', 'zwei'],
      notes: 'Notiz',
      leadTime: { text: 'Einweichen', hoursBefore: 8 },
    });
    expect(after.links.map((link) => link.url)).toContain('https://example.com/rezept');
    expect(after.ingredients[0]).toMatchObject({
      amount: { qty: 450, unit: 'g' },
      group: 'Beilage/Salat',
    });
    expect(after.ingredients).toHaveLength(recipe.ingredients.length);
  });

  it('spec 0103 AC-012, AC-008: amounts with a comma and a Zusatz in brackets; an unknown ingredient stays out', async () => {
    await fx.startEnrico();
    const recipe = one(
      getData().recipes,
      (row) => row.kind === 'recipe' && new Set(row.ingredients.map((i) => i.articleId)).size > 1,
    );
    const [first, second] = [...new Set(recipe.ingredients.map((row) => row.articleId))].map((id) =>
      one(getData().articles, (row) => row.id === id),
    );
    const action: AgentAction = {
      kind: 'change_entry',
      entity: 'recipe',
      id: recipe.id,
      name: recipe.title,
      fields: [
        { field: 'ingredient_amount', value: `${first!.name} (fein gehackt) = 1,5 Prise` },
        { field: 'ingredient_amount', value: `${second!.name} = 1,5` },
        { field: 'ingredient_amount', value: 'Kadayif = 30 g' },
      ],
    };
    const entry = resolveAction(action, agentProposalData());
    expect(entry.fieldProblems?.map((problem) => problem.value)).toEqual(['Kadayif = 30 g']);
    await runAgentCommand(entry.command!);
    await fx.settle();
    const after = one(getData().recipes, (row) => row.id === recipe.id);
    const amountOf = (articleId: string) =>
      after.ingredients.find((row) => row.articleId === articleId)?.amount;
    expect(amountOf(first!.id)).toMatchObject({ text: '1,5 Prise', qty: 1.5, unit: 'Prise' });
    expect(amountOf(second!.id)).toMatchObject({ text: '1,5', qty: 1.5 });
    expect(after.ingredients).toHaveLength(recipe.ingredients.length);
  });

  it('a restaurant is created with its fields and changed', async () => {
    await fx.startEnrico();
    const made = await apply(
      'restaurant',
      undefined,
      { cuisine: 'Thai', price_level: '2', website: 'https://example.com' },
      'Neues Lokal 0069',
    );
    const row = () => one(getData().restaurants, (entry) => entry.id === made?.id);
    expect(row()).toMatchObject({ name: 'Neues Lokal 0069', cuisine: 'Thai', priceLevel: 2 });
    await apply('restaurant', made!.id, { tags: 'Terrasse', notes: 'gut', price_level: '' });
    expect(row()).toMatchObject({ tags: ['Terrasse'], notes: 'gut' });
    expect(row().priceLevel).toBeUndefined();
  });

  it('a Termin moves and takes guests and Zusatz; its stars are the visit’s (0079)', async () => {
    await fx.startEnrico();
    const { today, currentMemberId } = getState();
    const entry = one(
      getData().planEntries,
      (row) => row.date !== null && row.variants.length <= 1,
    );
    await apply('calendar', entry.id, { date: '2030-01-05', guests: '3', note: 'mit Oma' });
    const row = () => one(getData().planEntries, (candidate) => candidate.id === entry.id);
    expect(row()).toMatchObject({ date: '2030-01-05', guests: 3, note: 'mit Oma' });
    const visit = getData().planEntries.find(
      (candidate) =>
        candidate.kind !== 'text' &&
        candidate.kind !== 'leftovers' &&
        candidate.date !== null &&
        candidate.date < today &&
        !candidate.notDone &&
        (candidate.eaterIds.length === 0 || candidate.eaterIds.includes(currentMemberId)),
    );
    expect(visit).toBeDefined();
    await apply('calendar', visit!.id, { my_stars: '2.5' });
    expect(
      one(getData().planEntries, (candidate) => candidate.id === visit!.id).ratings,
    ).toMatchObject({ [currentMemberId]: 2.5 });
  });

  it('article, Dauerposten, chore and trip (Urlaub, 0080): created and changed', async () => {
    await fx.startEnrico();
    await apply('article', undefined, { diet: 'vegan', synonyms: 'Pak-Choi' }, 'Pak Choi 0069');
    const article = one(getData().articles, (row) => row.name === 'Pak Choi 0069');
    await apply('article', article.id, { is_pantry: 'ja', shopping_rule: 'skip' });
    expect(one(getData().articles, (row) => row.id === article.id)).toMatchObject({
      synonyms: ['Pak-Choi'],
      isPantry: true,
      defaultShoppingRule: 'skip',
    });

    await apply('recurring', undefined, { rule: 'alle 2 Wochen Sa', amount: '2' }, 'Pak Choi 0069');
    const recurring = one(getData().recurringItems, (row) => row.articleId === article.id);
    expect(recurring).toMatchObject({ count: 2, rule: { type: 'weekly', every: 2 } });
    await apply('recurring', recurring.id, { paused: 'ja', amount: '500 g' });
    expect(one(getData().recurringItems, (row) => row.id === recurring.id)).toMatchObject({
      paused: true,
      qty: 500,
      unit: 'g',
    });

    await apply('chore', undefined, { recurrence: 'alle 10 Tage', room: 'Flur' }, 'Flur 0069');
    const chore = one(getData().chores, (row) => row.title === 'Flur 0069');
    await apply('chore', chore.id, { effort: '3', assignment: 'zusammen' });
    expect(one(getData().chores, (row) => row.id === chore.id)).toMatchObject({
      room: 'Flur',
      effort: 3,
      assignment: { type: 'together' },
      recurrence: { type: 'flexible', everyDays: 10 },
    });

    const me = one(agentProposalData().members, (row) => row.id === getState().currentMemberId);
    await apply(
      'trip',
      undefined,
      { from_on: '2030-02-01', to_on: '2030-02-03', people: me.name },
      'Harz 0069',
    );
    const trip = one(getData().trips, (row) => row.note === 'Harz 0069');
    await apply('trip', trip.id, { kind: 'Urlaub', to_on: '2030-02-05' });
    expect(one(getData().trips, (row) => row.id === trip.id)).toMatchObject({
      kind: 'holiday',
      to: '2030-02-05',
    });
  });

  it('offline nothing is written', async () => {
    await fx.startEnrico();
    const before = getData().activities[0]!;
    setOffline(true);
    await expect(apply('activity', before.id, { description: 'neu' })).rejects.toBeInstanceOf(
      OfflineError,
    );
    expect(getData().activities[0]).toEqual(before);
  });
});
