import {
  addPlanEntry,
  createActivity,
  createActivitySeries,
  createRestaurant,
  defaultEaterIds,
  snapshot,
  useActivities,
  useArticlesById,
  useHousehold,
  useMembers,
  useRecipes,
  useRestaurants,
} from '@housekeeping/api';
import {
  applyLabel,
  calendarDraftSeed,
  draftEntryWrite,
  draftPlaceChoice,
  draftProblemLine,
  draftRow,
  normalizeText,
  resolveCardDrafts,
  type AddEntryChoice,
  type AgentExtra,
  type CalendarDraftSeed,
  type DraftSeedData,
  type ResolvedDraft,
} from '@housekeeping/core';
import { Button, Chip, Icon, SelectRow, Surface, Text, toast, useTheme } from '@housekeeping/ui';
import { useState } from 'react';
import { View } from 'react-native';

import { AddEntrySheet } from '@/features/meal-plan/add-entry-sheet';
import { DEFAULT_SERVINGS } from '@/features/recipes/recipe-form';
import { errorMessage } from '@/features/shell/error-message';
import { createUnlessKnown } from '@/features/shell/known-entries';
import { useOnlineOnly } from '@/features/shell/offline';

import { useDecline } from './agent-decline';

// Spec 0123, REQ-004/REQ-005 (concept B4): the drafts card. Each calendar entry draft is a row,
// resolved against the cache with the edge function's rules. One row opens the real window
// "Hinzufügen" with the draft ("Vorschlag prüfen"); several rows: the ready ones are ticked, "n
// übernehmen" writes them exactly as "Einplanen" of that window would (agent-draft-seed.ts), a new
// place once; every row has "Ändern" into the window. Several candidates show as chips. A card
// of a chat from "Verlauf" only shows the drafts. Nothing is written without a tap.

type RowState =
  | { phase: 'open'; selected: boolean }
  | { phase: 'done' }
  | { phase: 'failed'; reason: string }
  | { phase: 'undone' };

const RESULT = { done: 'Eingeplant', undone: 'Zurückgenommen' } as const;

type DraftsExtra = Extract<AgentExtra, { kind: 'drafts' }>;

/** "Trotzdem anlegen" or the existing one instead (spec 0076, REQ-008); undefined = cancelled. */
const placeFor = (kind: 'activity' | 'restaurant', name: string) =>
  new Promise<{ create: true } | { id: string } | undefined>((answer) =>
    createUnlessKnown({
      kind,
      name,
      onCreate: () => answer({ create: true }),
      onOpen: (id) => answer({ id }),
      onCancel: () => answer(undefined),
      openLabel: 'Diese nehmen',
    }),
  );

