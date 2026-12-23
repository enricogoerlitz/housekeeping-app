import {
  addShoppingItemFromText,
  clearCheckedItems,
  clearShoppingList,
  dictatedItems,
  snapshot,
  splitItems,
  useAreas,
  useArticlesById,
  useCurrentMemberId,
  useMembers,
  useRecipesById,
  useShoppingItems,
  useShoppingRun,
  useToday,
  type DictatedItem,
} from '@housekeeping/api';
import {
  dishLabel,
  doneByLabel,
  groupItems,
  itemCount,
  itemGoneMessage,
  listHeadline,
  originLine,
  runBannerText,
  runProgress,
  summarizeItem,
  weekDates,
  type Article,
  type ItemGroup,
  type ShoppingItem,
  undoClearedList,
} from '@housekeeping/core';
import {
  Button,
  CheckRow,
  EmptyState,
  Fab,
  GhostRow,
  GroupLabel,
  Icon,
  List,
  ListRow,
  Menu,
  Notice,
  Row,
  Screen,
  Stack,
  SwipeToRemove,
  Text,
  toast,
  useBreakpoint,
  useListDragDismiss,
  useShortWindow,
  useToastAvoid,
  useTheme,
  type MenuOption,
  expandableA11y,
  KEYBOARD_HIDES,
} from '@housekeeping/ui';
import { useIsFocused, useRouter } from 'expo-router';
import { useEffect, useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { Platform, Pressable, View, type HostInstance, type TextInput } from 'react-native';

import { useOpenManageEntry } from '@/features/manage/navigation';
import { confirmFirst } from '@/features/shell/confirm-dialog';
import { StartPageActions } from '@/features/shell/profile-button';
import { OFFLINE_EDIT_HINT, undoAction, useOnlineOnly } from '@/features/shell/offline';
import { useMissingObject } from '@/lib/addressed';
import { useAssistant } from '@/lib/assistant';
import { features } from '@/lib/features';
import { usePageParams } from '@/lib/url-state';
import { useDictation } from '@/lib/use-dictation';

import { useActiveShopper } from './active-shopper';
import { rowToFocusAfterMove } from './focus-after-removal';
import { focusIsIn, focusWhenThere } from './focus-row';
import { CountStepper, removeAfterAsking } from './item-controls';
import { checkOnList, ItemSheet, reopenOnList } from './item-sheet';
import { ClearListSheet, DishesSheet } from './list-sheets';
import { OriginLine, useDatedOrigins, usePlanDates } from './origin-line';
import { PantryCheckSheet } from './pantry-check-sheet';
import { askToEndRun } from './shopping-run';
import { SmartComposer } from './smart-composer';

function PendingDot(props: { itemId: string }) {
  const theme = useTheme();
  return (
    <View
      testID={`item-${props.itemId}-pending`}
      accessible
      accessibilityLabel="Wartet auf Netz"
      style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: theme.colors.accent }}
    />
  );
}

/**
 * An open item on "Liste" (D24): no checkbox; "− 2× +" for pure counts, "500 g ›" for
 * quantities. A tap opens "Posten bearbeiten"; on phones a swipe to the left removes it (online)
 * and a swipe to the right marks it as done, offline too (spec 0025, REQ-006). Under the name the
 * origins as in "Einkaufen" (spec 0147, REQ-001).
 */
