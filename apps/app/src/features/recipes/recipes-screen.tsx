import {
  useArticlesById,
  useCurrentMember,
  useMembers,
  useRecipeBook,
  useRecipes,
  useToday,
  useSelectionItems,
  useRatingAverages,
} from '@housekeeping/api';
import {
  activeFilterChips,
  activeFilterCount,
  applyRecipeListFilter,
  cookingHistory,
  cuisineFacets,
  tagFacets,
  EMPTY_RECIPE_LIST_FILTER,
  filterButtonLabel,
  isQuickFilterActive,
  RECIPE_SORTS,
  recipeEmptyLabel,
  recipeListCountLabel,
  recipeShowLabel,
  recipeSortShortLabel,
  FOOD_LIST_CLEARED,
  removeFilterChip,
  searchRecipes,
  shownQuickFilters,
  orderRecipeResults,
  recipeFilterWords,
  applyRecipeFilterWord,
  searchTextOf,
  selectedIdsOf,
  toggleQuickFilter,
  type QuickFilter,
  unfinishedCount,
  unfinishedListLabel,
  withCookingHistory,
  type Id,
  type ListView,
  type Recipe,
  type RecipeKind,
} from '@housekeeping/core';
import {
  afterSheetLeaves,
  Button,
  Chip,
  CreateButton,
  EmptyState,
  FieldClearButton,
  FilterBar,
  Icon,
  IconButton,
  InfiniteList,
  ListDetail,
  Menu,
  Notice,
  Row,
  Screen,
  ScreenHeader,
  Stack,
  Text,
  TextField,
  TypingIndicator,
  ViewTabs,
  tabSwipe,
  useBreakpoint,
  openKeyboardNow,
  useTabPreview,
  type IconName,
} from '@housekeeping/ui';
import { useRouter } from 'expo-router';
import { type ComponentRef, useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, View, type TextInput } from 'react-native';

import { usePlanHistory } from '@/features/meal-plan/series-entries';
import { RestaurantsPanel } from '@/features/restaurants/restaurants-panel';
import { ActivitiesScreen } from '@/features/activities/activities-panel';
import { SelectionFab } from '@/features/selection/selection-fab';
import { FilterWordHelp, useFilterWordSearch } from '@/features/shell/filter-word-search';
import { SelectionModeButton } from '@/features/selection/selection-mode-button';
import { ListViewSwitch, useListView } from '@/features/shell/list-view';
import { StartPageActions } from '@/features/shell/profile-button';
import { SearchWebButton } from '@/features/web-search/search-web-button';
import { useOnlineOnly } from '@/features/shell/offline';
import { PlannedWindowPageProvider } from '@/features/shell/visits';
import { useAssistant } from '@/lib/assistant';
import { features } from '@/lib/features';
import { useSettings } from '@/lib/settings';
import { afterWindowClosed, PagePreview, usePageParams, type PageAddress } from '@/lib/url-state';
import { CHIP_ARROWS } from '@/features/shell/chip-arrows';

import { AiSearchPanel } from './ai-search-panel';
import { useOpenRecipe } from './navigation';
import { NewRecipeSheet } from './new-recipe-sheet';
import { RecipeFilterPanel } from './recipe-filter-panel';
import { RecipeDetail } from './recipe-detail';
import { RecipeRow, RecipeTile } from './recipe-grid';
import { useRecipeListState } from './recipe-list-state';
import { useAiSearch } from './use-ai-search';
import { useWorkOut } from './work-out';

type FoodView = 'recipes' | 'restaurants' | 'activities';

// Spec 0070, REQ-001: "Erleben" with recipes, restaurants and activities; the selection floats
// above them (AC-036).
const FOOD_VIEWS: { value: FoodView; label: string }[] = [
  { value: 'recipes', label: 'Rezepte' },
  { value: 'restaurants', label: 'Restaurants' },
  { value: 'activities', label: 'Aktivitäten' },
];

const VIEW_SLUG: Record<FoodView, FoodParams['ansicht']> = {
  recipes: undefined,
  restaurants: 'restaurants',
  activities: 'aktivitaeten',
};

type FoodParams = PageAddress<'rezepte'>['params'];

/**
 * The list parameters of each view as last left while the app runs: both views share the names
 * (`suche`, `favoriten`, …), so switching the view swaps them (spec 0019, REQ-005, REQ-011).
 */
const leftView: Partial<Record<FoodView, FoodParams>> = {};

