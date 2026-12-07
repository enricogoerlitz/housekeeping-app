import {
  agentProposalData,
  runAgentCommand,
  snapshot,
  syncNow,
  useAgentProposalData,
} from '@housekeeping/api';
import {
  applyLabel,
  DESTRUCTIVE_HINT,
  editableChange,
  editChangeAction,
  editPlanAction,
  isDeleteKind,
  namedEntity,
  preselected,
  recheckAction,
  resolveAction,
  restOfChange,
  STALE_HINT,
  type AgentAction,
  type AgentCommand,
  type AgentEntityRef,
  type AgentProposal,
  type ResolvedEntry,
} from '@housekeeping/core';
import { Button, Icon, SelectRow, Surface, Text, toast, useTheme } from '@housekeeping/ui';
import { useState } from 'react';
import { View } from 'react-native';

import { useWorkOut } from '@/features/recipes/work-out';
import { confirmFirst } from '@/features/shell/confirm-dialog';
import { errorMessage } from '@/features/shell/error-message';
import { createUnlessKnown } from '@/features/shell/known-entries';
import { useOnlineOnly } from '@/features/shell/offline';

import { useDecline } from './agent-decline';
import { AgentEntities } from './agent-entities';
import { useAgentOpen } from './agent-open';
import { AgentChangeEditSheet, type ChangeEditValue } from './agent-change-edit-sheet';
import { AgentPlanEditSheet, type PlanEdit } from './agent-plan-edit-sheet';

// Spec 0067, REQ-009: the collect card of a proposal. Every entry is a row with its line from the
// household's data and a check mark; "n übernehmen" runs the ticked ones one by one through the
// app's own commands, each with its own result (AC-018, AC-019); before that the data is read
// again and an entry changed meanwhile is unticked with a hint. "Rückgängig" takes back what was
// applied. A delete is never ticked with the others: it has its own button and asks first. A card
// of a chat from "Verlauf" only shows what was proposed. Security check G3: only rows on screen
// start ticked, so "n übernehmen" never counts a row nobody saw; "Alle zeigen" ticks the rows it
// brings in. A change that empties a field or points a link elsewhere is never ticked at first.
// Spec 0069, AC-088: a plan line has "Ändern" (day and Tageszeit); the edited line is the agent's
// action with the new values and runs through the same resolve and recheck as any other.
// Spec 0103: a change line with values that do not fit, one that failed when applied and the rest
// of a change applied in part have "Ändern" too ("Angaben korrigieren").

type EntryState =
  | { phase: 'open'; selected: boolean; note?: string }
  | { phase: 'running' }
  /** Spec 0103, REQ-002: `rest` – the fields of a change still to fix after its valid part ran. */
  | { phase: 'done'; rest?: AgentAction; detail?: string }
  | { phase: 'failed'; reason: string }
  | { phase: 'undone' }
  /** "Rückgängig" never deletes a new place or article (packages/api changes.ts). */
  | { phase: 'kept' }
  /** REQ-013: handed to "Mit KI ausarbeiten" (spec 0061). */
  | { phase: 'opened' };

const RESULT: Record<'done' | 'undone' | 'kept' | 'running' | 'opened', string> = {
  done: 'Übernommen',
  undone: 'Zurückgenommen',
  kept: 'Bleibt angelegt – löschen geht beim Eintrag selbst',
  running: 'Wird übernommen …',
  opened: 'Zum Ausarbeiten geöffnet',
};

/** Spec 0069, AC-028: a long card shows these first; the rest counts and applies all the same. */
const FIRST_ROWS = 12;

const staysAfterUndo = (action: AgentAction) =>
  action.kind === 'create_restaurant' ||
  action.kind === 'create_activity' ||
  (action.kind === 'create_entry' &&
    (action.entity === 'restaurant' ||
      action.entity === 'activity' ||
      action.entity === 'article'));

const isChange = (action: AgentAction | undefined) =>
  action?.kind === 'change_entry' || action?.kind === 'create_entry';

/** "1 Angabe passt nicht: …", "2 Angaben passen nicht". */
function fixHint(entry: ResolvedEntry): string | undefined {
  const problems = entry.fieldProblems ?? [];
  if (problems.length === 0) return undefined;
  return problems.length === 1
    ? `1 Angabe passt nicht: ${problems[0]!.problem}`
    : `${problems.length} Angaben passen nicht`;
}

/** "3 ausarbeiten". */
const workOutLabel = (count: number) => `${count} ausarbeiten`;

