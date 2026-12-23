import {
  addPlanEntry,
  createActivity,
  createActivitySeries,
  createArticle,
  createChore,
  createRecurringItem,
  createRestaurant,
  createTrip,
  defaultEaterIds,
  snapshot,
  useActivities,
  useAreas,
  useArticles,
  useArticlesById,
  useChores,
  useCurrentMember,
  useHousehold,
  useMembers,
  useRecipes,
  useRecurringItems,
  useRestaurants,
  useToday,
} from '@housekeeping/api';
import {
  applyLabel,
  calendarDraftSeed,
  draftEntryWrite,
  draftPlaceChoice,
  draftProblemLine,
  draftRow,
  formProblemLine,
  formRow,
  formSeed,
  formWrite,
  normalizeText,
  resolveCardDrafts,
  resolveCardForms,
  type AddEntryChoice,
  type AgentExtra,
  type CalendarDraftSeed,
  type DraftSeedData,
  type FormSeed,
  type FormSeedData,
  type FormWrite,
  type Id,
  type ResolvedDraft,
  type ResolvedForm,
  undoAll,
} from '@housekeeping/core';
import {
  Button,
  Chip,
  Icon,
  SelectRow,
  Surface,
  Text,
  toast,
  useTheme,
  type IconName,
} from '@housekeeping/ui';
import { useState } from 'react';
import { View } from 'react-native';

import { AddEntrySheet } from '@/features/meal-plan/add-entry-sheet';
import { DEFAULT_SERVINGS } from '@/features/recipes/recipe-form';
import { errorMessage } from '@/features/shell/error-message';
import { createUnlessKnown } from '@/features/shell/known-entries';
import { useOnlineOnly } from '@/features/shell/offline';

import { useDecline } from './agent-decline';
import { AgentFormWindow } from './agent-form-window';

// Spec 0123, REQ-004/REQ-005 (concept B4): the drafts card. Each calendar entry draft is a row,
// resolved against the cache with the edge function's rules. One row opens the real window
// "Hinzufügen" with the draft ("Vorschlag prüfen"); several rows: the ready ones are ticked, "n
// übernehmen" writes them exactly as "Einplanen" of that window would (agent-draft-seed.ts), a new
// place once; every row has "Ändern" into the window. Several candidates show as chips. A card
// of a chat from "Verlauf" only shows the drafts. Nothing is written without a tap.
// Spec 0127: trips, chores, Dauerposten, articles and places on their own are rows too; each
// opens its own real window (agent-form-window.tsx) and "n übernehmen" writes what its "Anlegen"
// would (agent-form-seed.ts).

type RowState =
  | { phase: 'open'; selected: boolean }
  /** `detail`: the day the dialog saved, when it differs from the draft's (spec 0193, AC-016). */
  | { phase: 'done'; detail?: string }
  | { phase: 'failed'; reason: string }
  /** Spec 0210, AC-010 (K13-03): the day the dialog saved stays the day taken back. */
  | { phase: 'undone'; detail?: string };

type Item =
  | { kind: 'calendar'; line: number; row: ResolvedDraft }
  | { kind: 'form'; line: number; row: ResolvedForm };

const RESULT = {
  calendar: { done: 'Eingeplant', undone: 'Zurückgenommen' },
  form: { done: 'Angelegt', undone: 'Zurückgenommen' },
} as const;

const FORM_ICON: Record<ResolvedForm['draft']['form'], IconName> = {
  trip: 'luggage',
  chore: 'list-checks',
  recurring: 'repeat',
  article: 'package',
  activity: 'map-pin',
  restaurant: 'utensils',
};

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

/** One line of the card as it reads: title, details and status, with its problems. */
function itemLine(item: Item) {
  if (item.kind === 'calendar') {
    const line = draftRow(item.row);
    return {
      ...line,
      icon: 'calendar-days' as IconName,
      problems: unique(item.row.problems.map(draftProblemLine)),
    };
  }
  const line = formRow(item.row);
  return {
    ...line,
    icon: FORM_ICON[item.row.draft.form],
    problems: unique(
      item.row.problems.map((problem) => formProblemLine(item.row.draft.form, problem)),
    ),
  };
}

