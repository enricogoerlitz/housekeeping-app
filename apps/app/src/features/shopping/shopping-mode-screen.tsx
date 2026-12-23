import {
  clearCheckedItems,
  setItemChecked,
  setItemNotAvailable,
  useAreas,
  useArticlesById,
  useCurrentMemberId,
  useMembers,
  useOffline,
  useShoppingItems,
  useShoppingStore,
} from '@housekeeping/api';
import {
  doneByLabel,
  endRunPrompt,
  finishEndsRun,
  noteOwnChange,
  noteRows,
  notHereToastStep,
  originLine,
  runProgress,
  storeModeHead,
  tickMayMiss,
  type NotHereEvent,
  type NotHereToast,
  type RowShift,
  shoppingModeGroups,
  splitLater,
  summarizeItem,
  type Article,
  type ShoppingItem,
} from '@housekeeping/core';
import {
  announce,
  Button,
  Checkbox,
  Chip,
  GroupLabel,
  haptic,
  Icon,
  IconButton,
  Menu,
  Notice,
  ProgressBar,
  RowExitsContext,
  RowTransition,
  Screen,
  Sheet,
  Text,
  toast,
  useBreakpoint,
  useCheckWindow,
  useGlass,
  useTabBarGap,
  useTheme,
  useToastClearance,
  WIDE_GUTTER,
  expandableA11y,
  useBottomInset,
  useListDragDismiss,
  useWakeLock,
  Unfold,
  NAME_MIN_WIDTH,
  RowLine,
  GLASS_GAP,
  KEYBOARD_HIDES,
} from '@housekeeping/ui';
import { useIsFocused, useRouter } from 'expo-router';
import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { Platform, Pressable, View } from 'react-native';

import { useOpenManageEntry } from '@/features/manage/navigation';
import { AreaPicker } from '@/features/stores/area-picker';

import { useActiveShopper } from './active-shopper';
import { OriginLine, useDatedOrigins } from './origin-line';
import { rowToFocusAfterMove } from './focus-after-removal';
import { focusIsIn, focusWhenThere } from './focus-row';
import { askToEndRun, useJoinedShoppingRun } from './shopping-run';
import { SmartComposer } from './smart-composer';
import { StoreChoiceSheet, WITHOUT_STORE_LABEL } from './store-choice-sheet';

// "Einkaufen" is one column at reading width on every screen (spec 0005, D5).
const SHOPPING_MAX_WIDTH = 760;
/** A little more than the 200 ms fold, then the row has left the group's list for good. */
const LEAVE_CLEAR_MS = 400;
/** Space between the rows of an area. */
const ROW_GAP = 8;
/** The time of a tap or a change from elsewhere (spec 0202, REQ-012); only read in handlers. */
const nowMs = () => Date.now();

/** Web: the keyboard's focus is on a control of this row (Spec 0194, REQ-001, Y11-01). */
const focusIsInRow = (id: string) => focusIsIn(`[data-testid="sm-item-${id}"]`);

/**
 * Spec 0220, REQ-003 (Y15-01): the row left `place` (its rows, itself included) for another one;
 * the focus goes to the row sliding into its place, or follows it to `there` when it was the last.
 */
function focusAfterMove(id: string, place: readonly ShoppingItem[], there: string, after = 0) {
  const target = rowToFocusAfterMove(
    place.map((item) => item.id),
    id,
  );
  focusWhenThere(target === id ? there : `[data-testid="sm-item-${target}"]`, after);
}
/**
 * „Ein andermal“ comes from ⋯: its menu hands the focus back to its button as it fades (the
 * modal's 250 ms); the move waits for that.
 */
const MENU_GONE_MS = 400;
/** The row `id` under „Woanders kaufen“ (spec 0194, REQ-001: „nicht da“ follows the row there). */
const elsewhereSelector = (id: string) =>
  `[data-testid="sm-group-elsewhere"] [data-testid="sm-item-${id}"]`;
