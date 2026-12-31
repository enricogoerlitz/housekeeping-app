import {
  addPlannedToList,
  pantryCheckRows,
  pantryRecipeFor,
  plannedEntryOf,
  snapshot,
  useHousehold,
  useArticlesById,
  useRecipeBook,
  useRecurringItems,
  useShoppingItems,
  useToday,
  withPantryAmount,
  withPantrySwap,
  type PantryCheckRow,
  type PantryRecipe,
} from '@housekeeping/api';
import {
  addDays,
  AMOUNT_NOT_RECOGNIZED,
  LIST_PICKER_DAYS,
  listPickEdited,
  pantryCheckEdited,
  listPickKey,
  datedOriginLabel,
  listPickerContinueLabel,
  listPickerElsewhere,
  listPickerPage,
  listPickerPreselection,
  listPickerStart,
  pantrySourceLine,
  parseItemAmount,
  recurringPickerRows,
  shiftListPickerStart,
  storedVariants,
  toggleDaySelection,
  type Id,
  type ISODate,
  type PantryCheckState,
  type PortionState,
  type Recipe,
  type RecurringItem,
  type RecurringPickerRow,
} from '@housekeeping/core';
import {
  Button,
  CheckboxMark,
  GroupLabel,
  Icon,
  IconButton,
  List,
  ListRow,
  Sheet,
  Stepper,
  Text,
  TextField,
  toast,
  expandableA11y,
  focusAfterChange,
  scrollPlaceOf,
  scrollToTopOf,
  Unfold,
} from '@housekeeping/ui';
import { useEffect, useLayoutEffect, useRef, useState, type ComponentRef } from 'react';
import { Platform, Pressable, TextInput, View } from 'react-native';

import { PortionFields } from '@/features/meal-plan/plan-fields';
import { usePlanEntriesWithSeries } from '@/features/meal-plan/series-entries';
import { ArticleChoice } from '@/features/recurring/recurring-form';
import { discardFirst } from '@/features/shell/confirm-dialog';
import { undoAction, useOnlineOnly } from '@/features/shell/offline';

import {
  ListPickerStep,
  PagePager,
  RecipeSearch,
  variantSplit,
  type ChosenRecipe,
} from './list-picker';

const PICK_AT_LEAST_ONE = 'Wähle mindestens ein Gericht';

/** A recipe with its portions per variant (spec 0076, REQ-011). */
function splitPantryRecipe(recipeId: Id, split: PortionState, entryId?: Id): PantryRecipe {
  // Spec 0218, REQ-001: from an entry's window the contributions stay the entry's.
  return {
    recipeId,
    portions: split.portions,
    variants: storedVariants(split),
    ...(entryId === undefined ? {} : { entryId }),
  };
}

/** The recipes' default "Zusatz" for this article, e.g. "Fior di Latte"; several side by side. */
function rowNote(row: PantryCheckRow): string | undefined {
  const notes = [
    ...new Set(
      row.contributions.flatMap((contribution) => (contribution.note ? [contribution.note] : [])),
    ),
  ];
  return notes.length > 0 ? notes.join(', ') : undefined;
}

/** A swapped row keeps the key of the recipe's article, so its selection stays (REQ-016). */
function rowKey(row: PantryCheckRow): string {
  return row.swappedFrom?.articleId ?? row.articleId;
}

/**
 * The amount of a pantry-check row (spec 0025, REQ-007): "− n× +" for a count (− stops at 1×,
 * deselect instead of 0), else a tap on the amount opens a field; "viel" keeps the old amount
 * and says so (AC-029).
 */
