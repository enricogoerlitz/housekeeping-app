// Spec 0222 "Konto löschen", against the in-memory server: the own chats, the households only this
// person is in, then the account; a failure on the way leaves an account that can try again.
import { beforeEach, describe, expect, it } from 'vitest';

import { currentAccountDeletionPlan, deleteAccountOnServer } from './account-deletion';
import { H, withBackend } from './backend-test-helpers';
import { createHousehold } from './commands-household';
import { ENRICO, NADJA } from './seed/demo';
import { getState, OfflineError } from './store';
import { TransportError } from './transport';

const fx = withBackend();

const jpeg = () => new Blob([new Uint8Array([0xff, 0xd8, 0xff])], { type: 'image/jpeg' });
const chat = (id: string, createdBy: string) => ({
  id,
  household_id: H,
  conversation_id: `conv_${id}`,
  response_ids: [],
  title: id,
  place_label: null,
  created_by: createdBy,
});
const MINE = ['0f222000-0000-4000-8000-000000000001', '0f222000-0000-4000-8000-000000000002'];
const HERS = '0f222000-0000-4000-8000-000000000003';

const plan = () => currentAccountDeletionPlan(ENRICO);
const same = () => Promise.resolve(true);
const deleteNow = () => deleteAccountOnServer(ENRICO, plan(), same);
const sent = () => fx.calls.map((call) => call.fn);

type Hook = () => unknown;
const hooks = new Map<string, Hook>();
const HOOKED = new Set(['agentDelete', 'syncPull']);
beforeEach(() => {
  hooks.clear();
  const { server } = fx;
  const transport = server.transport.bind(server);
  server.transport = (userId) =>
    new Proxy(transport(userId), {
      get(target, property, receiver) {
        const value: unknown = Reflect.get(target, property, receiver);
        if (typeof value !== 'function' || !HOOKED.has(String(property))) return value;
        return async (...args: unknown[]) => {
          await hooks.get(String(property))?.();
          return (value as (...values: unknown[]) => unknown).apply(target, args);
        };
      },
    });
});

/** Enrico with two chats beside Nadja's, and "WG Köln" with a photo, only his. */
async function start() {
  fx.server.insertRows(H, { ai_chats: [...MINE.map((id) => chat(id, ENRICO)), chat(HERS, NADJA)] });
  const engine = await fx.startEnrico();
  const wg = await createHousehold('WG Köln');
  const photo = `${wg}/activities/${crypto.randomUUID()}/${crypto.randomUUID()}.jpg`;
  await fx.server.transport(ENRICO).uploadMedia(photo, jpeg());
  fx.clearCalls();
  return { engine, wg, photo };
}