/** The row `id` in an area of the trip, not under „Woanders kaufen“. */
const inAreaSelector = (id: string) =>
  `[data-testid^="sm-group-"]:not([data-testid="sm-group-elsewhere"]) [data-testid="sm-item-${id}"]`;

function SmRow(props: {
  item: ShoppingItem;
  /** The check the row shows: a tap in the running window wins over the data. */
  checked: boolean;
  article: Article | undefined;
  onToggle: () => void;
  onNotHere?: () => void;
  onBackHere?: () => void;
  onAssignArea?: () => void;
  /** "Liegt woanders …" in ⋯ of every open row (spec 0025, REQ-011). */
  onElsewhere?: () => void;
  /** "Ein andermal einkaufen" in ⋯ of every open row (spec 0102, REQ-001). */
  onLater?: () => void;
  /** "Doch heute einkaufen" on a row "ein andermal" (spec 0102, REQ-004). */
  onToday?: () => void;
  /** "von Nadja" under a row someone else checked (spec 0202, REQ-005). */
  checkedBy?: string;
}) {
  const theme = useTheme();
  const dated = useDatedOrigins();
  const { item, checked } = props;
  const name = props.article?.name ?? 'Unbekannter Artikel';
  const summary = summarizeItem(item);
  const note = summary.notes.join(', ');
  const label = `${name}${note ? ` (${note})` : ''}`;
  return (
    <View
      testID={`sm-item-${item.id}`}
      style={{
        flexDirection: 'row',
        // Spec 0197, REQ-002: with a large font amount and buttons go to a second line before a
        // name breaks inside a word.
        flexWrap: 'wrap',
        alignItems: 'center',
        gap: 12,
        minHeight: 64,
        paddingVertical: 8,
        paddingLeft: 14,
        paddingRight: 6,
        borderRadius: theme.shape.radius.card - 4,
        backgroundColor: theme.colors.surface,
        borderWidth: theme.shape.cardBorder ? 1 : 0,
        borderColor: theme.colors.border,
      }}
    >
      {/* The one control to tick for keyboard and screen readers, with name and Zusatz (spec 0202,
          REQ-011). */}
      <Checkbox
        checked={checked}
        label={label}
        // Spec 0207, REQ-010 (Y13-01): what the hidden name area shows under the name.
        hint={[originLine(dated(item)), props.checkedBy].filter(Boolean).join(' · ') || undefined}
        onChange={props.onToggle}
        testID={`sm-item-${item.id}-check`}
      />
      <View style={[{ flex: 1 }, NAME_MIN_WIDTH]}>
        {/* The large target for a finger or the mouse; for the keyboard and screen readers it would
            be a second "abhaken" beside the checkbox (spec 0202, REQ-011, Y12-09). */}
        <Pressable
          aria-hidden
          // Spec 0207, REQ-009 (D13-03): react-native-web gives a Pressable tabindex 0 unless told;
          // "not focusable" does nothing there (spec 0205, decision 1).
          tabIndex={-1}
          onPress={props.onToggle}
          style={{ minHeight: 44, justifyContent: 'center' }}
        >
          <Text variant="rowTitle" color={checked ? 'muted' : 'text'} strike={checked}>
            {name}
            {note ? (
              <Text variant="body" color="muted">
                {' '}
                ({note})
              </Text>
            ) : null}
          </Text>
          {/* Which dishes it is for, as "Posten" lists them under "Herkunft" (spec 0107, REQ-001). */}
          <OriginLine item={item} testID={`sm-origins-${item.id}`} />
          {props.checkedBy ? (
            <RowLine testID={`sm-checked-by-${item.id}`}>{props.checkedBy}</RowLine>
          ) : null}
        </Pressable>
        {props.onAssignArea ? (
          <Button
            label="Bereich zuordnen"
            icon="map-pin"
            size="sm"
            variant="link"
            testID={`assign-area-${item.id}`}
            onPress={props.onAssignArea}
          />
        ) : null}
      </View>
      {/* Spec 0207, REQ-015 (A13-02): the 44-pt buttons carry their own air around the icon; a small
          gap leaves the name room for a long word at 360 px. */}
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, marginLeft: 'auto' }}>
        {summary.amount ? (
          <Text variant="bodyStrong" color="muted">
            {summary.amount}
          </Text>
        ) : null}
        {props.onNotHere ? (
          <IconButton
            icon="ban"
            label={`${name} nicht da`}
            testID={`sm-not-here-${item.id}`}
            onPress={props.onNotHere}
          />
        ) : null}
        {props.onBackHere ? (
          <IconButton
            icon="undo"
            label={`${name} doch da`}
            testID={`sm-back-here-${item.id}`}
            onPress={props.onBackHere}
          />
        ) : null}
        {props.onToday ? (
          <IconButton
            icon="undo"
            label={`${name} doch heute einkaufen`}
            testID={`sm-today-${item.id}`}
            onPress={props.onToday}
          />
        ) : null}
        {props.onElsewhere && props.onLater ? (
          <Menu<'elsewhere' | 'later'>
            trigger="icon"
            icon="ellipsis"
            label="Mehr"
            accessibilityLabel={`Mehr zu ${name}`}
            options={[
              { value: 'elsewhere', label: 'Liegt woanders …' },
              { value: 'later', label: 'Ein andermal einkaufen' },
            ]}
            onChange={(value) => (value === 'later' ? props.onLater?.() : props.onElsewhere?.())}
            testID={`sm-more-${item.id}`}
          />
        ) : null}
      </View>
    </View>
  );
}