/** What a command creates: a restaurant or an activity, also one that is planned at once. */
function newPlaceOf(
  command: AgentCommand | undefined,
): { kind: 'restaurant' | 'activity'; name: string } | undefined {
  if (command?.type === 'createRestaurant') return { kind: 'restaurant', name: command.name };
  if (command?.type === 'createActivity') return { kind: 'activity', name: command.name };
  if (command?.type === 'change')
    return (command.entity === 'restaurant' || command.entity === 'activity') && !command.id
      ? { kind: command.entity, name: command.patch.name ?? '' }
      : undefined;
  if (command?.type !== 'plan') return undefined;
  const { target } = command;
  if (target.kind === 'newRestaurant') return { kind: 'restaurant', name: target.name };
  return target.kind === 'newActivity' ? { kind: 'activity', name: target.name } : undefined;
}

export function AgentProposalCard(props: {
  proposal: AgentProposal;
  /** From "Verlauf": shown, not applied (it may have been applied then). */
  loaded: boolean;
  /** REQ-013, AC-023: "Weitere prüfen" asks the agent for the next pass. */
  onMore?: () => void;
  testID: string;
}) {
  const { proposal, testID } = props;
  const workOut = useWorkOut();
  const openEntry = useAgentOpen();
  const theme = useTheme();
  const online = useOnlineOnly();
  const data = useAgentProposalData();
  // What the rows were when the card came: a later change is "stale" (REQ-009).
  const [seen, setSeen] = useState<string[]>(() => {
    const now = data;
    return proposal.actions.map((action) => (now ? resolveAction(action, now).seen : ''));
  });
  const [all, setAll] = useState(proposal.actions.length <= FIRST_ROWS + 2);
  const [states, setStates] = useState<EntryState[]>(() =>
    proposal.actions.map((action, index) => ({
      phase: 'open',
      selected:
        !!data && preselected(action, resolveAction(action, data), all || index < FIRST_ROWS),
    })),
  );
  const [restore, setRestore] = useState<(() => void) | undefined>();
  // Preview 28.11.: what applying made or changed shows as its card under the proposal.
  const [made, setMade] = useState<AgentEntityRef[]>([]);
  const [busy, setBusy] = useState(false);
  const [edits, setEdits] = useState<Record<number, PlanEdit>>({});
  const [changeEdits, setChangeEdits] = useState<Record<number, AgentAction>>({});
  const [editing, setEditing] = useState<number | undefined>();

  /** The agent's action, or the person's edit of it. */
  const actionAt = (index: number): AgentAction => {
    const action = proposal.actions[index]!;
    const changed = changeEdits[index];
    if (changed) return changed;
    const edit = edits[index];
    return edit ? editPlanAction(action, edit) : action;
  };
  const entries: ResolvedEntry[] = proposal.actions.map((action, index) =>
    data
      ? resolveAction(actionAt(index), data)
      : { title: action.name, detail: '', destructive: false, seen: '' },
  );
  const setState = (index: number, next: EntryState) =>
    setStates((current) => current.map((state, at) => (at === index ? next : state)));

  const showAll = () => {
    setAll(true);
    setStates((current) =>
      current.map((state, index) =>
        index >= FIRST_ROWS && state.phase === 'open' && !state.note
          ? { ...state, selected: preselected(actionAt(index), entries[index]!, true) }
          : state,
      ),
    );
  };

  const ticked = states.flatMap((state, index) =>
    state.phase === 'open' && state.selected && !entries[index]?.problem ? [index] : [],
  );
  // REQ-013: working a recipe out is no command but the flow of spec 0061, with its own button.
  const isWork = (index: number) => proposal.actions[index]?.kind === 'work_out';
  const chosen = ticked.filter((index) => !isWork(index));
  const chosenWork = ticked.filter(isWork);

  const startWorkOut = () => {
    const ids = chosenWork.flatMap((index) => {
      const command = entries[index]?.command;
      return command?.type === 'workOut' ? [command.recipeId] : [];
    });
    const first = ids[0];
    if (!first || online.disabled) return;
    setStates((current) =>
      current.map((state, index) => (chosenWork.includes(index) ? { phase: 'opened' } : state)),
    );
    // "Weiter zum nächsten" follows the chosen ones in this order, then stops (decision 36).
    workOut(first, { chosen: ids });
  };

  /** Runs the given entries one by one; returns how many went through. */
  const run = async (indexes: readonly number[]): Promise<number> => {
    let applied = 0;
    for (const index of indexes) {
      const entry = resolveAction(actionAt(index), agentProposalData());
      if (!entry.command) {
        setState(index, { phase: 'failed', reason: entry.problem ?? 'Geht nicht mehr' });
        continue;
      }
      setState(index, { phase: 'running' });
      try {
        const touched = await runAgentCommand(entry.command);
        if (touched)
          setMade((current) =>
            current.some((ref) => ref.id === touched.id) ? current : [...current, touched],
          );
        const rest = restOfChange(actionAt(index), entry);
        // The line of what ran: read again afterwards, a change has nothing left to change.
        setState(index, { phase: 'done', detail: entry.detail, ...(rest ? { rest } : {}) });
        applied += 1;
      } catch (error) {
        setState(index, { phase: 'failed', reason: errorMessage(error) });
      }
    }
    return applied;
  };

  const wanted = (place: { kind: 'restaurant' | 'activity'; name: string }) =>
    new Promise<boolean>((answer) =>
      createUnlessKnown({
        ...place,
        onCreate: () => answer(true),
        onCancel: () => answer(false),
        onOpen: (id) => {
          answer(false);
          openEntry({ kind: place.kind, id });
        },
      }),
    );

  const apply = async () => {
    if (busy || chosen.length === 0 || online.disabled) return;
    setBusy(true);
    // Read again before applying: another device may have changed something (REQ-009).
    await syncNow().catch(() => undefined);
    const now = agentProposalData();
    const ready: number[] = [];
    const nextSeen = [...seen];
    for (const index of chosen) {
      const check = recheckAction(actionAt(index), seen[index] ?? '', now);
      nextSeen[index] = check.entry.seen;
      const place = check.result === 'ok' ? newPlaceOf(check.entry.command) : undefined;
      // Spec 0076, REQ-008: one that may exist already is only created after "Trotzdem anlegen".
      if (place && !(await wanted(place))) setState(index, { phase: 'open', selected: false });
      else if (check.result === 'failed')
        setState(index, { phase: 'failed', reason: check.entry.problem ?? 'Geht nicht mehr' });
      else if (check.result === 'stale')
        setState(index, { phase: 'open', selected: false, note: STALE_HINT });
      else ready.push(index);
    }
    // Ticking a stale entry again takes the state it shows now.
    setSeen(nextSeen);
    const undo = snapshot();
    const applied = await run(ready);
    // The first snapshot of the card undoes everything since, a later delete included (review D).
    if (applied > 0) setRestore((current) => current ?? undo);
    setBusy(false);
  };

  const finishEdit = (index: number, edit: PlanEdit) => {
    const entry = resolveAction(
      editPlanAction(proposal.actions[index]!, edit),
      agentProposalData(),
    );
    setEdits((current) => ({ ...current, [index]: edit }));
    // What the moved line meets now is what "changed meanwhile" is measured against.
    setSeen((current) => current.map((value, at) => (at === index ? entry.seen : value)));
    setState(index, { phase: 'open', selected: !entry.problem });
    setEditing(undefined);
  };
  /** Spec 0103: what "Angaben korrigieren" edits – the rest after a partial apply, else the line. */
  const changeBase = (index: number): AgentAction => {
    const state = states[index];
    return state?.phase === 'done' && state.rest ? state.rest : actionAt(index);
  };
  const finishChangeEdit = (index: number, values: ChangeEditValue[]) => {
    const now = agentProposalData();
    const action = editChangeAction(changeBase(index), values, now.today);
    const entry = resolveAction(action, now);
    setChangeEdits((current) => ({ ...current, [index]: action }));
    setSeen((current) => current.map((value, at) => (at === index ? entry.seen : value)));
    setState(index, {
      phase: 'open',
      selected: !entry.problem && preselected(action, entry, true),
    });
    setEditing(undefined);
  };
  const checkChangeEdit = (index: number, values: ChangeEditValue[]) => {
    const now = agentProposalData();
    const action = editChangeAction(changeBase(index), values, now.today);
    const entry = resolveAction(action, now);
    return values.map(
      (_, at) =>
        entry.fieldProblems?.find((problem) => problem.index === at)?.problem ??
        action.fields?.[at]?.problem,
    );
  };
  const editable = (index: number) => {
    if (props.loaded) return false;
    const state = states[index];
    if (proposal.actions[index]?.kind === 'plan') return state?.phase === 'open';
    if (!isChange(proposal.actions[index])) return false;
    const entry = entries[index];
    return (
      (state?.phase === 'open' && (!!entry?.problem || !!entry?.fieldProblems?.length)) ||
      state?.phase === 'failed' ||
      (state?.phase === 'done' && !!state.rest)
    );
  };
  const editButton = (index: number, title: string) => (
    <Button
      label="Ändern"
      variant="link"
      quiet
      size="sm"
      disabled={busy}
      accessibilityLabel={`${title} ändern`}
      onPress={() => setEditing(index)}
      testID={`${testID}-entry-${index}-edit`}
    />
  );
  const edited = editing === undefined ? undefined : actionAt(editing);
  const editingChange = editing !== undefined && isChange(proposal.actions[editing]);

  const undoAll = () => {
    if (!restore) return;
    try {
      restore();
      setStates((current) =>
        current.map((state, index) =>
          state.phase !== 'done'
            ? state
            : { phase: staysAfterUndo(proposal.actions[index]!) ? 'kept' : 'undone' },
        ),
      );
      setRestore(undefined);
      setMade([]);
    } catch (error) {
      toast.show({ message: errorMessage(error) });
    }
  };

  const removeOne = (index: number) => {
    const entry = entries[index];
    if (!entry?.command) return;
    confirmFirst({
      title: `„${entry.title}“ – ${entry.detail}?`,
      confirmLabel: 'Löschen',
      onConfirm: () => {
        const undo = snapshot();
        void run([index]).then((applied) => {
          if (applied > 0) setRestore((current) => current ?? undo);
        });
      },
      testID: `${testID}-confirm`,
    });
  };

  // A chat from "Verlauf": the entries of the proposal the household has now.
  const shown: AgentEntityRef[] = props.loaded
    ? proposal.actions.flatMap((action) => {
        if (!data || isDeleteKind(action.kind) || action.kind === 'add_to_list') return [];
        const target = namedEntity(action.name, data);
        return target ? [{ kind: target.kind, id: target.id }] : [];
      })
    : made;
  const cards = shown.filter(
    (ref, index) => shown.findIndex((other) => other.id === ref.id) === index,
  );
  const openRows = states.some((state) => state.phase === 'open');
  const decline = useDecline(proposal.title ?? 'Vorschlag', testID);
  if (decline.line) return decline.line;

  return (
    <Surface testID={testID} style={{ gap: 6 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <Icon name="sparkles" size={18} color="accent" />
        <Text variant="bodyStrong" style={{ flex: 1 }}>
          {proposal.title ?? 'Vorschlag'}
        </Text>
      </View>
      {props.loaded ? (
        <Text variant="small" color="muted" testID={`${testID}-loaded`}>
          Vorschlag aus diesem Chat – zum Übernehmen frag noch einmal.
        </Text>
      ) : null}
      <View>
        {proposal.actions.slice(0, all ? undefined : FIRST_ROWS).map((action, index) => {
          const entry = entries[index]!;
          const state = states[index]!;
          const rowId = `${testID}-entry-${index}`;
          const status =
            state.phase === 'failed'
              ? state.reason
              : state.phase === 'open'
                ? (state.note ?? entry.problem)
                : state.phase === 'done' && state.rest
                  ? `${RESULT.done} · ${state.rest.fields?.length ?? 0} offen`
                  : RESULT[state.phase];
          const warned = state.phase === 'failed' || (state.phase === 'open' && !!entry.problem);
          if (props.loaded || state.phase !== 'open' || entry.problem) {
            return (
              <View
                key={index}
                testID={rowId}
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 12,
                  minHeight: 48,
                  paddingVertical: 6,
                  paddingHorizontal: 4,
                }}
              >
                <Icon
                  name={
                    state.phase === 'done'
                      ? 'check'
                      : state.phase === 'failed' || entry.problem
                        ? 'circle-alert'
                        : state.phase === 'undone'
                          ? 'undo'
                          : state.phase === 'running'
                            ? 'clock'
                            : 'list-checks'
                  }
                  size={18}
                  color={state.phase === 'done' ? 'accent' : 'muted'}
                />
                <View style={{ flex: 1 }}>
                  <Text variant="rowTitle">{entry.title}</Text>
                  {/* A result reads in the line of what happened: "Auf die Liste · Übernommen". */}
                  <Text variant="small" color="muted" testID={`${rowId}-status`}>
                    {warned || !status || props.loaded
                      ? entry.detail
                      : `${state.phase === 'done' ? (state.detail ?? entry.detail) : entry.detail} · ${status}`}
                  </Text>
                  {warned && status && !props.loaded ? (
                    <Text variant="small" color="warn" testID={`${rowId}-reason`}>
                      {status}
                    </Text>
                  ) : null}
                </View>
                {editable(index) ? editButton(index, entry.title) : null}
              </View>
            );
          }
          if (isDeleteKind(action.kind)) {
            return (
              <View
                key={index}
                testID={rowId}
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 12,
                  minHeight: 48,
                  paddingVertical: 6,
                  paddingHorizontal: 4,
                  borderTopWidth: index === 0 ? 0 : 1,
                  borderTopColor: theme.colors.border,
                }}
              >
                <Icon name="trash" size={18} color="muted" />
                <View style={{ flex: 1 }}>
                  <Text variant="rowTitle">{entry.title}</Text>
                  <Text variant="small" color="muted">
                    {entry.detail}
                  </Text>
                </View>
                <Button
                  label="Löschen …"
                  variant="link"
                  quiet
                  size="sm"
                  disabled={online.disabled || busy}
                  hint={online.hint}
                  onPress={() => removeOne(index)}
                  testID={`${rowId}-delete`}
                />
              </View>
            );
          }
          const row = (
            <SelectRow
              key={index}
              title={entry.title}
              subtitle={entry.detail}
              hint={
                state.note ?? fixHint(entry) ?? (entry.destructive ? DESTRUCTIVE_HINT : undefined)
              }
              selected={state.selected}
              disabled={busy}
              onToggle={() => setState(index, { phase: 'open', selected: !state.selected })}
              testID={rowId}
            />
          );
          if (!editable(index)) return row;
          return (
            <View key={index} style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
              <View style={{ flex: 1, minWidth: 0 }}>{row}</View>
              {editButton(index, entry.title)}
            </View>
          );
        })}
      </View>
      {all ? null : (
        <View style={{ flexDirection: 'row' }}>
          <Button
            label={`Alle ${proposal.actions.length} zeigen`}
            variant="link"
            size="sm"
            onPress={showAll}
            testID={`${testID}-all`}
          />
        </View>
      )}
      {!props.loaded && (openRows || restore) ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 10 }}>
          {openRows && chosen.length > 0 ? (
            <Button
              label={applyLabel(chosen.length)}
              icon="check"
              size="sm"
              disabled={busy || online.disabled}
              hint={online.hint}
              onPress={() => void apply()}
              testID={`${testID}-apply`}
            />
          ) : null}
          {openRows && chosenWork.length > 0 ? (
            <Button
              label={workOutLabel(chosenWork.length)}
              icon="sparkles"
              size="sm"
              variant={chosen.length > 0 ? 'secondary' : 'primary'}
              disabled={busy || online.disabled}
              hint={online.hint}
              onPress={startWorkOut}
              testID={`${testID}-work-out`}
            />
          ) : null}
          {restore ? (
            <Button
              label="Rückgängig"
              icon="undo"
              variant="secondary"
              size="sm"
              disabled={busy || online.disabled}
              hint={online.hint}
              onPress={undoAll}
              testID={`${testID}-undo`}
            />
          ) : busy ? null : (
            decline.button
          )}
        </View>
      ) : null}
      {proposal.more && !props.loaded && props.onMore ? (
        <View style={{ flexDirection: 'row' }}>
          <Button
            label="Weitere prüfen"
            icon="arrow-right"
            variant="link"
            size="sm"
            disabled={busy || online.disabled}
            hint={online.hint}
            onPress={props.onMore}
            testID={`${testID}-more`}
          />
        </View>
      ) : null}
      {editingChange && editing !== undefined && data ? (
        <AgentChangeEditSheet
          title={entries[editing]?.title ?? changeBase(editing).name}
          entity={changeBase(editing).entity!}
          fields={editableChange(
            changeBase(editing),
            resolveAction(changeBase(editing), data),
            data,
          )}
          today={data.today}
          check={(values) => checkChangeEdit(editing, values)}
          onDone={(values) => finishChangeEdit(editing, values)}
          onClose={() => setEditing(undefined)}
        />
      ) : null}
      {edited && editing !== undefined && data && !editingChange ? (
        <AgentPlanEditSheet
          title={entries[editing]?.title ?? edited.name}
          date={edited.date ?? null}
          slot={edited.slot}
          slots={data.mealSlots}
          today={data.today}
          onDone={(edit) => finishEdit(editing, edit)}
          onClose={() => setEditing(undefined)}
        />
      ) : null}
      {cards.length > 0 ? (
        <AgentEntities
          extra={{ kind: 'entities', id: `${proposal.id}-made`, items: cards }}
          testID={`${testID}-made`}
        />
      ) : null}
    </Surface>
  );
}