describe('Konto löschen (spec 0222)', () => {
  it('AC-003: the plan leaves the shared household and deletes the own one', async () => {
    const { wg } = await start();
    expect(plan().leave.map((household) => household.id)).toEqual([H]);
    expect(plan().remove).toEqual([{ id: wg, name: 'WG Köln' }]);
  });

  it('AC-009, AC-012: own chats, then own households with their photos, the account last', async () => {
    const { wg, photo } = await start();
    const nadja = await fx.startNadja();
    await deleteNow();
    expect(sent()).toEqual([
      'agentDelete',
      'agentDelete',
      'beginHouseholdDeletion',
      'removeMedia',
      'agentDelete',
      'deleteHousehold',
      'deleteAccount',
    ]);
    expect(fx.calls.slice(0, 2).map((call) => call.args)).toEqual(MINE.map((id) => [H, id]));
    expect(fx.calls[4]?.args[0]).toBe(wg);
    expect(fx.calls.at(-1)?.args).toEqual([ENRICO]);
    expect(fx.server.media(photo)).toBeUndefined();
    await nadja.pull();
    const data = fx.nadjaData(nadja);
    expect(data.aiChats.map((entry) => entry.id)).toEqual([HERS]);
    expect(nadja.getState()?.members.map((member) => member.id)).toEqual([NADJA]);
    expect(data.recipes.length).toBeGreaterThan(0);
  });

  it('AC-006: another member left meanwhile: nothing is deleted, the plan is new', async () => {
    const { wg } = await start();
    const confirmed = plan();
    await fx.server.transport(NADJA).removeMember(H, NADJA);
    await expect(deleteAccountOnServer(ENRICO, confirmed, same)).rejects.toThrow(
      'Inzwischen hat sich etwas geändert.',
    );
    expect(sent()).toEqual([]);
    expect(
      plan()
        .remove.map((household) => household.id)
        .sort(),
    ).toEqual([H, wg].sort());
  });

  it.each([
    ['ai-agent', 'KI-Agent gerade nicht erreichbar – später noch einmal löschen.'],
    ['storage_remove', 'Bitte mit Netz noch einmal löschen.'],
    ['delete_household', 'Bitte mit Netz noch einmal löschen.'],
    ['delete_account', 'Bitte mit Netz noch einmal löschen.'],
  ] as const)(
    'AC-014: %s fails: the account is still there, the next try finishes',
    async (fn, hint) => {
      await start();
      fx.server.failNext(fn, new TransportError('transient', 'server', 503));
      await expect(deleteNow()).rejects.toThrow(`Dein Konto ist noch da. ${hint}`);
      expect(plan().leave).toHaveLength(1);
      await deleteNow();
      expect(sent().at(-1)).toBe('deleteAccount');
      expect(sent().filter((call) => call === 'deleteHousehold').length).toBeLessThanOrEqual(2);
    },
  );

  it('AC-014: an agent that is answering right now is named', async () => {
    await start();
    fx.server.failNext('ai-agent', new TransportError('permanent', 'chat_busy', 409));
    await expect(deleteNow()).rejects.toThrow(
      'Dein Konto ist noch da. Der Agent antwortet gerade in einem Chat: bitte löschen, wenn er fertig ist.',
    );
  });

  it('AC-010: the server refuses while a household has only this person', async () => {
    await start();
    await expect(fx.server.transport(ENRICO).deleteAccount(ENRICO)).rejects.toMatchObject({
      code: 'household_remaining',
    });
  });

  it('AC-016: a second call of the server is no error', async () => {
    await start();
    await deleteNow();
    await expect(fx.server.transport(ENRICO).deleteAccount(ENRICO)).resolves.toBeUndefined();
  });

  it('AC-002: offline nothing is sent', async () => {
    const { engine } = await start();
    const confirmed = plan();
    engine.setSimulatedOffline(true);
    await expect(deleteAccountOnServer(ENRICO, confirmed, same)).rejects.toBeInstanceOf(
      OfflineError,
    );
    expect(sent()).toEqual([]);
  });

  it('AC-014: without the newest state nothing is deleted', async () => {
    await start();
    const confirmed = plan();
    fx.server.failNext('sync_pull', new TransportError('transient', 'server', 503));
    await expect(deleteAccountOnServer(ENRICO, confirmed, same)).rejects.toThrow(
      'Dein Konto ist noch da. Bitte mit Netz noch einmal löschen.',
    );
    expect(sent()).toEqual([]);
  });

  it('AC-017: the server refuses when the token is not the person the app deletes', async () => {
    await start();
    await expect(fx.server.transport(ENRICO).deleteAccount(NADJA)).rejects.toMatchObject({
      code: 'wrong_person',
    });
  });

  it('AC-022: nobody knows whether the last step arrived: the error says so, also the next one', async () => {
    await start();
    const confirmed = plan();
    fx.server.failNext('delete_account', new TransportError('transient', 'network'), {
      afterApply: true,
    });
    const offline = new TransportError('transient', 'network');
    // The pull before it works, the one after it does not.
    let pulls = 0;
    beforeCall('syncPull', () => {
      pulls += 1;
      if (sent().includes('deleteAccount')) throw offline;
    });
    const unknown = 'Ob dein Konto gelöscht ist, zeigt sich, sobald wieder eine Verbindung da ist.';
    await expect(deleteAccountOnServer(ENRICO, confirmed, same)).rejects.toThrow(unknown);
    await expect(deleteAccountOnServer(ENRICO, plan(), same)).rejects.toThrow(unknown);
    expect(pulls).toBeGreaterThan(1);
  });
});