function ItemRow(props: {
  item: ShoppingItem;
  article: Article | undefined;
  swipe: boolean;
  /** Removing needs the network; offline the swipe to the left only says so. */
  canRemove: boolean;
  onOpen: (itemId: string, name: string) => void;
}) {
  const { item } = props;
  const dated = useDatedOrigins();
  const name = props.article?.name ?? 'Unbekannter Artikel';
  const summary = summarizeItem(item);
  const count = itemCount(item);
  const note = summary.notes.join(', ');
  // The press area speaks what it shows; a count is read by the stepper next to it.
  const label = [note ? `${name} (${note})` : name, count === undefined ? summary.amount : '']
    .filter(Boolean)
    .join(', ');
  const row = (
    <ListRow
      title={name}
      note={note || undefined}
      subtitle={<OriginLine item={item} testID={`item-${item.id}-origins`} />}
      accessibilityLabel={label}
      // The name stays the article (helpers and screen readers find it by it); the origins are its description.
      hint={originLine(dated(item))}
      onPress={() => props.onOpen(item.id, name)}
      trailing={
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          {item.pendingSync ? <PendingDot itemId={item.id} /> : null}
          {count === undefined && summary.amount ? (
            <Text variant="body" color="muted" testID={`item-${item.id}-amount`}>
              {summary.amount}
            </Text>
          ) : null}
          {count === undefined ? <Icon name="chevron-right" size={18} color="muted" /> : null}
        </View>
      }
      controls={
        count !== undefined ? (
          <CountStepper itemId={item.id} name={name} count={count} testID={`item-${item.id}`} />
        ) : undefined
      }
      testID={`item-${item.id}`}
    />
  );
  return (
    <SwipeToRemove
      label="Entfernen"
      enabled={props.swipe}
      onRemove={() =>
        props.canRemove
          ? removeAfterAsking(item.id, name)
          : toast.show({ message: OFFLINE_EDIT_HINT })
      }
      rightLabel="Erledigt"
      onSwipeRight={() => checkOnList(item.id, name)}
      testID={`item-${item.id}-swipe`}
    >
      {row}
    </SwipeToRemove>
  );
}

/** A checked item under "Erledigt": taking the check out reopens it at once (AC-010). */
function DoneRow(props: {
  item: ShoppingItem;
  article: Article | undefined;
  /** The rows under „Erledigt“, in their order. */
  doneIds: readonly string[];
}) {
  const { item } = props;
  const members = useMembers();
  const me = useCurrentMemberId();
  const reopen = () => {
    // Spec 0220, REQ-003 (Y15-01): the focus stays under „Erledigt“, on the row sliding up, or
    // follows the last one to the open list; the toast says „wieder offen“ (spec 0215, REQ-020).
    const onBox = focusIsIn(`[data-testid="item-${item.id}-check"]`);
    const keyboard = onBox || focusIsIn(`[data-testid="item-${item.id}"]`);
    reopenOnList(item.id, props.article?.name ?? 'Posten');
    if (!keyboard) return;
    const target = rowToFocusAfterMove(props.doneIds, item.id);
    const underDone = target !== item.id;
    focusWhenThere(() =>
      Array.from(
        document.querySelectorAll<HTMLElement>(
          `[data-testid="item-${target}${onBox ? '-check' : ''}"]`,
        ),
      ).find((node) => !!node.closest('[data-testid="done-section"]') === underDone),
    );
  };
  const note = summarizeItem(item).notes.join(', ');
  return (
    <CheckRow
      title={props.article?.name ?? 'Unbekannter Artikel'}
      note={note || undefined}
      // Spec 0191, AC-023: who else checked it; a line of its own, not struck through (spec 0202,
      // REQ-005).
      subtitle={doneByLabel(item.checkedBy, me, members)}
      checked
      onToggle={reopen}
      onPress={reopen}
      trailing={item.pendingSync ? <PendingDot itemId={item.id} /> : undefined}
      testID={`item-${item.id}`}
    />
  );
}

/** Splits groups into two columns of about the same number of rows. */
function balance(groups: ItemGroup[]): [ItemGroup[], ItemGroup[]] {
  const total = groups.reduce((sum, group) => sum + group.items.length + 1, 0);
  const left: ItemGroup[] = [];
  const right: ItemGroup[] = [];
  let count = 0;
  for (const group of groups) {
    if (count < total / 2) {
      left.push(group);
      count += group.items.length + 1;
    } else right.push(group);
  }
  return [left, right];
}

interface Dictation {
  transcript: string;
  /** Index stays the original position, so the remaining rows keep their ids. */
  items: { index: number; item: DictatedItem }[];
}

type MoreAction = 'from-plan' | 'clear-done' | 'clear-list' | 'recurring';

/** A menu's fade-out (react-native-web's Modal: 250 ms) and the focus it hands back are over. */
const MENU_GONE_MS = 400;
/** The round buttons of the app (`Fab`) are this wide. */
const FAB_SIZE = 58;
/**
 * A column of the list is at least this wide: a name of 14 letters, "− 2× +" and the row's padding
 * (spec 0207, REQ-003).
 */