function listParams(params: FoodParams): FoodParams {
  const kept: Record<string, unknown> = {};
  for (const name of Object.keys(FOOD_LIST_CLEARED)) {
    const value = (params as Record<string, unknown>)[name];
    if (value !== undefined) kept[name] = value;
  }
  return kept as FoodParams;
}

/** List entries in the grid without a recipe beside it: as wide as the restaurant cards. */
const ROW_MIN_WIDTH = 320;

/** Closes the recipe beside the list, with what its page kept in the address (spec 0038). */
const QUICK_VIEW_CLEARED: FoodParams = {
  rezept: undefined,
  portionen: undefined,
  variante: undefined,
};

// The common chips carry the same symbols in every list of "Erleben" (spec 0070, REQ-009).
const QUICK_CHIP_ICONS: Partial<Record<QuickFilter, IconName>> = {
  favorites: 'heart',
  // Spec 0197, REQ-005: ✓ as on what is picked; ⊕ belongs to the "Auswahlmodus".
  selection: 'circle-check',
};

/**
 * "Essen": view tabs "Rezepte · Restaurants", and for recipes one search and filter row over an
 * endless grid of tiles (spec 0008, REQ-001 to REQ-004), or a list (spec 0038). A tile opens the
 * recipe's page; an entry of the list opens beside it on wide screens (quick view, address
 * `rezept`) and as its page on phones. Search, filters, sort and the random order stay while the
 * app runs (E14).
 */
export function RecipesScreen() {
  // Spec 0070, AC-036: the floating "Auswahl" stays over every view; a neighbour drawn during a
  // swipe has none.
  const preview = useTabPreview();
  return (
    // Spec 0125: a "Geplant" row beside the list opens its window in the address of "Erleben".
    <PlannedWindowPageProvider value="rezepte">
      <View style={{ flex: 1 }}>
        <ErlebenView />
        {preview ? null : <SelectionFab page="rezepte" />}
      </View>
    </PlannedWindowPageProvider>
  );
}