/** Runs `hook` before each call of `fn` that the running device makes, also of the next one. */
function beforeCall(fn: 'agentDelete' | 'syncPull', hook: () => unknown) {
  hooks.set(fn, hook);
}

// Tab B signs out and another person signs in while tab A still deletes: both share one session.
describe('Konto löschen: the person changes meanwhile (spec 0222, AC-023)', () => {
  /** Nadja signs in on this device during the n-th agentDelete. */
  function nadjaSignsInDuring(call: number) {
    let count = 0;
    beforeCall('agentDelete', async () => {
      count += 1;
      if (count === call) await fx.startAs(NADJA);
    });
  }
  const untouched = async () => {
    // fx.calls starts anew with Nadja: nothing ran in her session.
    expect(sent()).toEqual([]);
    expect(getState().currentMemberId).toBe(NADJA);
    const engine = await fx.startNadja();
    expect(engine.getState()?.members.map((member) => member.id)).toContain(NADJA);
    expect(fx.nadjaData(engine).aiChats.map((entry) => entry.id)).toContain(HERS);
  };
  const changed = 'Inzwischen hat sich die Anmeldung geändert. Es wurde nicht weiter gelöscht.';

  it('during the first chat: the second chat is not deleted', async () => {
    await start();
    nadjaSignsInDuring(1);
    await expect(deleteNow()).rejects.toThrow(changed);
    await untouched();
    const engine = await fx.startNadja();
    expect(fx.nadjaData(engine).aiChats.map((entry) => entry.id)).toContain(MINE[1]);
  });

  it('during the last chat: no household is deleted', async () => {
    const { wg, photo } = await start();
    nadjaSignsInDuring(2);
    await expect(deleteNow()).rejects.toThrow(changed);
    await untouched();
    expect(fx.server.media(photo)).toBeDefined();
    await fx.startEnrico();
    expect(plan().remove.map((household) => household.id)).toEqual([wg]);
  });

  it('in the middle of a household: the household itself stays', async () => {
    const { wg } = await start();
    nadjaSignsInDuring(3);
    await expect(deleteNow()).rejects.toThrow(changed);
    await untouched();
    await fx.startEnrico();
    expect(plan().remove.map((household) => household.id)).toEqual([wg]);
  });

  it('before the last step: no account is deleted', async () => {
    fx.server.insertRows(H, { ai_chats: [chat(MINE[0] ?? '', ENRICO), chat(HERS, NADJA)] });
    await fx.startEnrico();
    nadjaSignsInDuring(1);
    await expect(deleteNow()).rejects.toThrow(changed);
    await untouched();
    await fx.startEnrico();
    expect(getState().currentMemberId).toBe(ENRICO);
  });

  it('the same person signed out and in again: it stops too', async () => {
    await start();
    beforeCall('agentDelete', () => fx.startEnrico());
    await expect(deleteNow()).rejects.toThrow(changed);
    expect(sent()).toEqual([]);
  });

  it('the stored session is already someone else, this tab has not heard of it: nothing is sent', async () => {
    await start();
    let checks = 0;
    const until = (step: number) => () => Promise.resolve((checks += 1) <= step);
    await expect(deleteAccountOnServer(ENRICO, plan(), until(0))).rejects.toThrow(changed);
    expect(sent()).toEqual([]);
    // Before and after the pull, before the first chat; then not any more.
    checks = 0;
    await expect(deleteAccountOnServer(ENRICO, plan(), until(3))).rejects.toThrow(changed);
    expect(sent()).toEqual(['agentDelete']);
  });
});