function RowAmount(props: {
  row: PantryCheckRow;
  kept: boolean;
  onChange: (row: PantryCheckRow) => void;
}) {
  const { row } = props;
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(row.amount);
  const amountInput = useRef<ComponentRef<typeof TextInput>>(null);
  const [error, setError] = useState<string | undefined>();
  const testID = `pc-row-${rowKey(row)}`;
  const recognized = (value: string) => {
    const amount = parseItemAmount(value);
    return amount === undefined || (amount.count === undefined && amount.qty === undefined)
      ? undefined
      : amount;
  };
  // Spec 0176, REQ-004 (E7-02): ⇆ of another row leaves the cursor here and opens its step, so the
  // field goes without losing the cursor; what was typed counts as if it had.
  const typed = useRef<(() => void) | undefined>(undefined);
  useEffect(() => {
    const amount = editing ? recognized(text) : undefined;
    typed.current = amount ? () => props.onChange(withPantryAmount(row, amount)) : undefined;
  });
  useEffect(() => () => typed.current?.(), []);

  if (row.count !== undefined) {
    const count = row.count;
    return (
      <Stepper
        size={44}
        gap={0}
        less={{
          label: `${row.name} weniger`,
          disabled: count <= 1,
          onPress: () => props.onChange(withPantryAmount(row, { count: count - 1 })),
        }}
        more={{
          label: `${row.name} mehr`,
          disabled: count >= 99,
          onPress: () => props.onChange(withPantryAmount(row, { count: count + 1 })),
        }}
        testID={testID}
      >
        <Text
          variant="bodyStrong"
          color={props.kept ? 'text' : 'muted'}
          style={{ minWidth: 36, textAlign: 'center', fontVariant: ['tabular-nums'] }}
          testID={`${testID}-count`}
        >
          {`${count}×`}
        </Text>
      </Stepper>
    );
  }

  if (!editing) {
    return (
      <Button
        label={row.amount || 'Menge'}
        variant="link"
        size="sm"
        accessibilityLabel={`Menge von ${row.name}: ${row.amount || 'keine'}. Ändern`}
        // The field takes the cursor within the tap (spec 0167, F-02): it saves on blur, and an
        // autofocus in the open window came too late.
        onPress={() =>
          focusAfterChange(
            () => {
              setText(row.amount);
              setError(undefined);
              setEditing(true);
            },
            () => amountInput.current,
          )
        }
        testID={`${testID}-amount`}
      />
    );
  }

  const save = () => {
    const amount = recognized(text);
    if (!amount) {
      setError(AMOUNT_NOT_RECOGNIZED);
      return;
    }
    typed.current = undefined;
    props.onChange(withPantryAmount(row, amount));
    setEditing(false);
  };
  return (
    <View style={{ width: 140 }}>
      <TextField
        accessibilityLabel={`Menge von ${row.name}`}
        value={text}
        onChangeText={(value) => {
          setText(value);
          setError(undefined);
        }}
        inputRef={amountInput}
        returnKeyType="done"
        onSubmitEditing={save}
        onBlur={save}
        error={error}
        testID={`${testID}-amount-input`}
      />
    </View>
  );
}

export interface PantryCheckSheetProps {
  /**
   * "Auf die Einkaufsliste" (REQ-008): the week step 1 opens with; from the list the current
   * week, from the calendar the one shown. Its entries from today on are preselected (D21).
   */
  weekDates?: ISODate[];
  /**
   * The direct way from a recipe page (REQ-010) or the page of a collection with its portions
   * (spec 0009, AC-025): opens the pantry check for these recipes and skips step 1.
   */
  recipes?: PantryRecipe[];
  /**
   * "Neu → Rezeptzutaten übernehmen" of the Übersicht (spec 0076): opens with "Rezept wählen",
   * nothing from the calendar preselected.
   */
  fromRecipes?: boolean;
  onClose: () => void;
}

type Step = 'pick' | 'search' | 'check' | 'swap';

/**
 * "Auf die Einkaufsliste" in one large window with two steps: "Was soll auf die Liste?" and the
 * pantry check "Was brauchst du?" (REQ-008, REQ-009). Mount it fresh for every opening so
 * the preselection is current.
 */