/** „Fr 11.12. · 07:10–11:40“ and its status; a found target has none (spec 0204, AC-009). */
const withStatus = (detail: string, status: string) => [detail, status].filter(Boolean).join(' · ');

/** The edge's check and the card's own one can name the same problem: show it once. */
const unique = (lines: string[]): string[] => [...new Set(lines)];

/** Spec 0127, AC-015: the order of "n übernehmen" – articles first, so a Dauerposten finds them. */
const writeOrder = (item: Item) =>
  item.kind === 'form' && item.row.draft.form === 'article' ? 0 : 1;

export function AgentDraftCard(props: { extra: DraftsExtra; loaded: boolean; testID: string }) {
  const { extra, testID } = props;
  const theme = useTheme();
  const online = useOnlineOnly();
  const household = useHousehold();
  const members = useMembers();
  const me = useCurrentMember();
  const today = useToday();
  const articles = useArticles();
  const articlesById = useArticlesById();
  const recipes = useRecipes();
  const restaurants = useRestaurants();
  const activities = useActivities();
  const data: DraftSeedData = {
    recipes,
    restaurants,
    activities,
    members,
    slots: household.mealSlots,
    context: { members, articlesById },
    atHome: defaultEaterIds(),
    servings: DEFAULT_SERVINGS,
  };
  const formData: FormSeedData = {
    members,
    meId: me.id,
    today,
    chores: useChores(),
    articles,
    areas: useAreas(),
    recurringItems: useRecurringItems(),
    activities,
    restaurants,
  };
  // AC-017: the candidate tapped per draft line.
  const [picks, setPicks] = useState<Record<number, string>>({});
  const items: Item[] = [
    ...resolveCardDrafts(extra.drafts, data, picks).map((row): Item => ({
      kind: 'calendar',
      line: row.line,
      row,
    })),
    ...resolveCardForms(extra.drafts, formData).map((row): Item => ({
      kind: 'form',
      line: row.line,
      row,
    })),
  ].sort((a, b) => a.line - b.line);
  const ready = (item: Item) =>
    item.kind === 'calendar' ? item.row.ready : formWrite(item.row, formData) !== undefined;
  const [states, setStates] = useState<RowState[]>(() =>
    items.map((item) => ({ phase: 'open', selected: ready(item) })),
  );
  const [editing, setEditing] = useState<
    | { kind: 'calendar'; index: number; seed: CalendarDraftSeed }
    | { kind: 'form'; index: number; seed: FormSeed }
  >();
  const [restore, setRestore] = useState<(() => boolean) | undefined>();
  const [busy, setBusy] = useState(false);
  const calendarOnly = items.every((item) => item.kind === 'calendar');
  const single = items.length === 1;
  const decline = useDecline(extra.title ?? (calendarOnly ? 'Termine' : 'Vorschläge'), testID);

  const setState = (index: number, next: RowState) =>
    setStates((current) => current.map((state, at) => (at === index ? next : state)));
  const pick = (row: ResolvedDraft, index: number, name: string) => {
    setPicks((current) => ({ ...current, [row.line]: name }));
    setState(index, { phase: 'open', selected: true });
  };
  const edit = (index: number) => {
    const item = items[index];
    if (!item || online.disabled) return;
    setEditing(
      item.kind === 'calendar'
        ? { kind: 'calendar', index, seed: calendarDraftSeed(item.row, data) }
        : { kind: 'form', index, seed: formSeed(item.row, formData) },
    );
  };

  const chosen = states
    .flatMap((state, index) => {
      const item = items[index];
      return state.phase === 'open' && state.selected && item && ready(item) ? [index] : [];
    })
    .sort((a, b) => writeOrder(items[a]!) - writeOrder(items[b]!));

  /** AC-015: a new place of a calendar entry once, then the entry as "Einplanen" writes it. */
  const applyCalendar = async (
    row: ResolvedDraft,
    index: number,
    places: Map<string, AddEntryChoice>,
  ): Promise<boolean> => {
    let created: AddEntryChoice | undefined;
    if (row.target.status === 'new') {
      const { kind, create } = row.target;
      const key = `${kind}:${normalizeText(create.name)}`;
      created = places.get(key);
      if (!created) {
        const place = await placeFor(kind, create.name);
        if (!place) {
          setState(index, { phase: 'open', selected: false });
          return false;
        }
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
      }
    }
    const write = draftEntryWrite(calendarDraftSeed(row, data, created), data.atHome);
    if (!write) {
      setState(index, { phase: 'failed', reason: 'Geht so nicht – öffne „Ändern“' });
      return false;
    }
    if (write.kind === 'series') createActivitySeries(write.input);
    else addPlanEntry(write.input);
    return true;
  };

  /**
   * Spec 0127, AC-014/AC-015: a form as its window's "Anlegen" writes it; a new article of a
   * Dauerposten once (also when an article row of the card made it).
   */
  const applyForm = async (
    write: FormWrite,
    index: number,
    made: Map<string, Id>,
  ): Promise<boolean> => {
    switch (write.form) {
      case 'trip':
        createTrip(write.input);
        return true;
      case 'chore':
        createChore(write.input);
        return true;
      case 'recurring': {
        let articleId = 'id' in write.article ? write.article.id : undefined;
        if (!articleId && 'create' in write.article) {
          const key = normalizeText(write.article.create);
          articleId = made.get(key) ?? createArticle({ name: write.article.create });
          made.set(key, articleId);
        }
        if (!articleId) return false;
        createRecurringItem({ articleId, ...write.input }, today);
        return true;
      }
      case 'article':
        made.set(normalizeText(write.input.name), createArticle(write.input));
        return true;
      case 'activity':
      case 'restaurant': {
        // As "Anlegen" of the window: a known one asks first (spec 0076, REQ-008).
        const place = await placeFor(write.form, write.input.name);
        if (!place || 'id' in place) {
          setState(index, { phase: 'open', selected: false });
          return false;
        }
        if (write.form === 'activity')
          createActivity({
            name: write.input.name,
            address: write.input.address,
            description: write.input.description,
          });
        else
          createRestaurant({
            name: write.input.name,
            address: write.input.address,
            cuisine: write.input.cuisine,
          });
        return true;
      }
    }
  };

  /** AC-015: the ticked rows as their windows write them, then "Rückgängig". */
  const apply = async () => {
    if (busy || chosen.length === 0 || online.disabled) return;
    setBusy(true);
    const undo = snapshot();
    const places = new Map<string, AddEntryChoice>();
    const made = new Map<string, Id>();
    let applied = 0;
    for (const index of chosen) {
      const item = items[index]!;
      try {
        const done =
          item.kind === 'calendar'
            ? await applyCalendar(item.row, index, places)
            : await (async () => {
                const write = formWrite(item.row, formData);
                return write ? applyForm(write, index, made) : false;
              })();
        if (done) {
          setState(index, { phase: 'done' });
          applied += 1;
        }
      } catch (error) {
        setState(index, { phase: 'failed', reason: errorMessage(error) });
      }
    }
    if (applied > 0) setRestore((current) => current ?? undo);
    setBusy(false);
  };

  const undoAllRows = () => {
    try {
      // Spec 0204, AC-005 (C12-01): someone changed a row meanwhile – nothing was taken back, the
      // toast says so, the card stays as it is.
      undoAll(restore, () => {
        setStates((current) =>
          current.map((state) =>
            state.phase === 'done' ? { phase: 'undone', detail: state.detail } : state,
          ),
        );
        setRestore(undefined);
      });
    } catch (error) {
      toast.show({ message: errorMessage(error) });
    }
  };

  if (decline.line) return decline.line;
  const openRows = states.some((state) => state.phase === 'open');
  // Spec 0204, AC-009 (K12-05): the agent's head names the drafted day („Lasagne am Donnerstag“);
  // once the dialog saved another day it would contradict the row.
  const movedDay = states.some((state, index) => {
    const item = items[index];
    return (
      (state.phase === 'done' || state.phase === 'undone') &&
      item &&
      state.detail &&
      state.detail !== itemLine(item).detail
    );
  });
  const first = items[0];
  const firstLine = first ? itemLine(first) : undefined;

  return (
    <Surface testID={testID} style={{ gap: 6 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <Icon
          name={calendarOnly ? 'calendar-days' : (firstLine?.icon ?? 'sparkles')}
          size={18}
          color="accent"
        />
        <Text variant="bodyStrong" heading level={2} style={{ flex: 1 }}>
          {(movedDay ? undefined : extra.title) ??
            (calendarOnly ? (single ? 'Termin' : 'Termine') : single ? 'Vorschlag' : 'Vorschläge')}
        </Text>
      </View>
      {props.loaded ? (
        <Text variant="small" color="muted" testID={`${testID}-loaded`}>
          Früherer Vorschlag – Übernommenes steht schon in der App. Für Neues frag noch einmal.
        </Text>
      ) : null}
      <View>
        {items.map((item, index) => {
          const line = itemLine(item);
          const state = states[index] ?? { phase: 'open', selected: false };
          const rowId = `${testID}-row-${index}`;
          const status =
            state.phase === 'open'
              ? line.status
              : state.phase === 'failed'
                ? state.reason
                : RESULT[item.kind][state.phase];
          const selectable = !props.loaded && !single && state.phase === 'open' && ready(item);
          const editable = !props.loaded && !single && state.phase !== 'done';
          const body = selectable ? (
            <SelectRow
              title={line.title}
              subtitle={withStatus(line.detail, status)}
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
                    : state.phase === 'failed' || line.problems.length > 0
                      ? 'circle-alert'
                      : state.phase === 'undone'
                        ? 'undo'
                        : line.icon
                }
                size={18}
                color={state.phase === 'done' ? 'accent' : 'muted'}
              />
              <View style={{ flex: 1 }}>
                <Text variant="rowTitle">{line.title}</Text>
                <Text variant="small" color="muted" testID={`${rowId}-status`}>
                  {withStatus(
                    (state.phase === 'done' || state.phase === 'undone') && state.detail
                      ? state.detail
                      : line.detail,
                    status,
                  )}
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
              key={item.line}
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
                ? line.problems.map((problem, at) => (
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
              {state.phase === 'open' &&
              item.kind === 'calendar' &&
              item.row.target.status === 'ambiguous' &&
              !props.loaded ? (
                <View
                  style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, paddingHorizontal: 4 }}
                >
                  {item.row.target.candidates.map((name) => (
                    <Chip
                      key={name}
                      label={name}
                      disabled={busy}
                      onPress={() => pick(item.row, index, name)}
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
          {single && openRows && first && firstLine ? (
            <Button
              label={
                first.kind === 'form' || firstLine.creates
                  ? 'Prüfen und anlegen'
                  : 'Prüfen und einplanen'
              }
              icon={first.kind === 'calendar' ? 'calendar-plus' : 'circle-plus'}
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
              onPress={undoAllRows}
              testID={`${testID}-undo`}
            />
          ) : busy ? null : (
            decline.button
          )}
        </View>
      ) : null}
      {editing?.kind === 'calendar' ? (
        <AddEntrySheet
          target={editing.seed.state.target}
          seed={editing.seed}
          onSaved={(undo, detail) => {
            setState(editing.index, { phase: 'done', detail });
            // Spec 0193, REQ-010: "Rückgängig" as after "n übernehmen".
            setRestore((current) => current ?? undo);
          }}
          onClose={() => setEditing(undefined)}
        />
      ) : null}
      {editing?.kind === 'form' ? (
        <AgentFormWindow
          seed={editing.seed}
          onSaved={() => setState(editing.index, { phase: 'done' })}
          onClose={() => setEditing(undefined)}
        />
      ) : null}
    </Surface>
  );
}
