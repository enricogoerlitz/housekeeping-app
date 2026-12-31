import {
  useActivities,
  useActivityKinds,
  useSelectionItems,
  useCurrentMember,
  useToday,
  useRatingAverages,
  useHousehold,
} from '@housekeeping/api';
import {
  ACTIVITY_SORTS,
  activityEmptyState,
  activityFilterChips,
  activityFilterWords,
  applyActivityFilterWord,
  searchTextOf,
  activityFilterCount,
  activityMatches,
  EMPTY_ACTIVITY_LIST_FILTER,
  filterActivities,
  filterButtonLabel,
  removeActivityFilterChip,
  quickViewOrigin,
  selectedIdsOf,
  countRememberFilters,
  filterRemembered,
  leavesActivityList,
  REMEMBER_FILTERS,
  sortActivities,
  type RememberFilter,
  visitsOf,
  type ActivitySort,
  type Id,
  type Visits,
} from '@housekeeping/core';
import {
  afterSheetLeaves,
  Button,
  CreateButton,
  Chip,
  columnsFor,
  EmptyState,
  FilterBar,
  useListDragDismiss,
  useRevealOnShow,
  Icon,
  ListDetail,
  Menu,
  Row,
  Screen,
  ScreenHeader,
  Text,
  TextField,
  useBreakpoint,
  FieldClearButton,
  openKeyboardNow,
  type TabSwipe,
} from '@housekeeping/ui';
import { useIsFocused, usePathname, useRouter } from 'expo-router';
import { type ComponentRef, type ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import { View, type TextInput } from 'react-native';

import { usePlanHistory } from '@/features/meal-plan/series-entries';
import { PlanPlaceSheet } from '@/features/meal-plan/plan-place-sheet';
import { ListViewSwitch, useListView } from '@/features/shell/list-view';
import { useOnlineOnly } from '@/features/shell/offline';
import { ScrollColumn } from '@/features/shell/scroll-column';
import { StartPageActions } from '@/features/shell/profile-button';
import { SearchWebButton } from '@/features/web-search/search-web-button';
import { afterWindowClosed, useOriginBack, usePageParams } from '@/lib/url-state';

import { FilterWordHelp, useFilterWordSearch } from '@/features/shell/filter-word-search';
import { rememberBrowseOrder } from '@/lib/browse-order';
import { CHIP_ARROWS } from '@/features/shell/chip-arrows';

import { ActivityDetail } from './activity-detail';
import { ActivityCard, ActivityTile } from './activity-entry';
import { ActivityFilterPanel } from './activity-filter-panel';
import { ActivityFormSheet } from './activity-form';
import { ActivityKindsSheet } from './activity-kinds-sheet';
import { useActivityListState } from './activity-list-state';

/** "↕ Zuletzt ▾": the short text for "Zuletzt besucht", as for restaurants. */
function sortShortLabel(sort: ActivitySort): string {
  if (sort === 'recent') return 'Zuletzt';
  return ACTIVITY_SORTS.find((entry) => entry.value === sort)?.label ?? '';
}

const rememberLabel = (filter: RememberFilter, counts: Record<RememberFilter, number>) =>
  `${REMEMBER_FILTERS.find((entry) => entry.value === filter)?.label ?? ''} (${counts[filter]})`;

/** Space between the cards and tiles, across and down. */
const GAP = 12;
/** List entries on desktops: at least this wide, like recipes and restaurants. */
const CARD_MIN_WIDTH = 320;

/**
 * "Aktivitäten" as its own page under "Verwalten" (spec 0024, REQ-008, REQ-009; spec 0004,
 * AC-004, AC-005): search, favourites, sort. On phones an activity opens as its own page; from
 * 700 px the grid of cards, and with a chosen activity the list on the left (chosen one
 * highlighted) and the activity on the right with ✕ back to the grid.
 */
/**
 * The view "Aktivitäten" of "Erleben" (spec 0070, REQ-001; before under "Verwalten", spec 0024):
 * the tabs and their swipe come from "Erleben".
 */
export function ActivitiesScreen(props: { switcher: ReactNode; swipe: TabSwipe }) {
  const searchInput = useRef<ComponentRef<typeof TextInput>>(null);
  // Spec 0197, REQ-001: beside the list only from the split width.
  const { isPhone, split: wide, bp } = useBreakpoint();
  const router = useRouter();
  const online = useOnlineOnly();
  const activities = useActivities();
  const entries = usePlanHistory();
  const today = useToday();
  const me = useCurrentMember();
  // Search, favourites, sort and "Neue Aktivität" stand in the address (spec 0019, REQ-011), the
  // address of "Erleben" (spec 0070).
  const address = usePageParams('rezepte');
  const { params } = address;
  const focused = useIsFocused();
  // "Kacheln" open the activity's page, "Liste" beside the list on wide screens (spec 0038).
  const listView = useListView('activities', params.aktivitaet);
  const tiles = listView.view === 'tiles';
  const [listWidth, setListWidth] = useState(0);
  // The entry opened beside the list stays in view when the list becomes a column, and again when
  // it fills the width (spec 0076, AC-007); choosing another one does not move it.
  const [lastOpen, setLastOpen] = useState<Id>();
  const revealed = useRevealOnShow(lastOpen && `${listWidth}`);
  // "Gemerkt", "Alle", "Nicht gemerkt" (spec 0041, REQ-004): never in the address, and back to
  // "Gemerkt" whenever the list is left (AC-013) — not when an activity opens above it.
  const [remember, setRemember] = useState<RememberFilter>('remembered');
  const pathname = usePathname();
  const left = !focused && leavesActivityList(pathname);
  const [wasLeft, setWasLeft] = useState(left);
  if (left !== wasLeft) {
    setWasLeft(left);
    if (left) setRemember('remembered');
  }

  // Search, filter and sort as for restaurants (spec 0070, REQ-009); without a sort in the address
  // the one chosen last on this device applies (spec 0036, REQ-002).
  const list = useActivityListState();
  const { query, filter, sort } = list;
  const selection = useSelectionItems();
  const selectedIds = useMemo(() => selectedIdsOf(selection, 'activity'), [selection]);
  const kinds = useActivityKinds();
  // Spec 0070, AC-010: dragging the list puts the keyboard of the search away, as in recipes.
  const dragDismiss = useListDragDismiss();
  // Spec 0070, AC-039: filter words in the search; a word being typed does not search as text.
  const words = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const activity of activities) {
      const key = activity.kindId ?? 'none';
      counts[key] = (counts[key] ?? 0) + 1;
    }
    return activityFilterWords(kinds, counts);
  }, [kinds, activities]);
  const searchText = searchTextOf(query, words);
  const wordSearch = useFilterWordSearch({
    query,
    words,
    setQuery: list.setQuery,
    onValue: (word, value, rest) =>
      list.setFilter(applyActivityFilterWord(filter, word, value), rest),
  });
  const creating = params.fenster === 'neu-aktivitaet' && focused;
  const kindsOpen = params.fenster === 'arten' && focused;
  // Spec 0076, REQ-007: what an empty search looks for on the web; a reload does not search again.
  const [webSearch, setWebSearch] = useState<string>();
  // Spec 0237, REQ-005: the activity just created with "Anlegen und einplanen".
  const [planning, setPlanning] = useState<{ id: Id; name: string }>();
  const hasSlot = useHousehold().mealSlots.length > 0;
  const setQuery = list.setQuery;
  const setCreating = (open: boolean) =>
    open ? address.open({ fenster: 'neu-aktivitaet' }) : address.close({ fenster: undefined });

  // On wide screens the chosen activity stands in the address and replaces the entry (spec 0019,
  // REQ-014); on phones the same address opens its page, with the list underneath.
  const { selectedId } = listView;
  if (selectedId !== undefined && selectedId !== lastOpen) setLastOpen(selectedId);
  const addressed = params.aktivitaet;
  const replace = address.replace;
  useEffect(() => {
    if (wide || !addressed) return;
    replace({ aktivitaet: undefined });
    router.push({ pathname: '/aktivitaet/[id]', params: { id: addressed } }, { withAnchor: true });
  }, [wide, addressed, replace, router]);
  const openBeside = (activityId: Id) =>
    address.replace({ fenster: undefined, aktivitaet: activityId });
  // From a new activity on to it: the window leaves the address first.
  const open = (activityId: Id) => {
    // From the list: the activity's page swipes through it in this order (spec 0070, AC-040).
    rememberBrowseOrder(
      'activities',
      results.map((activity) => activity.id),
    );
    if (listView.quick) openBeside(activityId);
    else {
      address.replace({ fenster: undefined });
      router.push({ pathname: '/aktivitaet/[id]', params: { id: activityId } });
    }
  };
  // Opened from another section ("Öffnen" in the calendar): "‹ Kalender" and ✕ lead back there, as
  // for restaurants (spec 0035, REQ-002; spec 0057, AC-017).
  const origin = useOriginBack(params.von, 'essen');
  const fromOther = selectedId !== undefined && quickViewOrigin(params.von, 'essen') !== undefined;
  const closeBeside = () => address.replace({ aktivitaet: undefined, fenster: undefined });
  const closeDetail = fromOther ? origin.back : closeBeside;
  // Spec 0038, AC-005: "Kacheln" close the activity beside the list; the tiles fill the width.
  const changeView = (next: typeof listView.view) => {
    if (selectedId) closeBeside();
    listView.setView(next);
  };

  const visitsById = new Map<Id, Visits>(
    activities.map((activity) => [activity.id, visitsOf('activity', activity.id, entries, today)]),
  );
  const averages = useRatingAverages();
  // The counts in the "Merken" menu follow search and filter (spec 0041, AC-016).
  const searched = filterActivities(
    activities.filter((activity) => activityMatches(searchText, activity)),
    filter,
    me.id,
    selectedIds,
    averages,
  );
  const rememberCounts = countRememberFilters(searched);
  const ids = activities.map((activity) => activity.id);
  const shuffle = list.shuffleFor(ids);
  const results = sortActivities(filterRemembered(searched, remember), sort, {
    averages,
    entries,
    today,
    shuffle,
  });
  const filterCount = activityFilterCount(filter);

  // The window's name field gets the keyboard with the tap (spec 0033, REQ-006).
  const startCreating = () => {
    setWebSearch(undefined);
    openKeyboardNow();
    setCreating(true);
  };
  const empty = activities.length === 0;
  const addButton = (
    <CreateButton
      label="Aktivität anlegen"
      disabled={online.disabled}
      hint={online.hint}
      onPress={startCreating}
      testID="activity-add"
    />
  );
  const header = (
    <ScreenHeader
      title="Erleben"
      backLabel={fromOther ? origin.label : undefined}
      onBack={fromOther ? origin.back : undefined}
      right={
        <Row gap={8}>
          <StartPageActions>{addButton}</StartPageActions>
        </Row>
      }
      testID="activities-title"
    />
  );
  const offlineHint = online.hint ? (
    <Text variant="small" color="warn" testID="activity-offline-hint" style={{ marginBottom: 12 }}>
      {online.hint}
    </Text>
  ) : null;

  const sheet = planning ? (
    <PlanPlaceSheet kind="activity" place={planning} onClose={() => setPlanning(undefined)} />
  ) : creating ? (
    <ActivityFormSheet
      webSearch={webSearch}
      onClose={() => setCreating(false)}
      onPlan={
        hasSlot
          ? (activity) => afterWindowClosed(() => afterSheetLeaves(() => setPlanning(activity)))
          : undefined
      }
      // Spec 0178, REQ-007 (F7-09): the page comes once the window is out of sight.
      onSaved={(activityId) => afterWindowClosed(() => afterSheetLeaves(() => open(activityId)))}
      onOpenExisting={(activityId) =>
        afterWindowClosed(() => afterSheetLeaves(() => open(activityId)))
      }
    />
  ) : kindsOpen ? (
    <ActivityKindsSheet onClose={() => address.close({ fenster: undefined })} />
  ) : null;

  if (empty) {
    return (
      <Screen
        testID="activities-screen"
        tone="essen"
        header={header}
        tabs={props.switcher}
        tabSwipe={props.swipe}
        toolbarSwipes
      >
        {offlineHint}
        <EmptyState
          icon="mountain"
          title="Noch keine Aktivitäten"
          text={`Eislaufen, Bouldern, Spieleabend: Leg an, was ihr gern unternehmt, und plant es in die Woche.${isPhone ? ' Mit „+“ oben legst du eine Aktivität an.' : ''}`}
          testID="activities-empty"
        />
        {sheet}
      </Screen>
    );
  }

  const split = selectedId !== undefined;
  const columns = tiles
    ? columnsFor(listWidth, { ...listView.tileGrid, gap: GAP })
    : isPhone || split
      ? 1
      : bp !== 'desktop'
        ? 2
        : // Three at 1440 px, two where the name would be cut beside the photo.
          listWidth === 0
          ? 3
          : columnsFor(listWidth, { minColumnWidth: CARD_MIN_WIDTH, minColumns: 2, gap: GAP });
  const cellWidth =
    columns === 1
      ? '100%'
      : listWidth > 0
        ? Math.floor((listWidth - GAP * (columns - 1)) / columns)
        : columns === 2
          ? '48.5%'
          : '31.8%';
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
          placeholder="Aktivitäten suchen …"
          accessibilityLabel="Aktivitäten suchen"
          returnKeyType="search"
          left={<Icon name="search" size={19} color="muted" />}
          right={
            query ? (
              <FieldClearButton
                label="Suche leeren"
                onClear={() => setQuery('')}
                inputRef={searchInput}
                testID="activity-search-clear"
              />
            ) : undefined
          }
          testID="activity-search"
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
          options={[...ACTIVITY_SORTS]}
          testID="activity-sort"
        />
      }
      chips={
        <>
          {sort === 'random' ? (
            <Chip
              label="Neu mischen"
              icon="refresh-cw"
              onPress={() => list.reshuffle(ids)}
              testID="activity-reshuffle"
            />
          ) : null}
          {activityFilterChips(filter, kinds).map((chip) => (
            <Chip
              key={`${chip.kind}-${chip.value}`}
              label={chip.label}
              selected
              removable
              accessibilityLabel={`${chip.label} entfernen`}
              onPress={() => list.setFilter(removeActivityFilterChip(filter, chip))}
              testID={`activity-chip-${chip.kind}-${String(chip.value).replace('.', '-')}`}
            />
          ))}
          <Menu
            label={rememberLabel(remember, rememberCounts)}
            accessibilityLabel={`Merken: ${rememberLabel(remember, rememberCounts)}`}
            icon="bookmark"
            value={remember}
            onChange={setRemember}
            options={REMEMBER_FILTERS.map((entry) => ({
              value: entry.value,
              label: `${entry.label} (${rememberCounts[entry.value]})`,
            }))}
            testID="activity-remember"
          />
          <Chip
            label="Favoriten"
            icon="heart"
            selected={filter.favorites}
            onPress={() => list.setFilter({ ...filter, favorites: !filter.favorites })}
            testID="afilter-favorites"
          />
          <Chip
            label="In der Auswahl"
            icon="circle-check"
            selected={filter.selection}
            onPress={() => list.setFilter({ ...filter, selection: !filter.selection })}
            testID="afilter-selection"
          />
        </>
      }
      panelTitle="Filter"
      help={<FilterWordHelp words={words} />}
      panel={<ActivityFilterPanel filter={filter} onChange={list.setFilter} />}
      resetLabel="Zurücksetzen"
      onReset={() => list.setFilter(EMPTY_ACTIVITY_LIST_FILTER)}
      applyLabel={
        results.length === 1 ? '1 Aktivität zeigen' : `${results.length} Aktivitäten zeigen`
      }
      collapseLabel="Einklappen"
      trailing={
        <ListViewSwitch value={listView.view} onChange={changeView} testID="activity-view" />
      }
      testID="activity-filters"
    />
  );
  const emptyResults = activityEmptyState(query, remember, filterCount > 0);
  const showAll = () => {
    setRemember('all');
    list.setFilter(EMPTY_ACTIVITY_LIST_FILTER);
  };
  const listBody = (
    <View {...dragDismiss}>
      {results.length === 0 ? (
        // Worded like recipes and articles: the search or the filter that hides them.
        <EmptyState
          icon={query.trim() ? 'search' : 'list-filter'}
          title={emptyResults.title}
          text={emptyResults.text}
          testID="activities-no-results"
        >
          <SearchWebButton
            text={searchText}
            onPress={(text) => {
              setWebSearch(text);
              setCreating(true);
            }}
          />
          {emptyResults.showAll ? (
            <Button
              label="Alle zeigen"
              variant="secondary"
              onPress={showAll}
              testID="activities-show-all"
            />
          ) : null}
        </EmptyState>
      ) : (
        <>
          <Text variant="small" color="muted" testID="activity-count" style={{ marginBottom: 12 }}>
            {results.length === 1 ? '1 Aktivität' : `${results.length} Aktivitäten`}
          </Text>
          <View
            onLayout={(event) => setListWidth(event.nativeEvent.layout.width)}
            style={{ flexDirection: 'row', flexWrap: 'wrap', gap: GAP }}
          >
            {results.map((activity) => (
              <View
                key={activity.id}
                ref={activity.id === lastOpen ? revealed : undefined}
                style={{ width: cellWidth }}
              >
                {tiles ? (
                  <ActivityTile
                    activity={activity}
                    selected={split ? activity.id === selectedId : undefined}
                    onOpenBeside={
                      listView.tileOpensBeside ? () => openBeside(activity.id) : undefined
                    }
                    average={averages.get(activity.id)}
                    isFavorite={activity.favoriteOf.includes(me.id)}
                    visits={visitsById.get(activity.id)}
                    onPress={() => open(activity.id)}
                  />
                ) : (
                  <ActivityCard
                    activity={activity}
                    average={averages.get(activity.id)}
                    isFavorite={activity.favoriteOf.includes(me.id)}
                    visits={visitsById.get(activity.id)}
                    selected={activity.id === selectedId}
                    onPress={() => open(activity.id)}
                  />
                )}
              </View>
            ))}
          </View>
        </>
      )}
    </View>
  );

  const detailWindow =
    params.fenster === 'bearbeiten' || params.fenster === 'einplanen' ? params.fenster : undefined;
  return (
    <Screen
      testID="activities-screen"
      tone="essen"
      header={header}
      tabs={props.switcher}
      tabSwipe={props.swipe}
      toolbarSwipes
      toolbar={toolbar}
      scroll={!split}
      style={split ? { flex: 1, paddingBottom: 0 } : undefined}
    >
      {split ? (
        <ListDetail
          detailKey={selectedId}
          // Opened from another section, Back already leads there.
          onClose={fromOther ? undefined : closeBeside}
          list={
            <ScrollColumn>
              {offlineHint}
              {listBody}
            </ScrollColumn>
          }
          detail={
            <ActivityDetail
              activityId={selectedId}
              onClose={closeDetail}
              window={detailWindow}
              onWindow={(window) =>
                window ? address.open({ fenster: window }) : address.close({ fenster: undefined })
              }
              // Spec 0024, REQ-010: after "Löschen" the grid, with search and filter.
              onDeleted={closeBeside}
              onOpen={open}
            />
          }
          placeholder={{ icon: 'mountain', title: 'Wähl eine Aktivität aus' }}
          listWidth={listView.columnWidth}
          testID="activities-split"
        />
      ) : (
        <>
          {offlineHint}
          {listBody}
        </>
      )}
      {sheet}
    </Screen>
  );
}