/** Half the height of the pane of glass around the one line of the input. */
const GLASS_RADIUS = 28;

/**
 * "Einkaufen" (spec 0006, REQ-007): full screen, large, one-handed. The store chip on top picks
 * the walking order on this device (D26). A tap checks at once (server or offline queue) and the
 * row stays struck through; 2 s after the last tap the checked rows slide to "Im Wagen" (AC-044).
 * Everything here works offline (ADR-0008 addendum): checking, "nicht da", adding, assigning an
 * area, "ein andermal" and ending the Einkaufsgang; only clearing on ending waits for the network.
 */
export function ShoppingModeScreen() {
  const router = useRouter();
  const openManage = useOpenManageEntry();
  const store = useShoppingStore();
  const items = useShoppingItems();
  const articlesById = useArticlesById();
  const areas = useAreas();
  const offline = useOffline();
  const shopper = useActiveShopper();
  const theme = useTheme();
  const glass = useGlass(GLASS_RADIUS);
  const below = useTabBarGap();
  const { isWide } = useBreakpoint();
  // The screen stays on while shopping, the normal lock time returns on leaving (spec 0034,
  // REQ-010).
  const focused = useIsFocused();
  useWakeLock(focused);
  // Above the home bar with its gap (spec 0029, REQ-002).
  const bottomEdge = useBottomInset();
  // Without the tab bar the toast stands above the input bar (spec 0019, AC-024).
  const [footerHeight, setFooterHeight] = useState<number | undefined>();
  useToastClearance(footerHeight === undefined ? undefined : footerHeight - bottomEdge);

  const [areaFor, setAreaFor] = useState<ShoppingItem | undefined>();
  const [choosingStore, setChoosingStore] = useState(false);
  const [cartOpen, setCartOpen] = useState(false);
  const [laterOpen, setLaterOpen] = useState(false);
  // A finger moving the list puts the keyboard of "+ Posten hinzufügen" away (spec 0107, REQ-002).
  const dragDismiss = useListDragDismiss();

  // Spec 0202, REQ-012 (L12-09): rows that moved from elsewhere just before a tick.
  const shift = useRef<RowShift | undefined>(undefined);
  useEffect(() => {
    shift.current = noteRows(shift.current, items, nowMs());
  }, [items]);
  const own = () => {
    if (shift.current) shift.current = noteOwnChange(shift.current, nowMs());
  };
  const latestCheck = useRef<{ set: (item: ShoppingItem, checked: boolean) => void }>(undefined);
  const members = useMembers();
  const me = useCurrentMemberId();

  const check = useCheckWindow<ShoppingItem>({
    items,
    getId: (item) => item.id,
    isChecked: (item) => item.checked,
    // The check is written at once, not when the window closes (AC-044).
    onToggle: (item, checked) => {
      if (checked) haptic('check');
      own();
      // Spec 0202, REQ-009 (Z12-02): whoever ticks after "Der Einkauf wurde beendet." shops; the
      // tick starts a gang as "Neu starten" does, so it counts and stands "Im Wagen".
      if (checked && endedElsewhere) restart();
      setItemChecked(item.id, checked);
      if (checked && shift.current && tickMayMiss(shift.current, nowMs())) {
        // Spec 0202, REQ-012 (L12-09): rows moved from elsewhere just before; this may be a miss.
        toast.show({
          message: `„${articlesById[item.articleId]?.name ?? 'Posten'}“ abgehakt`,
          actionLabel: 'Rückgängig',
          onAction: () => latestCheck.current?.set(item, false),
        });
      }
    },
    announce: (item, checked) =>
      `${articlesById[item.articleId]?.name ?? 'Posten'} ${checked ? 'abgehakt' : 'wieder offen'}`,
  });

  // Progress and "Im Wagen" count this Einkaufsgang only (spec 0025, REQ-013); it is the
  // household's, shared by every member and kept until it is ended (spec 0108; spec 0119).
  const {
    run,
    postpone,
    bringBack,
    finish: endRun,
    endedElsewhere,
    restart,
  } = useJoinedShoppingRun(focused);
  useEffect(() => {
    latestCheck.current = check;
  });
  const progress = runProgress(run, items);
  const shownIds = new Set(check.rows.map((item) => item.id));
  // "Ein andermal" leaves this trip's areas and waits quietly at the end (spec 0102).
  const { later } = splitLater(run, check.rows);
  // A row sent "ein andermal" stays in its group while it folds shut (V-39); one that comes back
  // mounts folded and glides open. Both clear after the glide.
  const [leaving, setLeaving] = useState<ReadonlySet<string>>(new Set());
  const [arriving, setArriving] = useState<ReadonlySet<string>>(new Set());
  // In the list's own order, so the leaving row folds at its place.
  const laterIds = new Set(later.map((item) => item.id));
  const groups = shoppingModeGroups(
    check.rows.filter((item) => !laterIds.has(item.id) || leaving.has(item.id)),
    articlesById,
    areas,
    store,
  );
  const inCart = progress.inCart.filter((item) => !shownIds.has(item.id));
  if (later.length === 0 && laterOpen) setLaterOpen(false);

  const mark = (set: typeof leaving, id: string, on: boolean) => {
    const next = new Set(set);
    if (on) next.add(id);
    else next.delete(id);
    return next;
  };
  // The item of the „ein andermal“ toast standing now: „doch heute“ on it takes the toast away.
  const laterToast = useRef<string>(undefined);
  const postponeRow = (item: ShoppingItem, place: readonly ShoppingItem[]) => {
    // Chosen in ⋯ with the keyboard: the focus is in the row's menu.
    const keyboard = focusIsInRow(item.id) || focusIsIn('[role="menu"]');
    own();
    postpone(item.id);
    if (keyboard) {
      focusAfterMove(item.id, place, '[data-testid="sm-later-toggle"]', MENU_GONE_MS);
    }
    setArriving((current) => mark(current, item.id, false));
    setLeaving((current) => mark(current, item.id, true));
    setTimeout(() => setLeaving((current) => mark(current, item.id, false)), LEAVE_CLEAR_MS);
    laterToast.current = item.id;
    const gone = () => {
      if (laterToast.current === item.id) laterToast.current = undefined;
    };
    toast.show({
      message: `„${articlesById[item.articleId]?.name ?? 'Posten'}“ ein andermal`,
      actionLabel: 'Rückgängig',
      onAction: () => {
        gone();
        comeBack(item.id);
      },
      onExpire: gone,
    });
  };
  // Spec 0220, REQ-002 (Z15-01, C15-06): the ⊘ toast standing now, run by `notHereToastStep`.
  const notHereToast = useRef<NotHereToast>(undefined);
  const notHereCount = useRef(0);
  const stepNotHere = (event: NotHereEvent) => {
    const next = notHereToastStep(notHereToast.current, event);
    notHereToast.current = next.toast;
    if (next.replace) toast.show({ message: next.replace });
    else if (next.hide) toast.hide();
  };
  // Spec 0120, REQ-002: ⊘ acts at once and says where the row went, with „Rückgängig“. Both go
  // through the offline queue, offline too; the row returns to its place in its area.
  const notHere = (item: ShoppingItem, siblings: readonly ShoppingItem[]) => {
    const keyboard = focusIsInRow(item.id);
    own();
    setItemNotAvailable(item.id, true);
    if (keyboard) focusAfterMove(item.id, siblings, elsewhereSelector(item.id));
    const name = articlesById[item.articleId]?.name ?? 'Posten';
    notHereCount.current += 1;
    const id = notHereCount.current;
    stepNotHere({ kind: 'notHere', id, itemId: item.id, name });
    toast.show({
      message: `„${name}“ unter „Woanders kaufen“`,
      actionLabel: 'Rückgängig',
      onAction: () => {
        stepNotHere({ kind: 'ended', id });
        own();
        setItemNotAvailable(item.id, false);
      },
      onExpire: () => stepNotHere({ kind: 'ended', id }),
    });
  };
  // Spec 0215, REQ-021 (Z14-02) and spec 0220, REQ-002 (Z15-01): ticked or brought back by
  // someone else at the same moment, the ⊘ toast must not go on saying „Woanders kaufen“.
  const stepItems = useEffectEvent(() => stepNotHere({ kind: 'items', items, me, members }));
  useEffect(() => {
    stepItems();
  }, [items, me, members]);
  /** Where a row brought back to this trip stands: the title of its area (spec 0220, REQ-003). */
  const placeOf = (item: ShoppingItem) =>
    shoppingModeGroups(
      [{ ...item, notAvailable: false, laterRunId: undefined }],
      articlesById,
      areas,
      store,
    )[0]?.title;
  const sayBack = (item: ShoppingItem) => {
    const place = placeOf(item);
    const name = articlesById[item.articleId]?.name ?? 'Posten';
    announce(place ? `${name} wieder unter „${place}“` : `${name} wieder offen`);
  };
  /** „doch da“ (spec 0120): back to its area; said and focused for the keyboard (REQ-003). */
  const backHere = (item: ShoppingItem, place: readonly ShoppingItem[]) => {
    const keyboard = focusIsInRow(item.id);
    own();
    setItemNotAvailable(item.id, false);
    stepNotHere({ kind: 'backHere', itemId: item.id });
    if (!keyboard) return;
    focusAfterMove(item.id, place, inAreaSelector(item.id));
    sayBack(item);
  };
  /** „Doch heute einkaufen“ (spec 0102, REQ-004), focused and said like „doch da“. */
  const today = (item: ShoppingItem) => {
    const keyboard = focusIsInRow(item.id);
    comeBack(item.id);
    if (laterToast.current === item.id) toast.hide();
    if (!keyboard) return;
    focusAfterMove(item.id, later, inAreaSelector(item.id));
    sayBack(item);
  };
  const comeBack = (id: string) => {
    own();
    setLeaving((current) => mark(current, id, false));
    setArriving((current) => mark(current, id, true));
    setTimeout(() => setArriving((current) => mark(current, id, false)), LEAVE_CLEAR_MS);
    bringBack(id);
  };

  const close = () => {
    if (router.canGoBack()) router.back();
    else router.replace('/liste');
  };

  // "Fertig" only closes; the Einkaufsgang goes on for everyone, nothing is cleared and no message
  // follows (spec 0119, REQ-009). With nothing left to do it ends the gang too, as "Einkauf
  // beenden" would, without asking; the clearing stays online (spec 0108, Entscheidung 5).
  const endsRun = finishEndsRun(items);
  const head = storeModeHead({ endsRun, endedElsewhere });
  const finish = () => {
    if (head.closeEnds) {
      endRun();
      if (endRunPrompt(run, items, offline).clears) clearCheckedItems();
    }
    close();
  };
  const askToEnd = () => askToEndRun({ end: endRun, onEnded: close });

  const header = (
    <View style={{ gap: 10, paddingTop: 8, paddingBottom: 12 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <Text
          variant={isWide ? 'display' : 'title'}
          heading
          numberOfLines={1}
          style={{ flex: 1, minWidth: 0 }}
          testID="screen-title"
        >
          Einkaufen
        </Text>
        {/* Ending is a choice of its own, beside the way out (spec 0119, REQ-010); a button, not a
            menu of one entry (spec 0196, AC-017), and none when "Fertig" ends it anyway or it has
            ended already (spec 0202, REQ-008). "Beenden" keeps "Einkaufen" whole (REQ-010). */}
        {head.endButton ? (
          <Button
            label="Beenden"
            accessibilityLabel="Einkauf beenden"
            variant="link"
            size="sm"
            hint="Beendet den Einkauf für alle"
            onPress={askToEnd}
            testID="shopping-end-run"
          />
        ) : null}
        {/* Full screen on phones, so this is the way out (spec 0005, D5): "Zur Liste" while the
            Einkaufsgang goes on, "Fertig" when it ends it (spec 0171, REQ-008). */}
        <Button
          label={head.closeLabel}
          variant="secondary"
          size="sm"
          hint={head.closeHint}
          testID="shopping-close"
          onPress={finish}
        />
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <Chip
          label={`${store?.name ?? WITHOUT_STORE_LABEL} ▾`}
          icon="store"
          accessibilityLabel={`Markt: ${store?.name ?? WITHOUT_STORE_LABEL}. Ändern`}
          onPress={() => setChoosingStore(true)}
          testID="shopping-store"
        />
        <ProgressBar
          value={progress.total === 0 ? 0 : progress.done / progress.total}
          label={`${progress.done} von ${progress.total} erledigt`}
        />
        <Text variant="bodyStrong" testID="shopping-progress">
          {`${progress.done}/${progress.total}`}
        </Text>
      </View>
      {/* Spec 0191, REQ-001: ended by someone else, it stays ended until someone starts one. */}
      {endedElsewhere ? (
        <Notice
          icon="shopping-basket"
          text="Der Einkauf wurde beendet."
          testID="shopping-run-ended"
          action={
            <Button
              label="Neu starten"
              size="sm"
              variant="link"
              accessibilityLabel="Einkauf neu starten"
              testID="shopping-run-restart"
              onPress={() => {
                own();
                restart();
              }}
            />
          }
        />
      ) : null}
      {shopper ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <Icon name="shopping-basket" size={15} color="muted" />
          <Text variant="small" color="muted" testID="shopping-active-shopper">
            {shopper.label}
          </Text>
        </View>
      ) : null}
    </View>
  );

  // The same input as "Was fehlt?", without microphone and assistant (REQ-012).
  const composer = (
    <SmartComposer
      draftKey="einkaufen"
      inGlass
      placeholder="+ Posten hinzufügen"
      label="Posten hinzufügen"
      inputTestID="shopping-add-input"
      submitTestID="shopping-add-submit"
      onAdded={(added) => {
        own();
        toast.show({ message: `${added.articleName} steht auf der Liste`, duration: 2500 });
      }}
    />
  );
  // Spec 0227: a pane of glass where the tab bar of the other pages floats. It keeps the page's
  // narrow width on wide screens, so the input lines up with the rows (spec 0031, AC-084).
  const footer = (
    <View
      testID="shopping-add-bar"
      pointerEvents="box-none"
      onLayout={(event) => setFooterHeight(Math.round(event.nativeEvent.layout.height))}
      style={{ paddingHorizontal: isWide ? WIDE_GUTTER : theme.shape.gutter }}
    >
      <View
        style={[
          {
            width: '100%',
            maxWidth: SHOPPING_MAX_WIDTH - 2 * WIDE_GUTTER,
            alignSelf: 'center',
          },
          glass,
        ]}
      >
        {composer}
      </View>
      {/* Above the home bar (AC-022); on the keyboard only the glass's own gap is left of it. */}
      <View style={{ height: GLASS_GAP }} />
      <View {...KEYBOARD_HIDES} style={{ height: below - GLASS_GAP }} />
    </View>
  );

  const renderLaterRow = (item: ShoppingItem) => (
    <RowTransition key={item.id}>
      <SmRow
        item={item}
        checked={check.isChecked(item)}
        article={articlesById[item.articleId]}
        onToggle={() => check.toggle(item)}
        onToday={() => today(item)}
      />
    </RowTransition>
  );

  const renderRow = (item: ShoppingItem, groupKey?: string, groupArrives = false) => {
    const checked = check.isChecked(item);
    const place = groups.find((group) => group.key === groupKey)?.items ?? [item];
    const row = (
      <SmRow
        item={item}
        checked={checked}
        article={articlesById[item.articleId]}
        onToggle={() => check.toggle(item)}
        onNotHere={
          !checked && !item.notAvailable && groupKey !== undefined
            ? () => notHere(item, place)
            : undefined
        }
        onBackHere={item.notAvailable && !checked ? () => backHere(item, place) : undefined}
        onAssignArea={groupKey === 'none' && !checked ? () => setAreaFor(item) : undefined}
        onElsewhere={groupKey !== undefined && !checked ? () => setAreaFor(item) : undefined}
        onLater={groupKey !== undefined && !checked ? () => postponeRow(item, place) : undefined}
        // Spec 0202, REQ-005 (Z12-08): who else put it in the cart, as on the list.
        checkedBy={checked ? doneByLabel(item.checkedBy, me, members) : undefined}
      />
    );
    if (groupKey === undefined) return <RowTransition key={item.id}>{row}</RowTransition>;
    // Spec 0118, REQ-008 (V-39): a row sent "ein andermal" folds shut at its place and then goes
    // without the leave of a checked row; one that comes back glides open. A group that arrives
    // as a whole carries its rows with it; they must not glide on their own.
    // Spec 0120, REQ-001: the space under the row folds with it. A gap of the list would stay
    // around the empty wrapper and close only when it unmounts, a second jump of the rows below.
    const leaves = leaving.has(item.id);
    return (
      <RowExitsContext.Provider key={item.id} value={!leaves}>
        <RowTransition>
          <Unfold open={!leaves} arrive={arriving.has(item.id) && !groupArrives}>
            <View style={{ paddingBottom: ROW_GAP }}>{row}</View>
          </Unfold>
        </RowTransition>
      </RowExitsContext.Provider>
    );
  };

  return (
    <Screen
      tone="liste"
      header={header}
      footer={footer}
      // Floats like the agent's field, so it rides with the iPhone keyboard (spec 0025, AC-066).
      footerFloats
      maxWidth={SHOPPING_MAX_WIDTH}
      clearFab={false}
    >
      <View {...dragDismiss}>
        {items.length === 0 ? (
          <Text color="muted" style={{ marginTop: 24 }} align="center" testID="shopping-empty">
            Auf der Einkaufsliste steht nichts.
          </Text>
        ) : null}
        {groups.length === 0 && later.length > 0 ? (
          <Text
            color="muted"
            style={{ marginTop: 24 }}
            align="center"
            testID="shopping-later-empty"
          >
            Für diesen Einkauf steht nichts mehr an.
          </Text>
        ) : null}
        {groups.map((group) => {
          const staying = group.items.filter((item) => !leaving.has(item.id));
          // A group whose rows all arrive (it was gone) glides open as a whole.
          const arrives = group.items.every((item) => arriving.has(item.id));
          return (
            <Unfold
              key={group.key}
              open={staying.length > 0}
              arrive={arrives}
              testID={`sm-group-${group.key}`}
            >
              <GroupLabel>
                {group.key === 'elsewhere' ? `${group.title} (${group.items.length})` : group.title}
              </GroupLabel>
              {/* Each row brings its space below; the last one's stands in for the group's gap. */}
              <View style={{ marginBottom: -ROW_GAP }}>
                {group.items.map((item) => renderRow(item, group.key, arrives))}
              </View>
            </Unfold>
          );
        })}
        {inCart.length > 0 ? (
          <View testID="sm-done" style={{ marginTop: 12 }}>
            <Pressable
              testID="sm-done-toggle"
              accessibilityRole="button"
              {...expandableA11y(`Im Wagen (${inCart.length})`, cartOpen, Platform.OS, {
                expanded: 'aufgeklappt',
                collapsed: 'eingeklappt',
              })}
              onPress={() => setCartOpen(!cartOpen)}
              style={{ flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 44 }}
            >
              <Icon name={cartOpen ? 'chevron-down' : 'chevron-right'} size={18} color="muted" />
              <Text variant="groupLabel" heading>
                {`Im Wagen (${inCart.length})`}
              </Text>
            </Pressable>
            <Unfold open={cartOpen}>
              <View style={{ gap: 8 }}>{inCart.map((item) => renderRow(item))}</View>
            </Unfold>
          </View>
        ) : null}
        {later.length > 0 ? (
          <View testID="sm-later" style={{ marginTop: 12 }}>
            <Pressable
              testID="sm-later-toggle"
              accessibilityRole="button"
              {...expandableA11y(`${later.length} ein andermal`, laterOpen, Platform.OS, {
                expanded: 'aufgeklappt',
                collapsed: 'eingeklappt',
              })}
              onPress={() => setLaterOpen(!laterOpen)}
              style={{ alignSelf: 'center', justifyContent: 'center', minHeight: 44 }}
            >
              <Text variant="small" color="muted">
                {`${later.length} ein andermal · `}
                <Text variant="small" color="accent">
                  {laterOpen ? 'Ausblenden' : 'Zeigen'}
                </Text>
              </Text>
            </Pressable>
            <Unfold open={laterOpen}>
              <View style={{ gap: 8 }}>{later.map(renderLaterRow)}</View>
            </Unfold>
          </View>
        ) : null}
      </View>
      {areaFor ? (
        <ElsewhereSheet
          item={areaFor}
          article={articlesById[areaFor.articleId]}
          onClose={() => setAreaFor(undefined)}
        />
      ) : null}
      {choosingStore ? (
        <StoreChoiceSheet
          current={store}
          onClose={() => setChoosingStore(false)}
          onManage={() => {
            setChoosingStore(false);
            openManage({ pathname: '/maerkte', params: { von: 'liste' } });
          }}
        />
      ) : null}
    </Screen>
  );
}

/**
 * "Wo liegt Ingwer?" (spec 0025, REQ-011): the one area picker; the area applies to the article
 * from now on, on every list and for every member. A store action, offline too.
 */
function ElsewhereSheet(props: {
  item: ShoppingItem;
  article: Article | undefined;
  onClose: () => void;
}) {
  const name = props.article?.name ?? 'Artikel';
  return (
    <Sheet visible onClose={props.onClose} title={`Wo liegt ${name}?`} testID="area-sheet" size="m">
      <AreaPicker
        articleId={props.item.articleId}
        currentAreaId={props.article?.areaId}
        onPicked={(areaName) => {
          props.onClose();
          toast.show({
            message: areaName
              ? `${name} liegt jetzt unter ${areaName}`
              : `${name} steht jetzt unter „Ohne Bereich“`,
            duration: 2500,
          });
        }}
        testID="area-picker"
      />
    </Sheet>
  );
}