function ErlebenView() {
  const searchInput = useRef<ComponentRef<typeof TextInput>>(null);
  const address = usePageParams('rezepte');
  const { params } = address;
  const online = useOnlineOnly();
  const assistant = useAssistant();
  const settings = useSettings();
  const stored = useRecipes();
  const book = useRecipeBook();
  const entries = usePlanHistory();
  const articlesById = useArticlesById();
  const members = useMembers();
  const me = useCurrentMember();
  const today = useToday();
  const list = useRecipeListState();
  const selection = useSelectionItems();
  const selectedIds = useMemo(() => selectedIdsOf(selection, 'recipe'), [selection]);
  const openRecipe = useOpenRecipe();
  const workOut = useWorkOut();
  const preview = useTabPreview();
  // Spec 0197, REQ-001: beside the list only from the split width.
  const { isPhone, split: wide } = useBreakpoint();
  // "Kacheln" or "Liste", chosen on this device (spec 0038, REQ-001).
  const listView = useListView('recipes', params.rezept);
  const { selectedId } = listView;
  // Phones show no quick view: the same address opens the recipe's page (AC-003).
  const addressed = params.rezept;
  const replace = address.replace;
  const router = useRouter();
  useEffect(() => {
    if (wide || !addressed) return;
    replace(QUICK_VIEW_CLEARED);
    router.push({ pathname: '/rezept/[id]', params: { id: addressed } }, { withAnchor: true });
  }, [wide, addressed, replace, router]);

  // The window "Neu" with the kind chosen in "+" preselected (spec 0009, AC-001, AC-002); the
  // window stands in the address (`fenster=neu`), the kind only here.
  const [newKind, setNewKind] = useState<RecipeKind>('recipe');
  const newSheet = { open: params.fenster === 'neu', kind: newKind };
  const openNew = (kind: RecipeKind) => {
    openKeyboardNow();
    setNewKind(kind);
    setWebSearch(undefined);
    address.open({ fenster: 'neu' });
  };

  // Spec 0076, REQ-007: what an empty search looks for on the web; a reload does not search again.
  const [webSearch, setWebSearch] = useState<string>();

  const { query, filter, sort } = list;
  // "Zuletzt gekocht" and "Lange nicht gekocht" count what the calendar says was cooked, for a
  // collection also its recipes (spec 0009, E10, AC-031).
  const recipes = useMemo(
    () => withCookingHistory(stored, cookingHistory(entries, book.collectionRecipes, today)),
    [stored, entries, book.collectionRecipes, today],
  );
  const averages = useRatingAverages();
  const shuffle = list.shuffleFor(recipes.map((recipe) => recipe.id));
  const cuisines = useMemo(() => cuisineFacets(recipes), [recipes]);
  const tags = useMemo(() => tagFacets(recipes), [recipes]);
  // Spec 0070, AC-039: filter words in the search; a word being typed does not search as text.
  const words = useMemo(() => recipeFilterWords(cuisines, tags), [cuisines, tags]);
  const searchText = searchTextOf(query, words);
  // "Unfertig (n)" counts the whole household, not the filtered list (spec 0061, REQ-002).
  const unfinished = useMemo(() => unfinishedCount(recipes), [recipes]);
  const results = useMemo(() => {
    const searched = searchRecipes(searchText, recipes, articlesById);
    const filtered = applyRecipeListFilter(searched, filter, {
      me: me.id,
      members,
      articlesById,
      today,
      ...book,
      selectedIds,
      averages,
    });
    return orderRecipeResults(filtered, searchText, sort, shuffle, averages);
  }, [
    searchText,
    recipes,
    articlesById,
    filter,
    me.id,
    members,
    today,
    sort,
    shuffle,
    book,
    selectedIds,
    averages,
  ]);

  // With the switch on, a typed query is searched after a short pause; off, nothing is sent.
  // Without the AI switch in code the stored setting stays on the device but has no effect
  // (spec 0005, AC-046).
  const aiSearch = features.ai && settings.aiSearch;
  // The neighbour view drawn beside a tab swipe sends nothing (spec 0034, REQ-007).
  const { state: ai, runNow: runAi } = useAiSearch(aiSearch && !online.disabled && !preview, query);
  const aiVisible = aiSearch && ai.status !== 'idle' && query.trim() !== '';

  // The chosen side lives in the address, so a reload or a deep link keeps it.
  // Spec 0070, AC-036: an old link to the former tab "Auswahl" opens its window over the recipes.
  const oldSelectionTab = params.ansicht === 'auswahl';
  const replaceAddress = address.replace;
  useEffect(() => {
    if (oldSelectionTab) replaceAddress({ ansicht: undefined, fenster: 'auswahl' });
  }, [oldSelectionTab, replaceAddress]);
  const view: FoodView =
    params.ansicht === 'restaurants'
      ? 'restaurants'
      : params.ansicht === 'aktivitaeten'
        ? 'activities'
        : 'recipes';
  const viewParams = (next: FoodView): FoodParams => ({
    ...FOOD_LIST_CLEARED,
    ...leftView[next],
    ansicht: VIEW_SLUG[next],
    restaurant: undefined,
    aktivitaet: undefined,
    ...QUICK_VIEW_CLEARED,
  });
  const viewPatch = (next: FoodView): FoodParams => {
    leftView[view] = listParams(params);
    return viewParams(next);
  };
  const changeView = (next: FoodView) => address.replace(viewPatch(next));
  // The tabs scroll sideways when narrow; the "Auswahlmodus" stays at their right end (AC-036).
  const switcher = (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
      <View style={{ flex: 1, minWidth: 0 }}>
        <ViewTabs
          label="Rezepte, Restaurants oder Aktivitäten"
          value={view}
          onChange={changeView}
          options={FOOD_VIEWS}
          testID="food-switch"
        />
      </View>
      <SelectionModeButton />
    </View>
  );
  // On phones a sideways swipe changes the view (spec 0029, REQ-003), with the other view beside
  // the content, as it was left (spec 0034, REQ-007). Each view is a page of its own, so quick
  // swipes move along the views beside it and the view changes once it stands still (spec 0034,
  // Nachtrag 04.12.2026).
  const swipe = {
    replaces: true,
    ...tabSwipe(FOOD_VIEWS, view, changeView, (next) => (
      <PagePreview
        page="rezepte"
        params={{
          ...params,
          ...viewParams(next),
          fenster: undefined,
          link: undefined,
          name: undefined,
        }}
      >
        <RecipesScreen />
      </PagePreview>
    )),
  };

  const wordSearch = useFilterWordSearch({
    query,
    words,
    setQuery: list.setQuery,
    onValue: (word, value, rest) =>
      list.setFilter(applyRecipeFilterWord(filter, word, value), rest),
  });
  if (view === 'restaurants') return <RestaurantsPanel switcher={switcher} swipe={swipe} />;
  if (view === 'activities') return <ActivitiesScreen switcher={switcher} swipe={swipe} />;

  const ids = recipes.map((recipe) => recipe.id);
  const header = (
    <ScreenHeader
      title="Erleben"
      // One line like the other tab titles, smaller or cut with large type (spec 0205, A12-04).
      titleOneLine
      right={
        <StartPageActions>
          {/* "+" creates a recipe at once; the window offers "Sammlung" too (spec 0054, REQ-002). */}
          <CreateButton
            label="Rezept anlegen"
            disabled={online.disabled}
            hint={online.hint}
            onPress={() => openNew('recipe')}
            testID="recipe-new"
          />
        </StartPageActions>
      }
    />
  );
  const offlineHint = online.hint ? (
    <Text variant="small" color="warn" testID="recipe-offline-hint">
      {online.hint}
    </Text>
  ) : null;

  const sheets = (
    <NewRecipeSheet
      visible={newSheet.open}
      kind={newSheet.kind}
      webSearch={webSearch}
      onClose={() => address.close({ fenster: undefined })}
      // The window's own entry leaves the history first, or "Zurück" skips the list; the page
      // comes once the window is out of sight (spec 0178, REQ-007, F7-09).
      onCreated={(recipeId) =>
        afterWindowClosed(() => afterSheetLeaves(() => openRecipe(recipeId)))
      }
    />
  );

  // Nothing created yet: no search and no filter row, only other first steps (AC-018; spec 0023,
  // REQ-011: no starter recipes any more); "Rezept anlegen" stands in the head (spec 0054).
  if (recipes.length === 0) {
    return (
      <Screen
        testID="recipes-screen"
        tone="essen"
        header={header}
        tabs={switcher}
        tabSwipe={swipe}
        toolbarSwipes
      >
        {offlineHint ? <View style={{ marginBottom: 12 }}>{offlineHint}</View> : null}
        <EmptyState
          icon="book-open"
          title="Noch keine Rezepte"
          text={`Legt euer erstes Rezept an. Ein Titel reicht; Zutaten, Schritte und Links kommen später dazu.${isPhone ? ' Mit „+“ oben legst du ein Rezept an.' : ''}`}
          testID="recipes-empty"
        >
          <Button
            label="Sammlung anlegen"
            icon="layers"
            variant="secondary"
            disabled={online.disabled}
            hint={online.hint}
            onPress={() => openNew('collection')}
            testID="empty-collection-new"
          />
          {features.ai ? (
            <Button
              label="Beschreiben ✨"
              variant="ghost"
              onPress={() => assistant.open()}
              testID="empty-describe"
            />
          ) : null}
        </EmptyState>
        {sheets}
      </Screen>
    );
  }

  const closeQuick = () => address.replace({ ...QUICK_VIEW_CLEARED, fenster: undefined });
  // A tile opens the recipe's page, which swipes through the list in this order (spec 0034,
  // REQ-008); an entry of the list on wide screens opens beside it (AC-001).
  const openBeside = (recipeId: Id) =>
    address.replace({ ...QUICK_VIEW_CLEARED, rezept: recipeId, fenster: undefined });
  const openFromList = (recipeId: Id) => {
    if (listView.quick) openBeside(recipeId);
    else
      openRecipe(
        recipeId,
        results.map((entry) => entry.id),
      );
  };
  // "Kacheln" close the recipe beside the list (as for restaurants, AC-005).
  const changeListView = (next: ListView) => {
    if (selectedId) closeQuick();
    listView.setView(next);
  };
  const toggleAi = () => settings.update({ aiSearch: !settings.aiSearch });
  const filterCount = activeFilterCount(filter);
  const sortLabel = recipeSortShortLabel(sort);
  const toolbar = (
    <FilterBar
      chipArrows={CHIP_ARROWS}
      search={wordSearch.wrap(
        <TextField
          round
          inputRef={searchInput}
          value={query}
          {...wordSearch.fieldProps}
          placeholder={aiSearch ? 'Was möchtet ihr essen?' : 'Rezepte suchen …'}
          accessibilityLabel="Rezepte suchen"
          returnKeyType="search"
          // Spec 0168, AC-010: a question in words is corrected, a search word is not.
          autoCorrect={aiSearch}
          onSubmitEditing={() => {
            if (aiSearch) runAi([]);
          }}
          left={<Icon name="search" size={19} color="muted" />}
          right={
            aiSearch ? (
              <IconButton
                icon="sparkles"
                label="Mit KI suchen"
                variant="filled"
                size={40}
                disabled={online.disabled || !query.trim()}
                onPress={() => runAi([])}
                testID="ai-search-run"
              />
            ) : query ? (
              <FieldClearButton
                label="Suche leeren"
                onClear={() => list.setQuery('')}
                inputRef={searchInput}
                testID="recipe-search-clear"
              />
            ) : undefined
          }
          testID="recipe-search"
        />,
      )}
      filterLabel={filterButtonLabel(filterCount)}
      activeCount={filterCount}
      sort={
        <Menu
          label={sortLabel}
          accessibilityLabel={`Sortierung: ${sortLabel}`}
          icon="arrow-up-down"
          value={sort}
          onChange={(next) => list.setSort(next, ids)}
          options={[...RECIPE_SORTS]}
          testID="recipe-sort"
        />
      }
      chips={
        <>
          {sort === 'random' ? (
            <Chip
              label="Neu mischen"
              icon="refresh-cw"
              onPress={() => list.reshuffle(ids)}
              testID="recipe-reshuffle"
            />
          ) : null}
          {activeFilterChips(filter, cuisines, tags).map((chip) => (
            <Chip
              key={`${chip.kind}-${chip.value}`}
              label={chip.label}
              selected
              removable
              accessibilityLabel={`${chip.label} entfernen`}
              onPress={() => list.setFilter(removeFilterChip(filter, chip))}
              testID={`recipe-chip-${chip.kind}-${chip.value}`}
            />
          ))}
          {shownQuickFilters(filter, unfinished).map((chip) => (
            <Chip
              key={chip.value}
              label={chip.label}
              icon={QUICK_CHIP_ICONS[chip.value]}
              selected={isQuickFilterActive(filter, chip.value)}
              onPress={() => list.setFilter(toggleQuickFilter(filter, chip.value))}
              testID={`recipe-quick-${chip.value}`}
            />
          ))}
          {features.ai ? <AiToggle on={settings.aiSearch} onToggle={toggleAi} /> : null}
        </>
      }
      panelTitle="Filter"
      help={<FilterWordHelp words={words} />}
      panel={
        <RecipeFilterPanel
          filter={filter}
          onChange={list.setFilter}
          cuisines={cuisines}
          tags={tags}
          unfinished={unfinished}
        />
      }
      resetLabel="Zurücksetzen"
      onReset={() => list.setFilter(EMPTY_RECIPE_LIST_FILTER)}
      applyLabel={recipeShowLabel(results)}
      collapseLabel="Einklappen"
      trailing={
        <ListViewSwitch value={listView.view} onChange={changeListView} testID="recipe-view" />
      }
      testID="recipe-filters"
    />
  );

  const aiPart =
    aiVisible && ai.status === 'done' ? (
      <View testID="ai-search-results">
        <AiSearchPanel
          result={ai.result}
          disabledChips={ai.disabledChips}
          onRemoveChip={(chipId) => runAi([...ai.disabledChips, chipId])}
          onAgain={() => runAi(ai.disabledChips)}
          onOpen={openRecipe}
        />
      </View>
    ) : aiVisible && ai.status === 'error' ? (
      <Stack gap={8} style={{ marginBottom: 16 }}>
        <Notice icon="circle-alert" text={ai.message} testID="ai-search-error" />
        <Button
          label="Nochmal suchen"
          icon="refresh-cw"
          variant="ghost"
          size="sm"
          onPress={() => runAi(ai.disabledChips)}
          testID="ai-search-retry"
        />
      </Stack>
    ) : aiVisible ? (
      <View style={{ marginBottom: 16 }}>
        <TypingIndicator label="Die KI sucht …" testID="ai-search-loading" />
      </View>
    ) : null;

  // Spec 0061, AC-009 (changed 27.11.): "Unfertig" on with nothing left is a plain empty filter.
  const empty = (
    <EmptyState
      icon={query.trim() ? 'search' : 'list-filter'}
      title={recipeEmptyLabel(query)}
      text={query.trim() ? 'Probiere ein anderes Wort.' : undefined}
      testID="recipes-no-results"
    >
      <SearchWebButton
        text={searchText}
        onPress={(text) => {
          setNewKind('recipe');
          setWebSearch(text);
          address.open({ fenster: 'neu' });
        }}
      />
      {filterCount > 0 ? (
        <Button
          label="Filter zurücksetzen"
          variant="secondary"
          onPress={() => list.setFilter(EMPTY_RECIPE_LIST_FILTER)}
          testID="recipes-reset-filters"
        />
      ) : null}
    </EmptyState>
  );

  const tiles = listView.view === 'tiles';
  const split = selectedId !== undefined;
  const layout = tiles ? (split ? 'tiles-column' : 'tiles') : split ? 'column' : 'grid';
  const recipeList = (
    <InfiniteList<Recipe>
      // A new round (filter, sort, mixing) starts at the top; its place is kept per round.
      // Tiles, the grid of entries and the narrow column keep separate places.
      key={`${layout}-${list.round}`}
      restoreKey={layout === 'tiles' ? `recipes-${list.round}` : `recipes-${layout}-${list.round}`}
      revealKey={selectedId}
      data={aiVisible ? [] : results}
      keyExtractor={(recipe) => recipe.id}
      renderItem={(recipe) =>
        tiles ? (
          <RecipeTile
            recipe={recipe}
            articlesById={articlesById}
            selected={split ? recipe.id === selectedId : undefined}
            onOpenBeside={listView.tileOpensBeside ? () => openBeside(recipe.id) : undefined}
            onOpen={openFromList}
          />
        ) : (
          // The grid spaces its rows itself; the plain column needs the gap per entry.
          <View style={split ? { marginBottom: 12 } : { flexGrow: 1 }}>
            <RecipeRow
              recipe={recipe}
              articlesById={articlesById}
              selected={recipe.id === selectedId}
              onOpen={openFromList}
            />
          </View>
        )
      }
      {...(tiles ? listView.tileGrid : { minColumnWidth: split ? undefined : ROW_MIN_WIDTH })}
      ListHeaderComponent={
        <View style={{ gap: 6, marginBottom: 12 }}>
          {offlineHint}
          {aiVisible ? (
            <Text variant="small" color="muted" testID="recipe-count">
              KI-Suche
            </Text>
          ) : filter.unfinished && results[0] ? (
            // Spec 0061, REQ-003: the counter and the way through the list, from its first entry.
            <Row gap={12} wrap>
              <Text variant="small" color="muted" testID="recipe-count">
                {unfinishedListLabel(results.length)}
              </Text>
              <Button
                label="Ausarbeiten"
                icon="sparkles"
                size="sm"
                onPress={() => {
                  const first = results[0];
                  if (first) workOut(first.id, { order: results.map((recipe) => recipe.id) });
                }}
                testID="recipe-work-out"
              />
            </Row>
          ) : results.length > 0 ? (
            <Text variant="small" color="muted" testID="recipe-count">
              {recipeListCountLabel(results)}
            </Text>
          ) : null}
          {aiPart}
        </View>
      }
      ListEmptyComponent={aiVisible ? undefined : empty}
      testID="recipe-list"
    />
  );

  return (
    <Screen
      testID="recipes-screen"
      tone="essen"
      header={header}
      tabs={switcher}
      tabSwipe={swipe}
      toolbarSwipes
      toolbar={toolbar}
      scroll={false}
      clearFab={false}
      style={{ flex: 1, paddingTop: 0, paddingBottom: 0 }}
    >
      {split ? (
        <ListDetail
          detailKey={selectedId}
          onClose={closeQuick}
          list={recipeList}
          detail={
            <RecipeDetail
              key={selectedId}
              recipeId={selectedId}
              onBack={closeQuick}
              backLabel="Essen"
              quick
            />
          }
          placeholder={{ icon: 'book-open', title: 'Wähl ein Rezept aus' }}
          listWidth={listView.columnWidth}
          testID="recipes-split"
        />
      ) : (
        recipeList
      )}
      {sheets}
    </Screen>
  );
}

/** The explicit switch for the AI search; stored on the device and stays on (F11, AC-042). */
function AiToggle(props: { on: boolean; onToggle: () => void }) {
  return (
    <Pressable
      testID="ai-search-toggle"
      role="switch"
      aria-label="KI-Suche"
      aria-checked={props.on}
      onPress={props.onToggle}
      hitSlop={4}
      style={{ minHeight: 50, justifyContent: 'center' }}
    >
      <Chip label={props.on ? 'KI-Suche an' : 'KI-Suche'} icon="sparkles" selected={props.on} />
    </Pressable>
  );
}