export function AgentDraftCard(props: { extra: DraftsExtra; loaded: boolean; testID: string }) {
  const { extra, testID } = props;
  const theme = useTheme();
  const online = useOnlineOnly();
  const household = useHousehold();
  const members = useMembers();
  const articlesById = useArticlesById();
  const data: DraftSeedData = {
    recipes: useRecipes(),
    restaurants: useRestaurants(),
    activities: useActivities(),
    members,
    slots: household.mealSlots,
    context: { members, articlesById },
    atHome: defaultEaterIds(),
    servings: DEFAULT_SERVINGS,
  };
  // AC-017: the candidate tapped per draft line.
  const [picks, setPicks] = useState<Record<number, string>>({});
  const rows = resolveCardDrafts(extra.drafts, data, picks);
  const [states, setStates] = useState<RowState[]>(() =>
    rows.map((row) => ({ phase: 'open', selected: row.ready })),
  );
  const [editing, setEditing] = useState<{ index: number; seed: CalendarDraftSeed }>();
  const [restore, setRestore] = useState<(() => void) | undefined>();
  const [busy, setBusy] = useState(false);
  const decline = useDecline(extra.title ?? 'Termine', testID);

  const setState = (index: number, next: RowState) =>
    setStates((current) => current.map((state, at) => (at === index ? next : state)));
  const pick = (row: ResolvedDraft, index: number, name: string) => {
    setPicks((current) => ({ ...current, [row.line]: name }));
    setState(index, { phase: 'open', selected: true });
  };
  const edit = (index: number) => {
    const row = rows[index];
    if (!row || online.disabled) return;
    setEditing({ index, seed: calendarDraftSeed(row, data) });
  };

  const chosen = states.flatMap((state, index) =>
    state.phase === 'open' && state.selected && rows[index]?.ready ? [index] : [],
  );

  /** AC-015: the ticked rows as "Einplanen" writes them; a new place once, then "Rückgängig". */
  const apply = async () => {
    if (busy || chosen.length === 0 || online.disabled) return;
    setBusy(true);
    const undo = snapshot();
    const places = new Map<string, AddEntryChoice>();
    let applied = 0;
    for (const index of chosen) {
      const row = rows[index]!;
      let created: AddEntryChoice | undefined;
      if (row.target.status === 'new') {
        const { kind, create } = row.target;
        const key = `${kind}:${normalizeText(create.name)}`;
        created = places.get(key);
        if (!created) {
          const place = await placeFor(kind, create.name);
          if (!place) {
            setState(index, { phase: 'open', selected: false });
            continue;
          }
          try {
            const id =
              'id' in place
                ? place.id
                : kind === 'activity'
                  ? createActivity({
                      name: create.name,
                      address: create.address,
                      description: create.description,
                    })
                  : createRestaurant({
                      name: create.name,
                      address: create.address,
                      cuisine: create.cuisine,
                    });
            created = draftPlaceChoice(kind, id, create);
            places.set(key, created);
          } catch (error) {
            setState(index, { phase: 'failed', reason: errorMessage(error) });
            continue;
          }
        }
      }
      const write = draftEntryWrite(calendarDraftSeed(row, data, created), data.atHome);
      if (!write) {
        setState(index, { phase: 'failed', reason: 'Geht so nicht – öffne „Ändern“' });
        continue;
      }
      try {
        if (write.kind === 'series') createActivitySeries(write.input);
        else addPlanEntry(write.input);
        setState(index, { phase: 'done' });
        applied += 1;
      } catch (error) {
        setState(index, { phase: 'failed', reason: errorMessage(error) });
      }
    }
    if (applied > 0) setRestore((current) => current ?? undo);
    setBusy(false);
  };

  const undoAll = () => {
    if (!restore) return;
    try {
      restore();
      setStates((current) =>
        current.map((state) => (state.phase === 'done' ? { phase: 'undone' } : state)),
      );
      setRestore(undefined);
    } catch (error) {
      toast.show({ message: errorMessage(error) });
    }
  };

  if (decline.line) return decline.line;
  const single = rows.length === 1;
  const openRows = states.some((state) => state.phase === 'open');
  const first = rows[0] ? draftRow(rows[0]) : undefined;

  return (
    <Surface testID={testID} style={{ gap: 6 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <Icon name="calendar-days" size={18} color="accent" />
        <Text variant="bodyStrong" style={{ flex: 1 }}>
          {extra.title ?? (single ? 'Termin' : 'Termine')}
        </Text>
      </View>
      {props.loaded ? (
        <Text variant="small" color="muted" testID={`${testID}-loaded`}>
          Vorschlag aus diesem Chat – zum Übernehmen frag noch einmal.
        </Text>
      ) : null}
      <View>
        {rows.map((row, index) => {
          const line = draftRow(row);
          const state = states[index] ?? { phase: 'open', selected: false };
          const rowId = `${testID}-row-${index}`;
          const problems = row.problems.map(draftProblemLine);
          const status =
            state.phase === 'open'
              ? line.status
              : state.phase === 'failed'
                ? state.reason
                : RESULT[state.phase];
          const selectable = !props.loaded && !single && state.phase === 'open' && row.ready;
          const editable = !props.loaded && !single && state.phase !== 'done';
          const body = selectable ? (
            <SelectRow
              title={line.title}
              subtitle={`${line.detail} · ${status}`}
              hint={line.saves}
              selected={state.selected}
              disabled={busy}
              onToggle={() => setState(index, { phase: 'open', selected: !state.selected })}
              testID={rowId}
            />
          ) : (
            <View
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
                    : state.phase === 'failed' || problems.length > 0
                      ? 'circle-alert'
                      : state.phase === 'undone'
                        ? 'undo'
                        : 'calendar-days'
                }
                size={18}
                color={state.phase === 'done' ? 'accent' : 'muted'}
              />
              <View style={{ flex: 1 }}>
                <Text variant="rowTitle">{line.title}</Text>
                <Text variant="small" color="muted" testID={`${rowId}-status`}>
                  {`${line.detail} · ${status}`}
                </Text>
                {line.saves ? (
                  <Text variant="small" color="muted" testID={`${rowId}-saves`}>
                    {line.saves}
                  </Text>
                ) : null}
              </View>
            </View>
          );
          return (
            <View
              key={row.line}
              style={{
                borderTopWidth: index === 0 ? 0 : 1,
                borderTopColor: theme.colors.border,
                paddingBottom: 4,
              }}
            >
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                <View style={{ flex: 1, minWidth: 0 }}>{body}</View>
                {editable ? (
                  <Button
                    label="Ändern"
                    variant="link"
                    quiet
                    size="sm"
                    disabled={busy || online.disabled}
                    hint={online.hint}
                    accessibilityLabel={`${line.title} ändern`}
                    onPress={() => edit(index)}
                    testID={`${rowId}-edit`}
                  />
                ) : null}
              </View>
              {state.phase === 'open'
                ? problems.map((problem, at) => (
                    <Text
                      key={problem}
                      variant="small"
                      color="warn"
                      style={{ paddingHorizontal: 4 }}
                      testID={`${rowId}-problem-${at}`}
                    >
                      {problem}
                    </Text>
                  ))
                : null}
              {state.phase === 'open' && row.target.status === 'ambiguous' && !props.loaded ? (
                <View
                  style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, paddingHorizontal: 4 }}
                >
                  {row.target.candidates.map((name) => (
                    <Chip
                      key={name}
                      label={name}
                      disabled={busy}
                      onPress={() => pick(row, index, name)}
                      testID={`${rowId}-pick-${name}`}
                    />
                  ))}
                </View>
              ) : null}
            </View>
          );
        })}
      </View>
      {!props.loaded && (openRows || restore) ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 10 }}>
          {single && openRows && first ? (
            <Button
              label={first.creates ? 'Prüfen und anlegen' : 'Prüfen und einplanen'}
              icon="calendar-plus"
              size="sm"
              disabled={busy || online.disabled}
              hint={online.hint}
              onPress={() => edit(0)}
              testID={`${testID}-open`}
            />
          ) : null}
          {!single && openRows && chosen.length > 0 ? (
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
      {editing ? (
        <AddEntrySheet
          target={editing.seed.state.target}
          seed={editing.seed}
          onSaved={() => setState(editing.index, { phase: 'done' })}
          onClose={() => setEditing(undefined)}
        />
      ) : null}
    </Surface>
  );
}