const LIST_COLUMN_MIN = 300;
/** Below this window height "Was fehlt?" is not fixed (Spec 0194, REQ-015). */
const SHORT_WINDOW = 500;

/** "Was fehlt?" is this high: the basket beside it takes no more room in its row. */
const FIELD_SIZE = 48;

export function ListScreen() {
  const items = useShoppingItems();
  // The list as it stands when "Rückgängig" is tapped, seconds after the toast came (Z14-04).
  const itemsNow = useRef(items);
  useEffect(() => {
    itemsNow.current = items;
  });
  const datedOrigins = useDatedOrigins();
  const planDates = usePlanDates();
  const articlesById = useArticlesById();
  const recipesById = useRecipesById();
  const areas = useAreas();
  const today = useToday();
  const online = useOnlineOnly();
  const shopper = useActiveShopper();
  const run = useShoppingRun();
  const assistant = useAssistant();
  const router = useRouter();
  const openManageEntry = useOpenManageEntry();
  const { isPhone, isWide } = useBreakpoint();
  // Spec 0194, REQ-015 (Y11-15): in a short window (200 % zoom of a desktop) the fixed field would
  // take most of the height; it then scrolls with the list. Spec 0202, REQ-001: short without the
  // keyboard, or the focused field would be moved and lose it.
  const short = useShortWindow(SHORT_WINDOW);
  // A finger moving the list puts the keyboard of "Was fehlt?" away (spec 0107, REQ-002).
  const dragDismiss = useListDragDismiss();
  // A toast ("Milch steht auf der Liste", "3 gekauft …") stands above "Was fehlt?", not on it.
  const composer = useRef<HostInstance>(null);
  useToastAvoid(composer);

  // The open item and "Vorratscheck" stand in the address (spec 0019, REQ-013): `/liste?posten=…`.
  const address = usePageParams('liste');
  const { params } = address;
  const focused = useIsFocused();
  // Spec 0168, AC-014 (TS-14): "Einkaufen" starts the run as it slides in over the list; the list
  // below keeps still instead of moving down by "Einkauf läuft", which it shows once it is back.
  const [runSeen, setRunSeen] = useState(run !== undefined);
  if (focused && runSeen !== (run !== undefined)) setRunSeen(run !== undefined);
  const runShown = run !== undefined && (focused || runSeen);
  const pantryCheck = params.fenster === 'vorratscheck' && focused;
  const setPantryCheck = (open: boolean) =>
    open ? address.open({ fenster: 'vorratscheck' }) : address.close({ fenster: undefined });
  // "Neu → Listeneintrag" of the Übersicht (spec 0076): the cursor waits in "Was fehlt?".
  const field = useRef<ComponentRef<typeof TextInput>>(null);
  const newItem = params.fenster === 'neu-posten' && focused;
  const replace = address.replace;
  useEffect(() => {
    if (!newItem) return;
    field.current?.focus();
    // Wider screens: the menu "Neu" fades out over this page and pulls the cursor back until it is
    // gone. Not bound to this effect, whose run ends with the next line.
    if (!isPhone) setTimeout(() => field.current?.focus(), MENU_GONE_MS);
    replace({ fenster: undefined });
  }, [newItem, isPhone, replace]);
  const [showDone, setShowDone] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);
  const [showDishes, setShowDishes] = useState(false);
  const [dictation, setDictation] = useState<Dictation | undefined>();
  const speech = useDictation();
  const [nothingHeard, setNothingHeard] = useState(false);

  const { open, done } = splitItems(items);
  const doneIds = done.map((item) => item.id);
  // Areas in their own order: the store only counts in "Einkaufen" (AC-009).
  const groups = groupItems(open, articlesById, areas);
  // Spec 0202, REQ-004: while the banner counts the Einkaufsgang, the head names the dishes only.
  // Spec 0207, REQ-017 (L13-04): "Aus diesen Gerichten" with the days as the rows say them, by date.
  const headline = listHeadline(items.map(datedOrigins), recipesById, {
    count: !runShown,
    dateOf: planDates,
  });

  const openItemId = params.posten;
  const openItemRow = items.find((item) => item.id === openItemId);
  const openName = openItemRow ? (articlesById[openItemRow.articleId]?.name ?? '') : undefined;
  const [lastName, setLastName] = useState<string | undefined>();
  if (openName !== undefined && openName !== lastName) setLastName(openName);
  const editing =
    openItemRow && focused ? { itemId: openItemRow.id, name: openName ?? '' } : undefined;
  // Someone else removed the item while its window was open (AC-027); an unknown item in the
  // address opens nothing and says so (AC-052). Removed from its own window, the window closes
  // with its own toast and "Rückgängig" (AC-025), which this must not replace. Opening an item
  // again forgets that it was closed here.
  const [closedHere, setClosedHere] = useState<string | undefined>();
  // Spec 0207, REQ-014 (Z13-04): what is typed in the open window, named if the item goes.
  const typedInItem = useRef<string | undefined>(undefined);
  const openItem = (itemId: string) => {
    setClosedHere(undefined);
    typedInItem.current = undefined;
    address.open({ posten: itemId });
  };
  const setEditing = (next: undefined) => address.close({ posten: next });
  // Spec 0207, REQ-013 (Z13-02): the window's own entry goes with it, as with ✕; replaced in
  // place, the list stood twice in the history and the first Back did nothing.
  const clearItem = () => address.close({ posten: undefined });
  useMissingObject(
    openItemId,
    openItemRow !== undefined,
    'Diesen Posten gibt es nicht mehr',
    clearItem,
    lastName && closedHere !== openItemId
      ? () => itemGoneMessage(lastName, typedInItem.current)
      : undefined,
  );
  const itemGone = clearItem;

  const showDictated = (transcript: string, dictated: DictatedItem[]) => {
    setNothingHeard(dictated.length === 0);
    setDictation(
      dictated.length > 0
        ? { transcript, items: dictated.map((item, index) => ({ index, item })) }
        : undefined,
    );
  };
  // The first press listens, the second stops and turns the transcript into proposal rows
  // (AC-028).
  const dictate = () => {
    if (speech.status === 'listening') {
      void speech.stop().then(({ text }) => showDictated(text, dictatedItems(text)));
      return;
    }
    if (speech.status !== 'idle') return;
    setNothingHeard(false);
    setDictation(undefined);
    speech.start();
  };
  const dropGhost = (index: number) => {
    if (!dictation) return;
    const rest = dictation.items.filter((entry) => entry.index !== index);
    setDictation(rest.length > 0 ? { ...dictation, items: rest } : undefined);
  };
  const acceptGhost = (index: number) => {
    const ghost = dictation?.items.find((entry) => entry.index === index);
    if (ghost) addShoppingItemFromText(ghost.item.text);
    dropGhost(index);
  };
  const acceptAll = () => {
    for (const entry of dictation?.items ?? []) addShoppingItemFromText(entry.item.text);
    setDictation(undefined);
  };

  // "Erledigt leeren" asks first (spec 0036, Entscheidung 1).
  const clearDone = () => {
    if (done.length === 0) return;
    confirmFirst({
      title:
        done.length === 1
          ? '1 erledigten Posten entfernen?'
          : `${done.length} erledigte Posten entfernen?`,
      confirmLabel: 'Entfernen',
      onConfirm: () => {
        const count = clearCheckedItems();
        if (count === 0) return;
        toast.show({
          message:
            count === 1 ? '1 erledigter Posten entfernt' : `${count} erledigte Posten entfernt`,
        });
      },
      testID: 'confirm-clear-done',
    });
  };
  // "Liste leeren …" (AC-035): everything, with "Rückgängig" for all of it.
  const clearList = () => {
    setConfirmClear(false);
    const restore = snapshot();
    const cleared = items;
    const count = clearShoppingList();
    if (count === 0) return;
    toast.show({
      message:
        count === 1
          ? 'Einkaufsliste geleert · 1 Posten'
          : `Einkaufsliste geleert · ${count} Posten`,
      actionLabel: 'Rückgängig',
      // Spec 0215, REQ-022 (Z14-04): an item added again meanwhile (the partner saw the empty
      // list) joins the one brought back and its amount adds up (AC-037); said, not silent.
      // Refused (changed meanwhile), the engine says so itself.
      onAction: undoAction(() => {
        const notice = undoClearedList(
          cleared,
          () => itemsNow.current,
          restore,
          (articleId) => articlesById[articleId]?.name ?? 'Posten',
        );
        if (notice) toast.show({ message: notice });
      }),
    });
  };

  const moreOptions: MenuOption<MoreAction>[] = [
    // Phones: "+ Aus Kalender …" has no button row any more (spec 0119, REQ-011).
    ...(isPhone
      ? [
          {
            value: 'from-plan' as const,
            label: 'Aus Kalender …',
            disabled: online.disabled,
            hint: online.hint,
          },
        ]
      : []),
    {
      value: 'clear-done',
      label: 'Erledigt leeren',
      disabled: online.disabled || done.length === 0,
      hint: online.hint,
    },
    {
      value: 'clear-list',
      label: 'Liste leeren …',
      disabled: online.disabled || items.length === 0,
      hint: online.hint,
    },
    // Spec 0060, REQ-001. "Artikel" and "Märkte & Bereiche" are under "Verwalten" (spec 0025,
    // decision 25).
    { value: 'recurring', label: 'Dauerposten' },
  ];
  const onMore = (action: MoreAction) => {
    if (action === 'recurring')
      openManageEntry({ pathname: '/dauerposten', params: { von: 'liste' } });
    else if (online.disabled) return;
    else if (action === 'from-plan') setPantryCheck(true);
    else if (action === 'clear-done') clearDone();
    else if (items.length > 0) setConfirmClear(true);
  };

  const renderGroup = (group: ItemGroup) => (
    <View key={group.key}>
      <GroupLabel testID={`group-${group.key}`}>{group.title}</GroupLabel>
      <List>
        {group.items.map((item) => (
          <ItemRow
            key={item.id}
            item={item}
            article={articlesById[item.articleId]}
            swipe={isPhone}
            canRemove={!online.disabled}
            onOpen={openItem}
          />
        ))}
      </List>
    </View>
  );

  const more = (
    <Menu<MoreAction>
      trigger="icon"
      icon="ellipsis"
      label="Mehr"
      accessibilityLabel="Mehr zur Einkaufsliste"
      options={moreOptions}
      onChange={onMore}
      testID="list-more"
    />
  );

  const headlineLine =
    headline.dishes.length > 0 ? (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${headline.label}. Gerichte zeigen`}
        onPress={() => setShowDishes(true)}
        style={{ minHeight: 24, alignSelf: 'flex-start' }}
        testID="list-headline-button"
      >
        <Text variant="small" color="muted" numberOfLines={2} testID="list-headline">
          {`${headline.label} ›`}
        </Text>
      </Pressable>
    ) : (
      <Text variant="small" color="muted" numberOfLines={2} testID="list-headline">
        {headline.label}
      </Text>
    );

  const header = (
    <View style={{ gap: 6, paddingTop: 8, paddingBottom: 12 }}>
      <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 12 }}>
        <View style={{ flex: 1, minWidth: 0, gap: 6 }}>
          {/* One list per household (ADR-0012): a fixed title, nothing to switch. */}
          <Text
            variant={isPhone ? 'title' : 'display'}
            heading
            numberOfLines={1}
            testID="screen-title"
          >
            Einkaufsliste
          </Text>
          {isPhone ? null : headlineLine}
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          {isPhone ? null : more}
          <StartPageActions />
        </View>
      </View>
      {/* Phones: "⋯" at the end of the line with the dishes, so "Einkaufsliste" keeps its room
          (spec 0069, AC-015) without a button row (spec 0119, REQ-011). */}
      {isPhone ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <View style={{ flex: 1, minWidth: 0 }}>{headlineLine}</View>
          <View style={{ marginVertical: -10, marginRight: -8 }}>{more}</View>
        </View>
      ) : null}
    </View>
  );

  // The running Einkaufsgang stands on top with "Beenden" (spec 0119, REQ-010), who shops too
  // when it is someone else (spec 0108, AC-018); without one, the hint alone as before.
  const progress = runProgress(run, items);
  const runLine = run ? (
    runShown ? (
      <Notice
        icon="shopping-basket"
        // Spec 0202, REQ-004 (L12-08): "Im Wagen" as in "Einkaufen", numbers of the gang that add up.
        text={shopper?.label ?? runBannerText(progress)}
        testID={shopper ? 'list-active-shopper' : 'list-run'}
        action={
          <Button
            label="Beenden"
            size="sm"
            variant="link"
            accessibilityLabel="Einkauf beenden"
            testID="list-end-run"
            onPress={() => askToEndRun()}
          />
        }
      />
    ) : null
  ) : shopper ? (
    <Notice icon="shopping-basket" text={shopper.label} testID="list-active-shopper" />
  ) : null;

  // Phones: "Einkaufen" is the round button under the thumb, no button row (spec 0119, REQ-011).
  const actions = isPhone ? (
    runLine ? (
      <View style={{ marginBottom: 6 }}>{runLine}</View>
    ) : null
  ) : (
    <Stack gap={10} style={{ marginBottom: 6 }}>
      {runLine}
      <Row gap={8} wrap>
        <Button
          label="Einkaufen"
          icon="shopping-basket"
          disabled={open.length === 0}
          testID="start-shopping"
          onPress={() => router.push('/einkaufen')}
        />
        <Button
          label="+ Aus Kalender …"
          variant="secondary"
          disabled={online.disabled}
          hint={online.hint}
          testID="list-from-plan"
          onPress={() => setPantryCheck(true)}
        />
      </Row>
    </Stack>
  );

  // Spec 0175, AC-013 (E6-10): right of "Was fehlt?", not floating over the rows' steppers; it
  // gives its room to the keyboard with the page height and comes back with it (AC-005).
  const basket =
    isPhone && open.length > 0 ? (
      <View
        {...KEYBOARD_HIDES}
        style={{ width: FAB_SIZE, height: FAB_SIZE, marginVertical: (FIELD_SIZE - FAB_SIZE) / 2 }}
      >
        <Fab
          icon="shopping-basket"
          label="Einkaufen"
          right={0}
          bottom={0}
          testID="start-shopping"
          onPress={() => router.push('/einkaufen')}
        />
      </View>
    ) : undefined;

  const live =
    speech.status !== 'idle' ? (
      <View style={{ marginTop: 12, gap: 8 }} testID="dictation-live">
        <Row gap={8}>
          <Icon name="mic" size={17} color="accent" />
          <Text variant="small" color="muted" style={{ flexShrink: 1 }}>
            {speech.status === 'starting'
              ? 'Mikrofon wird vorbereitet …'
              : speech.transcript
                ? `„${speech.transcript}“`
                : 'Ich höre zu …'}
          </Text>
        </Row>
        {speech.status === 'listening' ? (
          <Button
            label="Fertig"
            icon="check"
            size="sm"
            variant="secondary"
            onPress={dictate}
            testID="dictation-stop"
          />
        ) : null}
      </View>
    ) : speech.error || nothingHeard ? (
      <View style={{ marginTop: 12 }}>
        <Notice
          icon="mic"
          text={speech.error ?? 'Nichts verstanden – versuch es gern noch einmal.'}
          testID="dictation-error"
        />
      </View>
    ) : null;

  const ghosts = dictation ? (
    <View style={{ marginTop: 12, gap: 4 }} testID="dictation">
      <Text variant="small" color="muted" testID="dictation-transcript">
        {`„${dictation.transcript}“`}
      </Text>
      {dictation.items.map(({ index, item }) => (
        <GhostRow
          key={item.id}
          title={item.name}
          meta={item.meta}
          onAccept={() => acceptGhost(index)}
          onDiscard={() => dropGhost(index)}
          testID={`ghost-${index}`}
        />
      ))}
      <Row gap={10}>
        <Button
          label="Alle übernehmen"
          icon="check"
          size="sm"
          testID="ghost-accept-all"
          onPress={acceptAll}
        />
        <Button
          label="Verwerfen"
          variant="link"
          size="sm"
          testID="ghost-discard-all"
          onPress={() => setDictation(undefined)}
        />
      </Row>
    </View>
  ) : null;

  let body: ReactNode;
  if (open.length === 0 && done.length === 0 && !dictation && !live) {
    // The field "Was fehlt?" is below (AC-013); "+ Aus Kalender …" stands above it on wider
    // screens, on phones here, where it is the next step (spec 0119, REQ-011).
    body = (
      <EmptyState
        icon="shopping-basket"
        title="Die Liste ist leer"
        text="Tipp unten ein, was fehlt – oder hol dir die Zutaten aus dem Kalender."
        testID="list-empty"
      >
        {isPhone ? (
          <Button
            label="Aus Kalender …"
            variant="secondary"
            disabled={online.disabled}
            hint={online.hint}
            testID="list-from-plan"
            onPress={() => setPantryCheck(true)}
          />
        ) : null}
      </EmptyState>
    );
  } else {
    const [left, right] = balance(groups);
    body = (
      <>
        {live}
        {ghosts}
        {open.length === 0 ? (
          <Text color="muted" style={{ marginTop: 16 }} testID="list-all-done">
            Alles erledigt.
          </Text>
        ) : isWide ? (
          // Spec 0207, REQ-003 (D13-02): two columns only where a row keeps name and stepper on
          // one line; narrower (beside the sidebar at 768–900 px) the second goes under the first.
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: 24 }}>
            <View style={{ flex: 1, minWidth: LIST_COLUMN_MIN }}>{left.map(renderGroup)}</View>
            <View style={{ flex: 1, minWidth: LIST_COLUMN_MIN }}>{right.map(renderGroup)}</View>
          </View>
        ) : (
          groups.map(renderGroup)
        )}
        {done.length > 0 ? (
          <View testID="done-section" style={{ marginTop: 20 }}>
            <Pressable
              testID="done-toggle"
              accessibilityRole="button"
              {...expandableA11y(`Erledigt (${done.length})`, showDone, Platform.OS, {
                expanded: 'aufgeklappt',
                collapsed: 'eingeklappt',
              })}
              onPress={() => setShowDone(!showDone)}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: 6,
                minHeight: 44,
                alignSelf: 'flex-start',
              }}
            >
              <Icon name={showDone ? 'chevron-down' : 'chevron-right'} size={18} color="muted" />
              <Text variant="groupLabel" heading>{`Erledigt (${done.length})`}</Text>
            </Pressable>
            {showDone ? (
              <List>
                {done.map((item) => (
                  <DoneRow
                    key={item.id}
                    item={item}
                    article={articlesById[item.articleId]}
                    doneIds={doneIds}
                  />
                ))}
              </List>
            ) : null}
          </View>
        ) : null}
      </>
    );
  }

  const composerField = (
    <View ref={composer} pointerEvents="box-none">
      <SmartComposer
        draftKey="liste"
        beside={basket}
        inputRef={field}
        onDictate={features.ai && speech.available ? dictate : undefined}
        dictating={speech.status === 'listening'}
        dictateDisabled={
          online.disabled || speech.status === 'starting' || speech.status === 'stopping'
        }
        onAssistant={features.ai ? () => assistant.open() : undefined}
        // Feedback as in "Einkaufen": the row may be off screen or merged into one already there.
        onAdded={(added) =>
          toast.show({ message: `${added.articleName} steht auf der Liste`, duration: 2500 })
        }
      />
    </View>
  );

  return (
    <Screen
      tone="liste"
      clearFab={false}
      header={header}
      // Floats like the agent's field, so it rides with the iPhone keyboard (spec 0025, AC-066).
      footerFloats
      footer={short ? undefined : composerField}
    >
      <View {...dragDismiss}>
        {actions}
        <Stack gap={0}>{body}</Stack>
        {short ? composerField : null}
      </View>
      {editing ? (
        <ItemSheet
          key={editing.itemId}
          itemId={editing.itemId}
          name={editing.name}
          onClose={() => {
            setClosedHere(editing.itemId);
            setEditing(undefined);
          }}
          onGone={itemGone}
          onTyped={(typed) => {
            typedInItem.current = typed;
          }}
        />
      ) : null}
      {confirmClear ? (
        <ClearListSheet
          open={open.length}
          done={done.length}
          onConfirm={clearList}
          onClose={() => setConfirmClear(false)}
        />
      ) : null}
      {showDishes ? (
        <DishesSheet
          rows={headline.dishes.map((dish) => ({ key: dish.recipeId, label: dishLabel(dish) }))}
          onClose={() => setShowDishes(false)}
        />
      ) : null}
      {pantryCheck ? (
        <PantryCheckSheet weekDates={weekDates(today)} onClose={() => setPantryCheck(false)} />
      ) : null}
    </Screen>
  );
}