export function PantryCheckSheet(props: PantryCheckSheetProps) {
  const online = useOnlineOnly();
  const today = useToday();
  const book = useRecipeBook();
  const items = useShoppingItems();
  const household = useHousehold();
  const recurringItems = useRecurringItems();
  const articlesById = useArticlesById();
  const slotOrder = household.mealSlots.map((slot) => slot.id);
  const direct = props.recipes !== undefined;
  // Seven days from today; from the calendar from the Monday of the week shown (Decision 2).
  const firstStart = listPickerStart(today, props.weekDates?.[0]);

  const [start, setStart] = useState<ISODate>(firstStart);
  // Spec 0237, REQ-003: with the Termine of series up to the last page seen, so one chosen there
  // still counts after paging back.
  const [seenUntil, setSeenUntil] = useState<ISODate>(firstStart);
  if (start > seenUntil) setSeenUntil(start);
  const entries = usePlanEntriesWithSeries(today, addDays(seenUntil, LIST_PICKER_DAYS - 1));

  const pickerInput = (start: ISODate) => ({ entries, ...book, items, today, start, slotOrder });

  const [step, setStep] = useState<Step>(direct ? 'check' : props.fromRecipes ? 'search' : 'pick');
  const searchInput = useRef<ComponentRef<typeof TextInput>>(null);
  const swapSearch = useRef<ComponentRef<typeof TextInput>>(null);
  const [preselected] = useState<Id[]>(() =>
    direct || props.fromRecipes ? [] : listPickerPreselection(pickerInput(firstStart)),
  );
  const [selected, setSelected] = useState<Set<Id>>(() => new Set(preselected));
  const [chosen, setChosen] = useState<ChosenRecipe[]>([]);
  // Spec 0060, REQ-005: chosen Dauerposten with the day they were shown for; none preselected.
  const [recurringChosen, setRecurringChosen] = useState<
    ReadonlyMap<Id, { item: RecurringItem; on: ISODate }>
  >(new Map());
  const [rows, setRows] = useState<PantryCheckRow[]>(() =>
    direct ? pantryCheckRows([], props.recipes) : [],
  );
  // "Für N Portionen" (spec 0037, REQ-007): one recipe or collection from its page, preset with
  // the portions it was opened with; the amounts follow at once.
  const single = props.recipes?.length === 1 ? props.recipes[0] : undefined;
  const [people, setPeople] = useState(single?.portions ?? 1);
  // "Zutat tauschen" (spec 0025, REQ-016): the row being swapped, by its key.
  const [swapping, setSwapping] = useState<string | undefined>();
  // Spec 0180, REQ-001 (E8-01): what step 2 was made from.
  const [checkedKey, setCheckedKey] = useState<string | undefined>();
  // Spec 0180, REQ-007 (E8-08): back from "Zutat tauschen", the list stands where it stood.
  const list = useRef<ComponentRef<typeof View>>(null);
  const backToPlace = useRef<(() => void) | undefined>(undefined);
  useLayoutEffect(() => {
    if (step !== 'check') return;
    // Spec 0207, REQ-019 (L13-08): from step 1 the list starts at its top; the window's scroll area
    // stays, so it would open where step 1 stood.
    if (backToPlace.current) backToPlace.current();
    else scrollToTopOf(list.current);
    backToPlace.current = undefined;
  }, [step]);
  // Other portions or variants keep what was swapped.
  const keepSwaps = (found: PantryCheckRow[]) =>
    found.map((row) => {
      const before = rows.find((candidate) => rowKey(candidate) === row.articleId);
      return before?.swappedFrom ? withPantrySwap(row, before.articleId) : row;
    });
  const changePeople = (value: number) => {
    if (!single) return;
    const next = Math.max(1, value);
    setPeople(next);
    setRows(keepSwaps(pantryCheckRows([], [pantryRecipeFor(single, next)])));
  };
  const [kept, setKept] = useState<Set<string>>(() => defaultKept(rows));
  // Spec 0076, REQ-011: a recipe with variants has a counter per variant instead, like
  // "Einplanen"; the variant shown on its page is preset.
  const singleRecipe = single ? book.recipesById[single.recipeId] : undefined;
  const [split, setSplit] = useState<PortionState | undefined>(() =>
    single ? variantSplit(singleRecipe, single.portions, single.variants) : undefined,
  );
  const changeSplit = (next: PortionState) => {
    if (!single) return;
    setSplit(next);
    // No portion at all is nothing to buy; without variants the list would take the default one.
    const found =
      next.portions > 0
        ? pantryCheckRows([], [splitPantryRecipe(single.recipeId, next, single.entryId)])
        : [];
    // What was deselected stays so; what another variant adds starts like in a new window.
    const known = new Set(rows.map(rowKey));
    setRows(keepSwaps(found));
    setKept(
      new Set(
        found
          .filter((row) => (known.has(rowKey(row)) ? kept.has(rowKey(row)) : !row.isPantry))
          .map(rowKey),
      ),
    );
  };
  // "Vorrat & Gewürze" starts open, its rows still deselected (spec 0025, AC-026).
  const [showPantry, setShowPantry] = useState(true);
  // Spec 0183, REQ-004 (E9-08): step 2 as it opened; only what differs from it is a change (a
  // tapped amount left as it was, "Zutat tauschen" left with "Zurück" is none).
  const checkState = (shown: {
    rows: PantryCheckRow[];
    kept: ReadonlySet<string>;
    people: number;
    split: PortionState | undefined;
  }): PantryCheckState => ({
    rows: shown.rows.map((row) => ({ key: rowKey(row), amount: row.amount })),
    kept: shown.kept,
    people: single ? shown.people : undefined,
    split: shown.split,
  });
  const [checkOpened, setCheckOpened] = useState<PantryCheckState | undefined>(() =>
    direct ? checkState({ rows, kept, people, split }) : undefined,
  );

  const shown = listPickerPage(pickerInput(start));
  // Only entries that still exist count; one could be deleted on another device meanwhile.
  const entryIds = entries.filter((entry) => selected.has(entry.id)).map((entry) => entry.id);
  const chosenRecipes: PantryRecipe[] = chosen
    // With variants all counted down to 0 there is nothing to buy for it.
    .filter((choice) => choice.selected && choice.split?.portions !== 0)
    .map(({ recipe, split }) =>
      split
        ? splitPantryRecipe(recipe.id, split)
        : { recipeId: recipe.id, portions: recipe.servings },
    );
  const dishes = entryIds.length + chosenRecipes.length;
  // Spec 0207, REQ-018 (L13-08): "Weiter: 4 Gerichte" counts the other pages' too; this says so.
  const elsewhere = props.fromRecipes ? undefined : listPickerElsewhere(shown, entryIds);
  const recurringRows = recurringPickerRows({ recurringItems, articlesById, items, start });
  // Only Dauerposten that still exist and are not open on the list meanwhile.
  const pickedRecurring = [...recurringChosen.values()].filter(
    ({ item }) =>
      recurringItems.some((candidate) => candidate.id === item.id) &&
      !recurringRows.some((row) => row.item.id === item.id && row.onList),
  );
  const nothingChosen = dishes === 0 && pickedRecurring.length === 0;
  const pickKey = listPickKey({
    entryIds,
    recipes: chosenRecipes,
    recurringIds: pickedRecurring.map(({ item }) => item.id),
  });
  // Spec 0180, REQ-001 (E8-01): a tap beside the window, a drag or ✕ asks before choices go.
  const edited =
    pantryCheckEdited(checkOpened, checkState({ rows, kept, people, split })) ||
    (!direct &&
      listPickEdited({
        selected,
        preselected,
        chosen: chosen.length,
        recurring: recurringChosen.size,
      }));
  const close = () => discardFirst(edited, props.onClose);
  const nextHint = online.hint ?? (nothingChosen ? PICK_AT_LEAST_ONE : undefined);
  const toggleRecurring = (row: RecurringPickerRow) =>
    setRecurringChosen((current) => {
      const next = new Map(current);
      if (next.has(row.item.id)) next.delete(row.item.id);
      else next.set(row.item.id, { item: row.item, on: row.on });
      return next;
    });

  const toggleEntry = (entryId: Id) => {
    const next = new Set(selected);
    if (next.has(entryId)) next.delete(entryId);
    else next.add(entryId);
    setSelected(next);
  };

  const chooseRecipe = (recipe: Recipe) => {
    setChosen((current) =>
      current.some((choice) => choice.recipe.id === recipe.id)
        ? current.map((choice) =>
            choice.recipe.id === recipe.id ? { ...choice, selected: true } : choice,
          )
        : [...current, { recipe, selected: true, split: variantSplit(recipe, recipe.servings) }],
    );
    setStep('pick');
  };

  const toggleChosen = (recipeId: Id) =>
    setChosen((current) =>
      current.map((choice) =>
        choice.recipe.id === recipeId ? { ...choice, selected: !choice.selected } : choice,
      ),
    );

  const splitChosen = (recipeId: Id, next: PortionState) =>
    setChosen((current) =>
      current.map((choice) =>
        choice.recipe.id === recipeId ? { ...choice, split: next } : choice,
      ),
    );

  const next = () => {
    // Back with "Zurück" (or a drag) and on again with the same dishes: step 2 as it was left.
    if (pickKey === checkedKey) {
      setStep('check');
      return;
    }
    setCheckedKey(pickKey);
    const found = pantryCheckRows(entryIds, chosenRecipes, pickedRecurring);
    setRows(found);
    setKept(defaultKept(found));
    setCheckOpened(checkState({ rows: found, kept: defaultKept(found), people, split }));
    setShowPantry(true);
    setStep('check');
  };

  const toggleRow = (row: PantryCheckRow) => {
    const key = rowKey(row);
    const nextKept = new Set(kept);
    if (nextKept.has(key)) nextKept.delete(key);
    else nextKept.add(key);
    setKept(nextKept);
  };

  const swapTo = (articleId: Id) => {
    setRows((current) =>
      current.map((row) => (rowKey(row) === swapping ? withPantrySwap(row, articleId) : row)),
    );
    setStep('check');
  };

  const apply = () => {
    const restore = snapshot();
    const count = addPlannedToList(rows.filter((row) => kept.has(rowKey(row))));
    props.onClose();
    toast.show({
      message: `${count} Artikel auf der Liste`,
      actionLabel: 'Rückgängig',
      onAction: undoAction(restore),
    });
  };

  if (step === 'search') {
    // Opened with the search, there is no step to go back to before the first recipe: only ✕.
    const first = props.fromRecipes && chosen.length === 0;
    return (
      <Sheet
        visible
        onClose={close}
        title="Rezept wählen"
        testID="pantry-check-sheet"
        size="l"
        actions={
          first
            ? undefined
            : {
                cancel: {
                  label: 'Zurück',
                  icon: 'chevron-left',
                  onPress: () => setStep('pick'),
                  testID: 'pick-recipe-back',
                },
              }
        }
      >
        <RecipeSearch onChoose={chooseRecipe} inputRef={searchInput} />
      </Sheet>
    );
  }

  const swapped = rows.find((row) => rowKey(row) === swapping);
  if (step === 'swap' && swapped) {
    const original = swapped.swappedFrom;
    return (
      <Sheet
        visible
        onClose={close}
        title="Zutat tauschen"
        testID="pantry-check-sheet"
        size="l"
        actions={{
          cancel: {
            label: 'Zurück',
            icon: 'chevron-left',
            onPress: () => setStep('check'),
            testID: 'pc-swap-back',
          },
        }}
      >
        <Text variant="small" color="muted" style={{ marginBottom: 12 }} testID="pc-swap-what">
          {`„${swapped.name}“ für ${swapped.sources.join(' · ')}. Gilt nur für diesen Einkauf, das Rezept bleibt.`}
        </Text>
        {original ? (
          <View style={{ marginBottom: 12 }}>
            <List>
              <ListRow
                title={`Wie im Rezept: ${original.name}`}
                leading={<Icon name="undo" size={20} color="muted" />}
                onPress={() => swapTo(original.articleId)}
                testID="pc-swap-original"
              />
            </List>
          </View>
        ) : null}
        <ArticleChoice
          onChosen={swapTo}
          disabled={online.disabled}
          inputRef={swapSearch}
          testID="pc-swap-article"
        />
      </Sheet>
    );
  }

  if (step === 'pick') {
    return (
      <Sheet
        visible
        onClose={close}
        title="Was soll auf die Liste?"
        testID="pantry-check-sheet"
        size="l"
        header={
          props.fromRecipes ? undefined : (
            <PagePager
              page={shown}
              onShift={(direction) => setStart(shiftListPickerStart(start, today, direction))}
            />
          )
        }
        footer={
          <View style={{ gap: 8 }}>
            {nextHint ? (
              <Text variant="small" color="muted" align="center" testID="pc-next-hint">
                {nextHint}
              </Text>
            ) : null}
            {elsewhere ? (
              <Text variant="small" color="muted" align="center" testID="pc-elsewhere">
                {elsewhere}
              </Text>
            ) : null}
            <Button
              label="Rezept wählen …"
              variant="ghost"
              testID="pick-choose-recipe"
              // The search takes the cursor within the tap (spec 0167, F-02).
              onPress={() =>
                focusAfterChange(
                  () => setStep('search'),
                  () => searchInput.current,
                )
              }
            />
          </View>
        }
        actions={{
          primary: {
            label: listPickerContinueLabel(dishes, pickedRecurring.length),
            icon: 'arrow-right',
            disabled: online.disabled || nothingChosen,
            hint: nextHint,
            testID: 'pc-next',
            onPress: next,
          },
        }}
      >
        <ListPickerStep
          page={shown}
          selected={selected}
          onToggleEntry={toggleEntry}
          onToggleDay={(ids) => setSelected(toggleDaySelection(selected, ids))}
          chosen={chosen}
          onToggleChosen={toggleChosen}
          onSplitChosen={splitChosen}
          recurring={recurringRows}
          selectedRecurring={new Set(recurringChosen.keys())}
          onToggleRecurring={toggleRecurring}
          onlyChosen={props.fromRecipes}
        />
      </Sheet>
    );
  }

  const needed = rows.filter((row) => !row.isPantry);
  const pantry = rows.filter((row) => row.isPantry);
  const renderRow = (row: PantryCheckRow) => {
    const key = rowKey(row);
    const isKept = kept.has(key);
    const instead = row.swappedFrom ? `statt ${row.swappedFrom.name}` : '';
    return (
      <ListRow
        key={key}
        title={row.name}
        note={rowNote(row)}
        // Selected reads as normal text with a tick; deselected ("haben wir") is faded and struck
        // through (REQ-009).
        strike={!isKept}
        // A pack ("1×") says what the recipes need, so "Für N Portionen" shows (spec 0037, AC-020).
        subtitle={[
          instead,
          // Spec 0196, REQ-003: "Rezepte: 3 Zehen · 1× je Gericht: …" beside "3×".
          pantrySourceLine({
            recipeAmount: row.recipeAmount,
            // Spec 0207, REQ-016 (L13-04): a dish outside this week with its date, as on the list.
            sources: [
              ...new Set(
                row.contributions.map((contribution) =>
                  contribution.entryId
                    ? datedOriginLabel(
                        contribution.label,
                        plannedEntryOf(contribution.entryId)?.date,
                        today,
                      )
                    : contribution.label,
                ),
              ),
            ],
            perDish:
              row.count !== undefined &&
              row.contributions.every(
                (contribution) => contribution.count === 1 && !contribution.recurring,
              ),
          }),
          // Spec 0171, REQ-008 (BL-16): says that taking it adds to what is on the list.
          row.onList ? `schon auf der Liste: ${row.onList}, kommt dazu` : '',
        ]
          .filter(Boolean)
          .join(' · ')}
        // The row is the checkbox; its amount buttons sit beside it (spec 0031, REQ-028).
        checked={isKept}
        onPress={() => toggleRow(row)}
        leading={<CheckboxMark checked={isKept} />}
        controls={
          // One small swap per row (spec 0025, REQ-016); the amount stays at the edge.
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <IconButton
              icon="arrow-left-right"
              size={44}
              // Spec 0176, REQ-004 (E7-02): an open amount field keeps the cursor, so the rows do
              // not move before the click; the step's search takes the keyboard over.
              keepsField
              label={`${row.name} tauschen`}
              onPress={() =>
                focusAfterChange(
                  () => {
                    backToPlace.current = scrollPlaceOf(list.current);
                    setSwapping(key);
                    setStep('swap');
                  },
                  () => swapSearch.current,
                  { onlyWhenTyping: true },
                )
              }
              testID={`pc-row-${key}-swap`}
            />
            <RowAmount
              row={row}
              kept={isKept}
              onChange={(changed) => {
                setRows((current) =>
                  current.map((candidate) =>
                    rowKey(candidate) === rowKey(changed) ? changed : candidate,
                  ),
                );
              }}
            />
          </View>
        }
        accessibilityLabel={`${row.name}${instead ? ` ${instead}` : ''}${
          row.amount ? ` ${row.amount}` : ''
        }, ${isKept ? 'kommt auf die Liste' : 'haben wir'}`}
        testID={`pc-row-${key}`}
      />
    );
  };

  return (
    <Sheet
      visible
      onClose={close}
      // Spec 0187, REQ-007 (B10-07): short enough for the head beside "‹ Zurück" and "32
      // übernehmen", so it neither stands on a line of its own nor jumps there with the step.
      title="Was brauchst du?"
      testID="pantry-check-sheet"
      size="l"
      actions={{
        primary: {
          label: `${kept.size} übernehmen`,
          icon: 'check',
          disabled: online.disabled || kept.size === 0,
          hint: online.hint,
          testID: 'pc-apply',
          onPress: apply,
        },
        cancel: direct
          ? undefined
          : {
              label: 'Zurück',
              icon: 'chevron-left',
              testID: 'pc-back',
              onPress: () => setStep('pick'),
            },
      }}
    >
      {split && singleRecipe ? (
        <View style={{ marginBottom: 12 }}>
          <PortionFields
            recipe={singleRecipe}
            state={split}
            onChange={changeSplit}
            misfits={[]}
            disabled={online.disabled}
            testID="pc"
          />
        </View>
      ) : single ? (
        <PeopleStepper value={people} onChange={changePeople} />
      ) : null}
      {rows.length === 0 ? (
        <Text color="muted" testID="pc-nothing">
          Für diese Gerichte ist nichts einzukaufen.
        </Text>
      ) : (
        <View ref={list}>
          {needed.length > 0 ? (
            <>
              <GroupLabel testID="pc-zone-needed">Kommt auf die Liste</GroupLabel>
              <List>{needed.map(renderRow)}</List>
            </>
          ) : null}
          {pantry.length > 0 ? (
            <>
              <Pressable
                testID="pc-pantry-toggle"
                accessibilityRole="button"
                {...expandableA11y(`Vorrat & Gewürze (${pantry.length})`, showPantry, Platform.OS, {
                  expanded: 'aufgeklappt',
                  collapsed: 'eingeklappt',
                })}
                onPress={() => setShowPantry(!showPantry)}
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 6,
                  minHeight: 44,
                  marginTop: 8,
                }}
              >
                <Icon
                  name={showPantry ? 'chevron-down' : 'chevron-right'}
                  size={18}
                  color="muted"
                />
                <Text variant="groupLabel" heading>
                  {`Vorrat & Gewürze (${pantry.length})`}
                </Text>
              </Pressable>
              <Unfold open={showPantry}>
                <>
                  <Text variant="small" color="muted" style={{ marginBottom: 6 }}>
                    Hast du meist da. Antippen, wenn es doch mit soll.
                  </Text>
                  <List>{pantry.map(renderRow)}</List>
                </>
              </Unfold>
            </>
          ) : null}
        </View>
      )}
    </Sheet>
  );
}

