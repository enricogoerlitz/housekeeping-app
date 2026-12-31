import {
  useCurrentMember,
  useRestaurants,
  useToday,
  useSelectionItems,
  useRatingAverages,
} from '@housekeeping/api';
import {
  applyRestaurantListFilter,
  cuisineFacets,
  tagFacets,
  EMPTY_RESTAURANT_LIST_FILTER,
  filterButtonLabel,
  removeRestaurantFilterChip,
  RESTAURANT_SORTS,
  restaurantCountLabel,
  restaurantEmptyLabel,
  restaurantFilterChips,
  restaurantFilterCount,
  restaurantMatches,
  restaurantShowLabel,
  restaurantVisits,
  sortRestaurantList,
  toggleRestaurantFavorites,
  toggleRestaurantSelection,
  restaurantFilterWords,
  applyRestaurantFilterWord,
  searchTextOf,
  selectedIdsOf,
  quickViewOrigin,
  type Id,
  type Restaurant,
  type RestaurantListSort,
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
  InfiniteList,
  ListDetail,
  Menu,
  Screen,
  ScreenHeader,
  Text,
  TextField,
  useBreakpoint,
  type TabSwipe,
  openKeyboardNow,
} from '@housekeeping/ui';
import { useRouter } from 'expo-router';
import { type ComponentRef, type ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import { View, type TextInput } from 'react-native';

import { rememberBrowseOrder } from '@/lib/browse-order';
import { afterWindowClosed, useOriginBack, usePageParams } from '@/lib/url-state';
import { usePlanHistory } from '@/features/meal-plan/series-entries';
import { FilterWordHelp, useFilterWordSearch } from '@/features/shell/filter-word-search';
import { StartPageActions } from '@/features/shell/profile-button';
import { useOnlineOnly } from '@/features/shell/offline';
import { ListViewSwitch, useListView } from '@/features/shell/list-view';
import { SearchWebButton } from '@/features/web-search/search-web-button';
import { CHIP_ARROWS } from '@/features/shell/chip-arrows';

import { AddRestaurantSheet, type AddRestaurantSheetProps } from './add-restaurant-sheet';
import { lastVisitLabel } from './labels';
import { RestaurantDetail } from './restaurant-detail';
import { RestaurantCard, RestaurantTile } from './restaurant-entry';
import { RestaurantFilterPanel } from './restaurant-filter-panel';
import { useRestaurantListState } from './restaurant-list-state';

/** Restaurant cards in the grid: at least this wide (one column on phones, three at 1440 px). */
const CARD_MIN_WIDTH = 320;

type SheetRequest = Pick<
  AddRestaurantSheetProps,
  'initialText' | 'initialName' | 'focus' | 'searchNow'
>;

/** "↕ Zuletzt ▾": the short text for "Zuletzt besucht", else the menu text (T2, decision 6). */
function sortShortLabel(sort: RestaurantListSort): string {
  if (sort === 'lastVisit') return 'Zuletzt';
  return RESTAURANT_SORTS.find((entry) => entry.value === sort)?.label ?? '';
}

/**
 * "Essen → Restaurants" (spec 0008, REQ-005): the same search and filter row as for recipes,
 * with Favoriten, Küche, Preisniveau and the household average, the sort menu incl. "Zufall", and an
 * endless list; on wide screens list and detail side by side (spec 0002). Search, filters, sort
 * and the random order stay while the app runs (E14).
 */
export function RestaurantsPanel(props: { switcher: ReactNode; swipe: TabSwipe }) {
  const searchInput = useRef<ComponentRef<typeof TextInput>>(null);
  const router = useRouter();
  const address = usePageParams('rezepte');
  const { params } = address;
  // Spec 0197, REQ-001: beside the list only from the split width.
  const { isPhone, split: wide } = useBreakpoint();
  const online = useOnlineOnly();
  const restaurants = useRestaurants();
  const entries = usePlanHistory();
  const today = useToday();
  const me = useCurrentMember();
  const list = useRestaurantListState();
  // "Kacheln" open the restaurant's page, "Liste" beside the list on wide screens (spec 0038).
  const listView = useListView('restaurants', params.restaurant);

  // Where "Restaurant hinzufügen" puts the cursor: a new restaurant starts with its name; only
  // "Link einfügen" in the empty state starts with the link. The window stands in the address.
  const [focus, setFocus] = useState<SheetRequest['focus']>('name');
  // Spec 0076, REQ-007: what an empty search looks for on the web; a reload does not search again.
  const [webSearch, setWebSearch] = useState<string>();

  // On wide screens the chosen restaurant stands in the address and replaces the entry (spec 0019,
  // REQ-014, AC-043); on phones the same address opens its page, with the list underneath (AC-044).
  const { selectedId } = listView;
  // Opened from another section ("Öffnen" in the calendar): "‹ Kalender" and ✕ lead back there,
  // as for activities (spec 0035, REQ-002).
  const origin = useOriginBack(params.von, 'essen');
  const fromOther = selectedId !== undefined && quickViewOrigin(params.von, 'essen') !== undefined;
  const closeDetail = () =>
    fromOther ? origin.back() : address.replace({ restaurant: undefined, fenster: undefined });
  const addressed = params.restaurant;
  const replace = address.replace;
  useEffect(() => {
    if (wide || !addressed) return;
    replace({ restaurant: undefined });
    router.push({ pathname: '/restaurant/[id]', params: { id: addressed } }, { withAnchor: true });
  }, [wide, addressed, replace, router]);
  // "+ → Restaurant", the empty state and the share target open the window through the address,
  // so a reload keeps it open (spec 0002, AC-008); a shared link fills it.
  const shared = params.link !== undefined || params.name !== undefined;
  const sheetRequest: SheetRequest | undefined =
    params.fenster === 'neu-restaurant'
      ? webSearch !== undefined
        ? { initialName: webSearch, searchNow: true }
        : { initialText: params.link, initialName: params.name, focus: shared ? 'name' : focus }
      : undefined;
  const setSheet = (request: { focus: SheetRequest['focus'] }) => {
    openKeyboardNow();
    setFocus(request.focus);
    setWebSearch(undefined);
    address.open({ fenster: 'neu-restaurant' });
  };

  const openBeside = (restaurantId: Id) => address.replace({ restaurant: restaurantId });
  const open = (restaurantId: Id) => {
    if (listView.quick) openBeside(restaurantId);
    else router.push({ pathname: '/restaurant/[id]', params: { id: restaurantId } });
  };
  // The window closes first (back one entry); the restaurant opens after that, not under it, and
  // only once the window is out of sight (spec 0178, REQ-007, F7-09).
  const openFromSheet = (restaurantId: Id) =>
    afterWindowClosed(() => afterSheetLeaves(() => open(restaurantId)));
  const closeSheet = () => address.close({ fenster: undefined, link: undefined, name: undefined });

  const { query, filter, sort } = list;
  const selection = useSelectionItems();
  const selectedIds = useMemo(() => selectedIdsOf(selection, 'restaurant'), [selection]);
  const shuffle = list.shuffleFor(restaurants.map((restaurant) => restaurant.id));
  const cuisines = useMemo(() => cuisineFacets(restaurants), [restaurants]);
  const tags = useMemo(() => tagFacets(restaurants), [restaurants]);
  // Spec 0070, AC-039: filter words in the search; a word being typed does not search as text.
  const words = useMemo(() => restaurantFilterWords(cuisines, tags), [cuisines, tags]);
  const searchText = searchTextOf(query, words);
  const wordSearch = useFilterWordSearch({
    query,
    words,
    setQuery: list.setQuery,
    onValue: (word, value, rest) =>
      list.setFilter(applyRestaurantFilterWord(filter, word, value), rest),
  });
  const visitsById = useMemo(
    () =>
      new Map(
        restaurants.map((restaurant) => [
          restaurant.id,
          restaurantVisits(restaurant.id, entries, today),
        ]),
      ),
    [restaurants, entries, today],
  );
  const averages = useRatingAverages();
  const results = useMemo(() => {
    const searched = restaurants.filter((restaurant) => restaurantMatches(searchText, restaurant));
    const filtered = applyRestaurantListFilter(searched, filter, me.id, selectedIds, averages);
    return sortRestaurantList(filtered, sort, { averages, entries, today, shuffle });
  }, [
    searchText,
    restaurants,
    filter,
    me.id,
    sort,
    entries,
    today,
    shuffle,
    selectedIds,
    averages,
  ]);

  // From the list: the restaurant's page swipes through it in this order (spec 0034, REQ-008).
  const openFromList = (restaurantId: Id) => {
    rememberBrowseOrder(
      'restaurants',
      results.map((restaurant) => restaurant.id),
    );
    open(restaurantId);
  };

  // On "Restaurants" the "+" creates a restaurant at once (spec 0054, REQ-002).
  const header = (
    <ScreenHeader
      title="Erleben"
      backLabel={fromOther ? origin.label : undefined}
      onBack={fromOther ? origin.back : undefined}
      right={
        <StartPageActions>
          <CreateButton
            label="Restaurant anlegen"
            disabled={online.disabled}
            hint={online.hint}
            onPress={() => setSheet({ focus: 'name' })}
            testID="restaurant-new"
          />
        </StartPageActions>
      }
    />
  );
  const offlineHint = online.hint ? (
    <Text variant="small" color="warn" testID="restaurant-offline-hint">
      {online.hint}
    </Text>
  ) : null;

  const sheets = sheetRequest ? (
    <AddRestaurantSheet
      key={`${sheetRequest.initialText ?? ''}|${sheetRequest.initialName ?? ''}`}
      {...sheetRequest}
      onClose={closeSheet}
      onCreated={openFromSheet}
      onOpenExisting={openFromSheet}
    />
  ) : null;

  // Nothing created yet: no search and no filter row (AC-018). By hand: the head's "Restaurant
  // anlegen" (spec 0054); the middle keeps the link.
  if (restaurants.length === 0) {
    return (
      <Screen
        testID="restaurants-screen"
        tone="essen"
        header={header}
        tabs={props.switcher}
        tabSwipe={props.swipe}
        toolbarSwipes
      >
        {offlineHint ? <View style={{ marginBottom: 12 }}>{offlineHint}</View> : null}
        <EmptyState
          icon="utensils"
          title="Noch keine Restaurants"
          text={`Tipp: In Google Maps oder Apple Karten bei einem Ort auf „Teilen“ tippen und den Link hier einfügen.${isPhone ? ' Mit „+“ oben legst du ein Restaurant von Hand an.' : ''}`}
          testID="restaurants-empty"
        >
          <Button
            label="Link einfügen"
            icon="link"
            variant="secondary"
            disabled={online.disabled}
            hint={online.hint}
            onPress={() => setSheet({ focus: 'link' })}
            testID="restaurant-empty-link"
          />
        </EmptyState>
        {sheets}
      </Screen>
    );
  }

  const ids = restaurants.map((restaurant) => restaurant.id);
  // Spec 0038, AC-005: "Kacheln" close the restaurant beside the list; the tiles fill the width.
  const changeView = (next: typeof listView.view) => {
    if (selectedId) address.replace({ restaurant: undefined, fenster: undefined });
    listView.setView(next);
  };
  const filterCount = restaurantFilterCount(filter);
  const sortLabel = sortShortLabel(sort);
  const toolbar = (
    <FilterBar
      chipArrows={CHIP_ARROWS}
      search={wordSearch.wrap(
        <TextField
          round
          inputRef={searchInput}
          value={query}
          {...wordSearch.fieldProps}
          placeholder="Restaurants suchen …"
          accessibilityLabel="Restaurants suchen"
          returnKeyType="search"
          left={<Icon name="search" size={19} color="muted" />}
          right={
            query ? (
              <FieldClearButton
                label="Suche leeren"
                onClear={() => list.setQuery('')}
                inputRef={searchInput}
                testID="restaurant-search-clear"
              />
            ) : undefined
          }
          testID="restaurant-search"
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
          options={[...RESTAURANT_SORTS]}
          testID="restaurant-sort"
        />
      }
      chips={
        <>
          {sort === 'random' ? (
            <Chip
              label="Neu mischen"
              icon="refresh-cw"
              onPress={() => list.reshuffle(ids)}
              testID="restaurant-reshuffle"
            />
          ) : null}
          {restaurantFilterChips(filter, cuisines, tags).map((chip) => (
            <Chip
              key={`${chip.kind}-${chip.value}`}
              label={chip.label}
              selected
              removable
              accessibilityLabel={`${chip.label} entfernen`}
              onPress={() => list.setFilter(removeRestaurantFilterChip(filter, chip))}
              testID={`restaurant-chip-${chip.kind}-${String(chip.value).replace('.', '-')}`}
            />
          ))}
          <Chip
            label="Favoriten"
            icon="heart"
            selected={filter.favorites}
            onPress={() => list.setFilter(toggleRestaurantFavorites(filter))}
            testID="restaurant-quick-favorites"
          />
          <Chip
            label="In der Auswahl"
            icon="circle-check"
            selected={filter.selection}
            onPress={() => list.setFilter(toggleRestaurantSelection(filter))}
            testID="restaurant-quick-selection"
          />
        </>
      }
      panelTitle="Filter"
      help={<FilterWordHelp words={words} />}
      panel={
        <RestaurantFilterPanel
          filter={filter}
          onChange={list.setFilter}
          cuisines={cuisines}
          tags={tags}
        />
      }
      resetLabel="Zurücksetzen"
      onReset={() => list.setFilter(EMPTY_RESTAURANT_LIST_FILTER)}
      applyLabel={restaurantShowLabel(results.length)}
      collapseLabel="Einklappen"
      trailing={
        <ListViewSwitch value={listView.view} onChange={changeView} testID="restaurant-view" />
      }
      testID="restaurant-filters"
    />
  );

  const empty = (
    <EmptyState
      icon={query.trim() ? 'search' : 'list-filter'}
      title={restaurantEmptyLabel(query, filter)}
      text={query.trim() && filterCount === 0 ? 'Probiere ein anderes Wort.' : undefined}
      testID="restaurants-no-results"
    >
      <SearchWebButton
        text={searchText}
        onPress={(text) => {
          setWebSearch(text);
          address.open({ fenster: 'neu-restaurant' });
        }}
      />
      {filterCount > 0 ? (
        <Button
          // Spec 0180, REQ-013 (S8-17): only "Favoriten" hides it: all restaurants again.
          label={filterCount === 1 && filter.favorites ? 'Alle zeigen' : 'Filter zurücksetzen'}
          variant="secondary"
          onPress={() => list.setFilter(EMPTY_RESTAURANT_LIST_FILTER)}
          testID="restaurants-reset-filters"
        />
      ) : null}
    </EmptyState>
  );

  const split = selectedId !== undefined;
  const tiles = listView.view === 'tiles';
  const layout = tiles ? (split ? 'tiles-column' : 'tiles') : split ? 'column' : 'grid';
  const restaurantList = (
    <InfiniteList<Restaurant>
      // A new round (filter, sort, mixing) starts at the top; its place is kept per round. The
      // tiles, the grid and the narrow list column keep separate places.
      key={`${layout}-${list.round}`}
      restoreKey={`restaurants-${layout}-${list.round}`}
      revealKey={selectedId}
      data={results}
      keyExtractor={(restaurant) => restaurant.id}
      renderItem={(restaurant) =>
        tiles ? (
          <RestaurantTile
            restaurant={restaurant}
            average={averages.get(restaurant.id)}
            isFavorite={restaurant.favoriteOf.includes(me.id)}
            lastVisit={lastVisitLabel(visitsById.get(restaurant.id)?.daysSince)}
            selected={split ? restaurant.id === selectedId : undefined}
            onOpenBeside={listView.tileOpensBeside ? () => openBeside(restaurant.id) : undefined}
            onPress={() => openFromList(restaurant.id)}
          />
        ) : (
          // The grid spaces its rows itself; the plain column needs the gap per card.
          <View style={split ? { marginBottom: 12 } : { flexGrow: 1 }}>
            <RestaurantCard
              restaurant={restaurant}
              average={averages.get(restaurant.id)}
              isFavorite={restaurant.favoriteOf.includes(me.id)}
              lastVisit={lastVisitLabel(visitsById.get(restaurant.id)?.daysSince)}
              selected={restaurant.id === selectedId}
              onPress={() => openFromList(restaurant.id)}
            />
          </View>
        )
      }
      {...(tiles ? listView.tileGrid : { minColumnWidth: split ? undefined : CARD_MIN_WIDTH })}
      ListHeaderComponent={
        <View style={{ gap: 6, marginBottom: 12 }}>
          {offlineHint}
          {results.length > 0 ? (
            <Text variant="small" color="muted" testID="restaurant-count">
              {restaurantCountLabel(results.length)}
            </Text>
          ) : null}
        </View>
      }
      ListEmptyComponent={empty}
      testID="restaurant-list"
    />
  );

  return (
    <Screen
      testID="restaurants-screen"
      tone="essen"
      header={header}
      tabs={props.switcher}
      tabSwipe={props.swipe}
      toolbarSwipes
      toolbar={toolbar}
      scroll={false}
      clearFab={false}
      style={{ flex: 1, paddingTop: 0, paddingBottom: 0 }}
    >
      {split ? (
        <ListDetail
          detailKey={selectedId}
          // Opened from another section, Back already leads there.
          onClose={fromOther ? undefined : closeDetail}
          list={restaurantList}
          detail={
            <RestaurantDetail
              restaurantId={selectedId}
              onClose={closeDetail}
              window={
                params.fenster === 'bearbeiten' || params.fenster === 'einplanen'
                  ? params.fenster
                  : undefined
              }
              onWindow={(window) =>
                window ? address.open({ fenster: window }) : address.close({ fenster: undefined })
              }
              // Spec 0024, REQ-010: after "Löschen" the grid, with search and filter.
              onDeleted={() => address.replace({ restaurant: undefined, fenster: undefined })}
              onOpen={open}
            />
          }
          placeholder={{ icon: 'utensils', title: 'Wähl ein Restaurant aus' }}
          listWidth={listView.columnWidth}
          testID="restaurants-split"
        />
      ) : (
        restaurantList
      )}
      {sheets}
    </Screen>
  );
}