/**
 * "Für 4 Portionen" with − and + at the top of the pantry check (spec 0037, REQ-007; spec 0218,
 * REQ-005: Portionen as on the recipe page), saying the new value (REQ-009).
 */
function PeopleStepper(props: { value: number; onChange: (value: number) => void }) {
  const { value } = props;
  return (
    <View
      style={{ flexDirection: 'row', alignItems: 'center', gap: 4, marginBottom: 12 }}
      testID="pc-people"
    >
      <Text variant="bodyStrong" style={{ flex: 1 }}>
        {`Für ${portionsText(value)}`}
      </Text>
      <Stepper
        size={44}
        variant="soft"
        less={{
          label: 'Eine Portion weniger',
          disabled: value <= 1,
          onPress: () => props.onChange(value - 1),
        }}
        more={{
          label: 'Eine Portion mehr',
          disabled: value >= 100,
          onPress: () => props.onChange(value + 1),
        }}
        valueText={portionsText(value)}
        testID="pc-people"
      >
        <Text
          variant="bodyStrong"
          style={{ minWidth: 28, textAlign: 'center', fontVariant: ['tabular-nums'] }}
          testID="pc-people-value"
        >
          {value}
        </Text>
      </Stepper>
    </View>
  );
}

const portionsText = (value: number) => (value === 1 ? '1 Portion' : `${value} Portionen`);

/** What starts selected in the pantry check: everything except "Vorrat". */
function defaultKept(rows: PantryCheckRow[]): Set<string> {
  return new Set(rows.filter((row) => !row.isPantry).map(rowKey));
}
