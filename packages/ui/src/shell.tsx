import {
  createContext,
  useContext,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import {
  Platform,
  Pressable,
  ScrollView,
  View,
  type HostInstance,
  type LayoutChangeEvent,
  type ScrollViewInstance,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import Animated, {
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { scheduleOnRN } from 'react-native-worklets';

import { bottomInset } from './bottom-inset';
import { IconButton, keyboardFocusRing } from './controls';
import { CountBadge } from './count-badge';
import { useKeyboard } from './keyboard';
import { useKeyboardGlide } from './keyboard-glide';
import { useHover } from './pointer';
import { scrollableNode, useTopScroller } from './scroll-top';
import { tabSwipeTouchAction, type TabSwipe } from './tab-swipe';
import { TabPreviewContext } from './tab-preview';
import { TabSwipeArea, arrivingChrome } from './tab-swipe-area';
import { icons, type IconName } from './icons';
import { Divider, Icon, Text } from './primitives';
import { AreaToneContext, ToneContext, pageFill, useBreakpoint, useTheme } from './theme-context';
import type { Tone } from './themes';
import { useShrinkingTitle, useTitleFit } from './use-title-fit';
import { bottomEdge, largeTitleUnder } from './large-title';

export const TAB_BAR_HEIGHT = 62;

/**
 * Distance from the bottom edge for anything at the bottom of the screen: the safe area plus the
 * gap above the home bar, or `minimum` without a home bar (spec 0029, REQ-002).
 */
export function useBottomInset(minimum = 0): number {
  return bottomInset(useSafeAreaInsets().bottom, minimum);
}
const SIDEBAR_WIDTH = 256;
/** Widest content of a page; wider windows centre it (spec 0005, AC-012). */
const CONTENT_MAX_WIDTH = 1320;
/** Page margin from tablet width on, next to the sidebar. */
export const WIDE_GUTTER = 36;

// The phone header shrinks after this much scrolling and grows again near the top. The gap
// between both keeps it from flickering on a page that is just long enough to shrink it.
const COLLAPSE_AT = 56;
const EXPAND_AT = 8;

/**
 * Whether the phone header is shrunk to its narrow bar, and whether the page's own big title has
 * scrolled under it (undefined without one, or where it cannot be measured); read by ScreenHeader.
 */
const ScreenChromeContext = createContext<{ collapsed: boolean; titleUnder?: boolean }>({
  collapsed: false,
});

/** Set by a phone's Screen: the big title of its page registers here (spec 0056, REQ-009). */
const LargeTitleContext = createContext<((node: unknown) => void) | undefined>(undefined);

/**
 * For the big title of a page with a `titleOnScroll` header (the recipe page): put the returned
 * ref on it, and on phones the bar shows the title once this one has scrolled under the bar.
 */
export function useLargeTitle(): ((node: unknown) => void) | undefined {
  return useContext(LargeTitleContext);
}

/** In place of a tab swipe that was switched off: nothing to swipe to. */
const NO_SWIPE: TabSwipe = { index: 0, count: 1, onStep: () => undefined };

/**
 * Set by a Screen with `scroll={false}` for the list that scrolls the page instead (InfiniteList):
 * `inset` is the space the fixed header takes above the content on phones, `onScroll` a worklet
 * that receives the scroll offset, so header and toolbar react as on a scrolling Screen.
 */
export const PageScrollContext = createContext<
  { inset: number; onScroll: (y: number) => void; touch?: ViewStyle | null } | undefined
>(undefined);

/**
 * The scroll switch of a Screen that scrolls itself (spec 0016, plan decision 2): a drag turns
 * the page's scrolling off on native while an entry hangs on the finger, and scrolls the page
 * along at the top and bottom edges.
 */
export interface PageScrollControl {
  setScrollEnabled: (enabled: boolean) => void;
  scrollBy: (dy: number) => void;
  /** The scroll area in window coordinates, where the bands that scroll along lie. */
  measure: (
    done: (rect: { x: number; y: number; width: number; height: number } | null) => void,
  ) => void;
}

export const PageScrollControlContext = createContext<PageScrollControl | undefined>(undefined);

/**
 * Set by Screen around its `aside`: a DockedPanel at the bottom reports the height it covers, so
 * the page gets that much room at its end.
 */
export const AsideInsetContext = createContext<((height: number) => void) | undefined>(undefined);

/** The scroll of a neighbour tab drawn during a swipe moves nothing on the page. */
function ignoreScroll(_y: number) {
  'worklet';
}

export interface ScreenProps {
  children?: ReactNode;
  /**
   * Fixed content above the scroll area that stays visible, usually a ScreenHeader. On phones a
   * ScreenHeader here shrinks to a narrow bar while the page is scrolled.
   */
  header?: ReactNode;
  /** View tabs below the header; they stay visible. */
  tabs?: ReactNode;
  /**
   * On phones a sideways swipe over the content changes these view tabs (spec 0029, REQ-003);
   * build it with `tabSwipe(options, value, onChange)`, the same as the tabs get.
   */
  tabSwipe?: TabSwipe;
  /**
   * Search field and filter row below the tabs. On phones they slide away while scrolling down and
   * come back on scrolling up; on wider screens they stay.
   */
  toolbar?: ReactNode;
  /**
   * Spec 0087: the toolbar belongs to the shown tab. On phones it slides with the content during a
   * tab swipe, and the neighbour drawn beside it shows its own toolbar. Without it the toolbar
   * stays while the content swipes (the overview's day navigation, spec 0071, AC-012).
   */
  toolbarSwipes?: boolean;
  /** Fixed content below the scroll area, e.g. a ComposerBar. */
  footer?: ReactNode;
  /**
   * Spec 0075, REQ-010: the footer floats over the page, which scrolls under it down to the bottom
   * edge and keeps as much room at its end.
   */
  footerFloats?: boolean;
  /**
   * A DockedPanel: from 1100 px it stands right of the scroll area, below header and tabs; on
   * phones and tablets it lies over the lower part of the screen area, above the tab bar.
   */
  aside?: ReactNode;
  /**
   * false for screens that manage their own scrolling. With a header on phones the scrolling child
   * must be an InfiniteList: it takes the header's space as its inset (PageScrollContext).
   */
  scroll?: boolean;
  /** Area of the screen (spec 0005, D4); "Frisch" paints its primary action in this colour. */
  tone?: Tone;
  /**
   * Maximum page width including the margins. Keep the default: one width per area, never per tab
   * or content, or the content jumps when switching tabs (spec 0005, AC-011).
   */
  maxWidth?: number;
  /** Extra space at the end so the last row can scroll clear of the floating assistant button. */
  clearFab?: boolean;
  /**
   * Phones: the header stays the narrow bar, as if scrolled — the agent while typing, so the chat
   * keeps its room above the keyboard (spec 0067, UI review 27.11.), and in a chat: the big header
   * came back over the message just sent (spec 0075, AC-014).
   */
  compactHeader?: boolean;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

/**
 * Page container: background, safe area, margins and content width (36 px next to the sidebar, at
 * most 1320 px, centred above). Header, tabs and toolbar stay at the top while the page scrolls;
 * they are opaque, without a line under them (spec 0076, REQ-006).
 */
export function Screen(props: ScreenProps) {
  // Drawn beside another tab during a swipe: only the content, in that page's frame.
  const preview = useContext(TabPreviewContext);
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const { isPhone, height } = useBreakpoint();
  const fill = pageFill(theme, height);
  const gutter = isPhone ? theme.shape.gutter : WIDE_GUTTER;
  const inner: ViewStyle = {
    width: '100%',
    maxWidth: props.maxWidth ?? CONTENT_MAX_WIDTH + 2 * WIDE_GUTTER,
    alignSelf: 'center',
    paddingHorizontal: gutter,
  };
  const hasChrome = !!(props.header || props.tabs || props.toolbar);
  // Phones: header and toolbar lie over the content, which scrolls underneath; so the header can
  // shrink and the toolbar slide away without moving the content.
  const overlay = isPhone && hasChrome;

  const [scrolledNarrow, setCollapsed] = useState(false);
  const collapsed = scrolledNarrow || (overlay && props.compactHeader === true);
  // A page that mounts anew after a tab swipe starts in the frame of the one it replaces.
  const [arrived] = useState(arrivingChrome);
  const [chrome, setChrome] = useState<{ expanded?: number; narrow?: number; now: number }>(() =>
    arrived
      ? { expanded: arrived.expanded, narrow: arrived.narrow, now: arrived.expanded ?? 0 }
      : { now: 0 },
  );
  const [toolbarHeight, setToolbarHeight] = useState(arrived?.toolbar ?? 0);
  // Drawn beside the content: the height of its own toolbar, once measured (spec 0087).
  const [previewToolbar, setPreviewToolbar] = useState<number>();
  const [asideInset, setAsideInset] = useState(0);
  const [footerHeight, setFooterHeight] = useState(0);
  // Nachtrag 04.12. (spec 0075): the floating field rises and sinks with the keyboard.
  const glide = useKeyboardGlide();
  // Once it swiped, the page keeps its swipe area, switched off while there is no swipe: taking
  // the wrapper away (the edit mode turns the swipe off) mounted the whole page anew, and its
  // photo stood empty for a few frames (spec 0056, AC-038).
  const [swipeArea, setSwipeArea] = useState(props.tabSwipe !== undefined);
  if (props.tabSwipe && !swipeArea) setSwipeArea(true);

  const scrollY = useSharedValue(0);
  const isCollapsed = useSharedValue(false);
  const toolbarShift = useSharedValue(0);
  const toolbarMax = useSharedValue(0);

  // Spec 0056, REQ-009: the page's big title and the fixed part above the content, measured on
  // every scroll while a big title is there.
  const [titleUnder, setTitleUnder] = useState<boolean | undefined>();
  const hasLargeTitle = useSharedValue(false);
  const chromeNode = useRef<HostInstance>(null);
  const [largeTitle] = useState(() => {
    let node: unknown = null;
    const check = () =>
      setTitleUnder(largeTitleUnder(bottomEdge(node), bottomEdge(chromeNode.current)));
    return {
      check,
      register: (next: unknown) => {
        node = next;
        hasLargeTitle.set(next !== null);
        if (next === null) setTitleUnder(undefined);
        else check();
      },
    };
  });

  // Also after each render: the bar is laid out after the title registered, and the page may
  // have changed under it.
  useLayoutEffect(() => {
    if (hasLargeTitle.get()) largeTitle.check();
  });

  const onPageScroll = (y: number) => {
    'worklet';
    const delta = y - scrollY.get();
    scrollY.set(y);
    if (hasLargeTitle.get()) scheduleOnRN(largeTitle.check);
    if (overlay) {
      if (!isCollapsed.get() && y > COLLAPSE_AT) {
        isCollapsed.set(true);
        scheduleOnRN(setCollapsed, true);
      } else if (isCollapsed.get() && y < EXPAND_AT) {
        isCollapsed.set(false);
        scheduleOnRN(setCollapsed, false);
      }
      // The toolbar follows the content up and returns as soon as the page scrolls down again.
      const shift =
        y <= 0 ? 0 : Math.min(toolbarMax.get(), Math.max(0, toolbarShift.get() + delta));
      toolbarShift.set(shift);
    }
  };
  const scrollView = useRef<ScrollViewInstance>(null);
  const [scrollEnabled, setScrollEnabled] = useState(true);
  const [scrollControl] = useState<PageScrollControl>(() => ({
    setScrollEnabled,
    scrollBy: (dy) => {
      scrollView.current?.scrollTo({ y: Math.max(0, scrollY.get() + dy), animated: false });
    },
    measure: (done) => {
      const view = scrollView.current;
      if (!view) done(null);
      else view.measureInWindow((x, y, width, height) => done({ x, y, width, height }));
    },
  }));
  // A second tap on the active tab brings the page to the top (spec 0057, REQ-002).
  useTopScroller(
    {
      node: () => scrollableNode(scrollView.current),
      toTop: (animated) => scrollView.current?.scrollTo({ y: 0, animated }),
    },
    props.scroll !== false && !preview,
  );
  // Spec 0034, REQ-015: a tab reached by a swipe starts at its top, where its neighbour was drawn
  // beside the content; before it is painted, so no frame shows the old scroll position. Header
  // and toolbar stand as at the top at once instead of a frame later with the scroll event.
  const arriveAtTop = () => {
    const view = scrollView.current;
    if (!view) return;
    view.scrollTo({ y: 0, animated: false });
    scrollY.set(0);
    toolbarShift.set(0);
    isCollapsed.set(false);
    setCollapsed(false);
  };
  const scrollHandler = useAnimatedScrollHandler({
    onScroll: (event) => {
      onPageScroll(event.contentOffset.y);
    },
  });
  const toolbarStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: -toolbarShift.get() }],
  }));

  const onChromeLayout = (event: LayoutChangeEvent) => {
    const now = event.nativeEvent.layout.height;
    setChrome((previous) =>
      collapsed ? { ...previous, now, narrow: now } : { ...previous, now, expanded: now },
    );
  };
  const onToolbarLayout = (event: LayoutChangeEvent) => {
    const height = event.nativeEvent.layout.height;
    toolbarMax.set(height);
    setToolbarHeight(height);
  };

  // Once the narrow bar was measured the scroll area starts below it, so sticky group headings
  // stick under the bar instead of behind it; only the rest of the header lies over the content.
  // Never lower than the header itself: a bar that grew while scrolled left the page that much
  // further down with a negative inset the browser ignored — the gap above the recipe photo
  // (spec 0056, AC-037).
  const narrow = chrome.narrow ?? 0;
  const top = overlay ? Math.min(narrow, chrome.expanded ?? narrow) : 0;
  // Spec 0030, REQ-007: under a tab swipe the scroll area pans only vertically (iOS).
  const touch = tabSwipeTouchAction(props.tabSwipe !== undefined, Platform.OS);
  // A page opened with the narrow bar (`compactHeader`, a chat) has no big header to keep room for.
  const headerHeight = chrome.expanded ?? (props.compactHeader ? chrome.narrow : undefined);
  // A page without a toolbar has none to keep room for, also when it arrives after one with it.
  const toolbarRoom = props.toolbar ? toolbarHeight : 0;
  const inset = overlay ? (headerHeight ?? 0) + toolbarRoom - top : 0;
  // Spec 0087: the toolbar lies in the swiping content and moves with it.
  const toolbarSwipes = overlay && swipeArea && props.toolbarSwipes === true;
  const measured = !overlay || headerHeight !== undefined;
  const content = (
    <View
      style={[
        inner,
        {
          paddingTop: 8,
          paddingBottom: Math.max(
            (props.clearFab ?? true) ? 96 : 24,
            asideInset + 24,
            footerHeight + 12,
          ),
        },
        touch,
        props.style,
      ]}
    >
      <LargeTitleContext.Provider value={overlay ? largeTitle.register : undefined}>
        {props.children}
      </LargeTitleContext.Provider>
    </View>
  );
  const scrolling =
    props.scroll === false ? (
      <PageScrollContext.Provider value={{ inset, onScroll: onPageScroll, touch }}>
        <View style={{ flex: 1, marginTop: top, opacity: measured ? 1 : 0 }}>{content}</View>
      </PageScrollContext.Provider>
    ) : (
      <Animated.ScrollView
        ref={scrollView}
        style={{ flex: 1, marginTop: top, opacity: measured ? 1 : 0 }}
        contentContainerStyle={{ paddingTop: inset }}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        scrollEnabled={scrollEnabled}
        onScroll={scrollHandler}
        scrollEventThrottle={16}
      >
        <PageScrollControlContext.Provider value={scrollControl}>
          {content}
        </PageScrollControlContext.Provider>
      </Animated.ScrollView>
    );
  if (preview) {
    // Spec 0087: beside a page whose toolbar swipes, the neighbour shows its own toolbar in that
    // place, and its content starts below it.
    const bar = preview.toolbar;
    const ownBar = bar && props.toolbar ? (previewToolbar ?? bar.height) : 0;
    const previewInset = bar ? preview.inset - bar.height + ownBar : preview.inset;
    return (
      <AreaToneContext.Provider value={props.tone}>
        <View style={[{ flex: 1, overflow: 'hidden' }, fill]}>
          {props.scroll === false ? (
            <View style={{ flex: 1, marginTop: preview.top }}>
              <PageScrollContext.Provider value={{ inset: previewInset, onScroll: ignoreScroll }}>
                {content}
              </PageScrollContext.Provider>
            </View>
          ) : (
            // A scroller of its own, so a page that opens at a place (the calendar at today)
            // stands there; nobody touches it.
            <ScrollView
              style={{ flex: 1, marginTop: preview.top }}
              contentContainerStyle={{ paddingTop: previewInset }}
              showsVerticalScrollIndicator={false}
            >
              {content}
            </ScrollView>
          )}
          {bar && props.toolbar ? (
            <View
              onLayout={(event) => {
                const measuredHeight = event.nativeEvent.layout.height;
                setPreviewToolbar(measuredHeight);
                preview.onToolbar?.(measuredHeight);
              }}
              style={[
                {
                  position: 'absolute',
                  top: bar.top,
                  left: 0,
                  right: 0,
                  paddingTop: 8,
                  paddingBottom: 8,
                },
                pageFill(theme, height, bar.top),
              ]}
            >
              <View style={inner}>{props.toolbar}</View>
            </View>
          ) : null}
        </View>
      </AreaToneContext.Provider>
    );
  }
  const toolbar =
    overlay && props.toolbar ? (
      <Animated.View
        onLayout={onToolbarLayout}
        style={[
          {
            position: 'absolute',
            top: chrome.now,
            left: 0,
            right: 0,
            paddingTop: 8,
            paddingBottom: 8,
          },
          pageFill(theme, height, chrome.now),
          toolbarSwipes ? touch : undefined,
          toolbarStyle,
        ]}
      >
        <View style={inner}>{props.toolbar}</View>
      </Animated.View>
    ) : null;
  const body = swipeArea ? (
    <TabSwipeArea
      swipe={props.tabSwipe ?? NO_SWIPE}
      disabled={!props.tabSwipe}
      frame={{
        top,
        inset,
        // Where the toolbar stands at the top of the page, where the neighbour arrives.
        toolbar: toolbarSwipes
          ? { top: headerHeight ?? chrome.now, height: toolbarRoom }
          : undefined,
      }}
      over={toolbarSwipes ? toolbar : undefined}
      onArrive={arriveAtTop}
      chrome={
        chrome.expanded === undefined
          ? undefined
          : { expanded: chrome.expanded, narrow: chrome.narrow, toolbar: toolbarRoom }
      }
    >
      {scrolling}
    </TabSwipeArea>
  ) : (
    scrolling
  );
  const header = props.header ? (
    <ScreenChromeContext.Provider
      value={{ collapsed: overlay && collapsed, titleUnder: overlay ? titleUnder : undefined }}
    >
      <View style={inner}>{props.header}</View>
    </ScreenChromeContext.Provider>
  ) : null;
  const tabs = props.tabs ? <View style={inner}>{props.tabs}</View> : null;
  const aside = props.aside ? (
    <AsideInsetContext.Provider value={setAsideInset}>{props.aside}</AsideInsetContext.Provider>
  ) : null;

  const footer = props.footerFloats ? (
    <View
      ref={glide}
      pointerEvents="box-none"
      onLayout={(event) => setFooterHeight(event.nativeEvent.layout.height)}
      style={{ position: 'absolute', left: 0, right: 0, bottom: 0 }}
    >
      {props.footer}
    </View>
  ) : (
    props.footer
  );

  if (!overlay) {
    return (
      <AreaToneContext.Provider value={props.tone}>
        <View testID={props.testID} style={[{ flex: 1, paddingTop: insets.top }, fill]}>
          {hasChrome ? (
            <View style={{ zIndex: 1, paddingTop: 8 }}>
              {header}
              {tabs}
              {props.toolbar ? (
                <View style={[inner, { paddingTop: 8, paddingBottom: 8 }]}>{props.toolbar}</View>
              ) : null}
            </View>
          ) : null}
          {props.aside ? (
            <View style={{ flex: 1, flexDirection: 'row', overflow: 'hidden' }}>
              <View style={{ flex: 1 }}>{body}</View>
              {aside}
            </View>
          ) : (
            body
          )}
          {footer}
        </View>
      </AreaToneContext.Provider>
    );
  }

  return (
    <AreaToneContext.Provider value={props.tone}>
      <View testID={props.testID} style={[{ flex: 1 }, fill]}>
        <View style={{ flex: 1, overflow: 'hidden' }}>
          {body}
          {toolbarSwipes ? null : toolbar}
          <View
            ref={chromeNode}
            onLayout={onChromeLayout}
            style={[
              { position: 'absolute', top: 0, left: 0, right: 0, paddingTop: insets.top },
              fill,
            ]}
          >
            {header}
            {tabs}
          </View>
          {aside}
        </View>
        {footer}
      </View>
    </AreaToneContext.Provider>
  );
}

export interface ScreenHeaderProps {
  title: string;
  /** Small line above the title, e.g. the date. */
  kicker?: string;
  /** A control above the title, e.g. the household on the phone's overview (spec 0019). */
  above?: ReactNode;
  /** Small line below the title. */
  subtitle?: string;
  /** Phones: the narrow bar keeps the subtitle too, in one line (the title of a chat). */
  subtitleStays?: boolean;
  /** Content on the right: avatar, buttons, chips. They stay in the narrow bar. */
  right?: ReactNode;
  /**
   * With `titleOnScroll`: buttons left of `right` that give their room to the title on phones while
   * it stands in the bar ("Bru…" beside four buttons), e.g. the heart and ✨ of a recipe.
   */
  rightAtTop?: ReactNode;
  /** Shows a back arrow on the left. */
  onBack?: () => void;
  /** Names where "Zurück" leads, e.g. "Kalender": shown as "‹ Kalender" above the title. */
  backLabel?: string;
  /**
   * For a page that shows its title big in its own content (spec 0008, AC-019, AC-020): one bar
   * with "‹ Back", the title small and the buttons. On phones the title appears once the page is
   * scrolled; with a big title on the page (`useLargeTitle`) it fades in, one line in the row,
   * once that one has scrolled under the bar (spec 0056, REQ-009). Wider screens show it from the
   * start.
   */
  titleOnScroll?: boolean;
  /**
   * Phones: the title keeps one line and shrinks beside many buttons (spec 0057, REQ-005); the
   * subtitle keeps one line too.
   */
  titleOneLine?: boolean;
  testID?: string;
}

/**
 * Title row of a page. In a Screen's `header` on phones it shrinks to a narrow bar (small title,
 * same buttons) once the page is scrolled.
 */
export function ScreenHeader(props: ScreenHeaderProps) {
  const { isPhone } = useBreakpoint();
  const { collapsed, titleUnder } = useContext(ScreenChromeContext);
  const theme = useTheme();
  const oneLine = props.titleOneLine === true && isPhone && !collapsed;
  const { ref: titleRef, onRoom } = useShrinkingTitle(
    oneLine ? theme.type.title.fontSize : undefined,
  );
  if (props.titleOnScroll) {
    return (
      <TitleBar
        {...props}
        fade={isPhone && titleUnder !== undefined}
        showTitle={!isPhone || (titleUnder ?? collapsed)}
      />
    );
  }
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: collapsed ? 'center' : 'flex-start',
        justifyContent: 'space-between',
        gap: 12,
        paddingTop: 8,
        paddingBottom: collapsed ? 8 : 16,
      }}
    >
      {props.onBack && (!props.backLabel || collapsed) ? (
        <View style={{ marginLeft: -8, marginTop: collapsed ? 0 : isPhone ? -2 : 2 }}>
          <IconButton icon="arrow-left" label="Zurück" onPress={props.onBack} testID="back" />
        </View>
      ) : null}
      <View style={{ flex: 1, minWidth: 0 }} onLayout={oneLine ? onRoom : undefined}>
        {props.onBack && props.backLabel && !collapsed ? (
          <BackLink label={props.backLabel} onPress={props.onBack} />
        ) : null}
        {props.above && !collapsed ? props.above : null}
        {props.kicker && !collapsed ? (
          <Text variant="small" color="muted" style={{ marginBottom: 2 }}>
            {props.kicker}
          </Text>
        ) : null}
        <Text
          // Its own node per form: the size set on it must not stay in the narrow bar.
          key={oneLine ? 'one-line' : 'title'}
          ref={titleRef}
          variant={collapsed ? 'cardTitle' : isPhone ? 'title' : 'display'}
          heading
          numberOfLines={collapsed || oneLine ? 1 : undefined}
          testID={props.testID ?? 'screen-title'}
        >
          {props.title}
        </Text>
        {props.subtitle && (!collapsed || props.subtitleStays) ? (
          <Text
            variant={collapsed ? 'caption' : 'small'}
            color="muted"
            // With titleOneLine the subtitle keeps one line too: beside many buttons a long
            // greeting wrapped and moved everything below (spec 0020, AC-009).
            numberOfLines={collapsed || oneLine ? 1 : undefined}
            style={{ marginTop: collapsed ? 0 : 4 }}
            testID={props.testID ? `${props.testID}-subtitle` : undefined}
          >
            {props.subtitle}
          </Text>
        ) : null}
      </View>
      {props.right ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>{props.right}</View>
      ) : null}
    </View>
  );
}

const TITLE_BAR_GAP = 12;

/**
 * The header of `titleOnScroll`: back, the title once `showTitle`, the buttons. With `fade` (a
 * phone page with its own big title) the title always stands in the row, one line cut with "…",
 * and only fades in and out: the bar keeps its height, so nothing below it moves and no frame
 * shows the title big (spec 0056, REQ-009). Otherwise, when the buttons leave the title too little
 * room (the edit mode's "Abbrechen" and "Speichern" on a phone), the title takes a line of its own
 * below them instead of shrinking to "Q…" (review 0003).
 */
function TitleBar(props: ScreenHeaderProps & { showTitle: boolean; fade: boolean }) {
  const reduced = useReducedMotion();
  const {
    ownLine: titleBelow,
    onRow,
    titleRef,
    onTitle,
    onAction,
  } = useTitleFit({ padding: 0, gap: TITLE_BAR_GAP, actions: 2 });
  const text = (
    <Text
      ref={titleRef}
      variant="cardTitle"
      heading
      numberOfLines={1}
      testID={props.testID ?? 'screen-title'}
    >
      {props.title}
    </Text>
  );
  const fading = props.fade ? (
    <View
      key="title"
      aria-hidden={!props.showTitle}
      pointerEvents={props.showTitle ? 'auto' : 'none'}
      style={[
        { flex: 1, minWidth: 0, opacity: props.showTitle ? 1 : 0 },
        reduced ? null : TITLE_FADE,
      ]}
    >
      {text}
    </View>
  ) : null;
  const title =
    !props.fade && props.showTitle ? (
      // Keyed by the text: a new title is measured anew, even where its box keeps its size.
      <View key={`title-${props.title}`} style={{ flex: 1, minWidth: 0 }} onLayout={onTitle}>
        {text}
      </View>
    ) : null;
  const ownLine = title !== null && titleBelow;
  return (
    <View style={{ paddingTop: 8, paddingBottom: 8, gap: 4 }}>
      <View
        onLayout={onRow}
        style={{ flexDirection: 'row', alignItems: 'center', gap: TITLE_BAR_GAP, minHeight: 44 }}
      >
        <View onLayout={onAction(0)}>
          {props.onBack ? (
            props.backLabel ? (
              // BackLink aligns itself to the start; the wrapper centres it in the row.
              <View>
                <BackLink label={props.backLabel} onPress={props.onBack} />
              </View>
            ) : (
              <View style={{ marginLeft: -8 }}>
                <IconButton icon="arrow-left" label="Zurück" onPress={props.onBack} testID="back" />
              </View>
            )
          ) : null}
        </View>
        {fading ??
          (ownLine ? (
            <View key="spacer" style={{ flex: 1 }} />
          ) : (
            (title ?? <View key="spacer" style={{ flex: 1 }} />)
          ))}
        <View onLayout={onAction(1)}>
          {props.right || props.rightAtTop ? (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              {props.rightAtTop && !(props.fade && props.showTitle) ? (
                <View style={[AT_TOP_ROW, props.fade ? AT_TOP_OVER_TITLE : null]}>
                  {props.rightAtTop}
                </View>
              ) : null}
              {props.right}
            </View>
          ) : null}
        </View>
      </View>
      {ownLine ? <View style={{ flexDirection: 'row' }}>{title}</View> : null}
    </View>
  );
}

const AT_TOP_ROW: ViewStyle = { flexDirection: 'row', alignItems: 'center', gap: 8 };
/** Over the invisible title's end: the title keeps its width, so it never fades as "Bru…". */
const AT_TOP_OVER_TITLE: ViewStyle = { position: 'absolute', right: '100%', marginRight: 8 };

/** On the web: the bar's title fades, short and only in opacity (spec 0056, REQ-009). */
const TITLE_FADE = (
  Platform.OS === 'web'
    ? {
        transitionProperty: 'opacity',
        transitionDuration: '150ms',
        transitionTimingFunction: 'ease-out',
      }
    : null
) as ViewStyle | null;

/** "‹ Kalender": back with the name of the page it leads to (spec 0010, AC-025, AC-039). */
function BackLink(props: { label: string; onPress: () => void }) {
  const theme = useTheme();
  return (
    <Pressable
      testID="back"
      accessibilityRole="button"
      accessibilityLabel={`Zurück: ${props.label}`}
      onPress={props.onPress}
      hitSlop={8}
      style={(state) => {
        const { pressed, focused } = state as { pressed: boolean; focused?: boolean };
        return [
          {
            flexDirection: 'row',
            alignItems: 'center',
            alignSelf: 'flex-start',
            gap: 2,
            minHeight: 32,
            marginLeft: -6,
            paddingRight: 6,
            borderRadius: theme.shape.radius.control,
            opacity: pressed ? 0.6 : 1,
          },
          keyboardFocusRing(theme, focused),
        ];
      }}
    >
      <Icon name="chevron-left" size={20} color="accent" />
      <Text variant="smallStrong" color="accent" testID="back-label">
        {props.label}
      </Text>
    </Pressable>
  );
}

export interface NavItem {
  key: string;
  label: string;
  icon: IconName;
  tone?: Tone;
  /**
   * Spec 0067, decision 35: the agent's tab in "KI zuerst" — icon and label in its own tone
   * (`tone`), chosen a bolder label and a slightly bigger icon, never the pill of the others.
   */
  featured?: boolean;
}

export interface TabBarProps {
  items: NavItem[];
  activeKey: string;
  onSelect: (key: string) => void;
}

/** Bottom navigation for phones. */
export function TabBar(props: TabBarProps) {
  const theme = useTheme();
  const bottom = useBottomInset();
  // While typing the tab bar gives its room to the page (spec 0032, AC-001).
  const keyboard = useKeyboard();
  const c = theme.colors;
  if (keyboard.open) return null;
  return (
    <View
      accessibilityRole="tablist"
      style={{
        flexDirection: 'row',
        height: TAB_BAR_HEIGHT + bottom,
        paddingBottom: bottom,
        paddingTop: 7,
        paddingHorizontal: 6,
        backgroundColor: c.barBg,
        borderTopWidth: 1,
        borderTopColor: c.border,
      }}
    >
      {props.items.map((item) => {
        const active = item.key === props.activeKey;
        const featured = item.featured === true;
        // "Frisch" marks the active tab with an ink pill, never with an area colour (D4).
        const pill = active && !featured && theme.shape.tabActive === 'pill';
        const Glyph = icons[item.icon];
        const own = featured ? c.tones[item.tone ?? 'ki'].fg : undefined;
        const tint = own ?? (pill ? c.onAccent : active ? c.accent : c.textMuted);
        return (
          <Pressable
            key={item.key}
            testID={`tab-${item.key}`}
            accessibilityRole="tab"
            accessibilityLabel={item.label}
            accessibilityState={{ selected: active }}
            // react-native-web ignores accessibilityState.
            aria-selected={active}
            onPress={() => props.onSelect(item.key)}
            style={(state) => [
              {
                flex: 1,
                alignItems: 'center',
                gap: 3,
                opacity: state.pressed ? 0.6 : 1,
                borderRadius: 12,
              },
              keyboardFocusRing(theme, (state as { focused?: boolean }).focused),
            ]}
          >
            <View
              style={{
                height: 30,
                paddingHorizontal: 14,
                borderRadius: 15,
                alignItems: 'center',
                justifyContent: 'center',
                // Spec 0070, AC-045: themes without the ink pill mark the active tab with a soft
                // accent ground, as the sidebar does; a tint alone was too faint in "Wolke".
                backgroundColor: pill
                  ? c.accent
                  : active && !featured
                    ? c.accentSoft
                    : 'transparent',
              }}
            >
              <Glyph
                size={featured && active ? 27 : 24}
                color={tint}
                strokeWidth={featured && active ? theme.shape.stroke + 0.5 : theme.shape.stroke}
              />
            </View>
            <Text
              variant="tab"
              style={
                own
                  ? { color: own, fontWeight: active ? '800' : '600' }
                  : active
                    ? { color: pill ? c.text : c.accent, fontWeight: '700' }
                    : { color: c.textMuted }
              }
            >
              {item.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export interface SidebarEntry {
  key: string;
  label: string;
  icon: IconName;
  active?: boolean;
  onPress: () => void;
  testID?: string;
}

/** A titled group below the areas, e.g. "Verwalten"; its blocks are split by fine lines. */
export interface SidebarGroup {
  key: string;
  title: string;
  blocks: SidebarEntry[][];
  /** Extra content after the entries, e.g. a switch. */
  extra?: ReactNode;
}

export interface SidebarProps extends TabBarProps {
  /** Household name at the top, with ▾. */
  brand: string;
  /** Accessible name of the brand button, e.g. "WG, Haushalt wechseln". */
  brandLabel: string;
  onBrandPress?: () => void;
  /** Fixed content right below the areas, e.g. the assistant button. */
  belowItems?: ReactNode;
  /** Groups below the areas; only this part scrolls on a low window (spec 0005, AC-053). */
  groups?: SidebarGroup[];
  /** testID of the scrolling part. */
  groupsTestID?: string;
  /** Bottom area, e.g. the profile entry. */
  footer?: ReactNode;
}

/**
 * Side navigation for tablet and desktop (spec 0005, REQ-010): household name with ▾, the five
 * areas, titled groups ("Verwalten") and a footer. The active entry is marked neutrally in
 * `accentSoft`, also in "Frisch", where area colours belong to the screen, not the navigation.
 */
export function Sidebar(props: SidebarProps) {
  const hover = useHover();
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const c = theme.colors;
  return (
    <View
      style={{
        width: SIDEBAR_WIDTH,
        paddingTop: insets.top + 24,
        paddingBottom: 18,
        backgroundColor: theme.shape.section === 'grouped' ? c.surfaceSunken : c.barBg,
        borderRightWidth: 1,
        borderRightColor: c.border,
      }}
    >
      <View style={{ paddingHorizontal: 14, gap: 4 }}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={props.brandLabel}
          onPress={props.onBrandPress}
          testID="sidebar-brand"
          style={(state) => {
            const { hovered, focused } = state as { hovered?: boolean; focused?: boolean };
            return [
              {
                flexDirection: 'row',
                alignItems: 'center',
                gap: 10,
                minHeight: 44,
                paddingHorizontal: 10,
                marginBottom: 12,
                borderRadius: theme.shape.radius.control,
                backgroundColor: hover(hovered) ? c.surfaceSunken : 'transparent',
              },
              keyboardFocusRing(theme, focused),
            ];
          }}
        >
          <Icon name="house" size={22} color="accent" />
          <Text variant="cardTitle" numberOfLines={1} style={{ flex: 1 }}>
            {props.brand}
          </Text>
          <Icon name="chevron-down" size={18} color="muted" />
        </Pressable>
        <View accessibilityRole="tablist" style={{ gap: 4 }}>
          {props.items.map((item) => (
            <SidebarRow
              key={item.key}
              tab
              entry={{
                key: item.key,
                label: item.label,
                icon: item.icon,
                active: item.key === props.activeKey,
                onPress: () => props.onSelect(item.key),
                testID: `nav-${item.key}`,
              }}
            />
          ))}
        </View>
        {props.belowItems}
      </View>

      <ScrollView
        style={{ flex: 1, marginTop: 20 }}
        contentContainerStyle={{ paddingHorizontal: 14, paddingBottom: 12, gap: 20 }}
        showsVerticalScrollIndicator={false}
        testID={props.groupsTestID}
      >
        {props.groups?.map((group) => (
          <View key={group.key}>
            <Text
              variant="caption"
              color="muted"
              style={{ paddingHorizontal: 12, marginBottom: 6, textTransform: 'uppercase' }}
            >
              {group.title}
            </Text>
            {group.blocks.map((block, index) => (
              <View key={index} style={{ gap: 2 }}>
                {index > 0 ? (
                  <View style={{ marginVertical: 8, marginHorizontal: 12 }}>
                    <Divider />
                  </View>
                ) : null}
                {block.map((entry) => (
                  <SidebarRow key={entry.key} entry={entry} />
                ))}
              </View>
            ))}
            {group.extra}
          </View>
        ))}
      </ScrollView>

      {props.footer ? (
        <View style={{ paddingHorizontal: 14, paddingTop: 8 }}>{props.footer}</View>
      ) : null}
    </View>
  );
}

/** One row of the sidebar: an area (role tab) or a page in a group (a link). */
function SidebarRow(props: { entry: SidebarEntry; tab?: boolean }) {
  const hover = useHover();
  const theme = useTheme();
  const c = theme.colors;
  const { entry } = props;
  const active = !!entry.active;
  const Glyph = icons[entry.icon];
  // Themes whose accent is ink ("Frisch") keep the label in ink; others use the accent.
  const activeFg = c.accent === c.text ? c.text : c.accent;
  return (
    <Pressable
      testID={entry.testID}
      accessibilityRole={props.tab ? 'tab' : 'link'}
      accessibilityLabel={entry.label}
      accessibilityState={props.tab ? { selected: active } : undefined}
      aria-selected={props.tab ? active : undefined}
      aria-current={!props.tab && active ? 'page' : undefined}
      onPress={entry.onPress}
      style={(state) => {
        const { hovered, focused } = state as { hovered?: boolean; focused?: boolean };
        return [
          {
            flexDirection: 'row',
            alignItems: 'center',
            gap: 12,
            minHeight: props.tab ? 46 : 44,
            paddingHorizontal: 12,
            borderRadius: theme.shape.radius.control,
            backgroundColor: active
              ? c.accentSoft
              : hover(hovered)
                ? c.surfaceSunken
                : 'transparent',
          },
          keyboardFocusRing(theme, focused),
        ];
      }}
    >
      <Glyph
        size={props.tab ? 21 : 19}
        color={active ? activeFg : c.textMuted}
        strokeWidth={theme.shape.stroke}
      />
      <Text
        variant={active ? 'bodyStrong' : 'rowTitle'}
        numberOfLines={1}
        style={{ flex: 1, color: active ? activeFg : c.textMuted }}
      >
        {entry.label}
      </Text>
    </Pressable>
  );
}

export interface FabProps {
  icon: IconName;
  label: string;
  onPress: () => void;
  /** Distance from the bottom edge of its container. */
  bottom?: number;
  /** Distance from the right edge (16 by default). */
  right?: number;
  /** The red circle with a number at its top right (spec 0070, AC-036), e.g. "3" or "9+". */
  badge?: string;
  testID?: string;
}

/** A floating round button: the assistant on phones, the "Auswahl" of "Erleben" (spec 0070). */
export function Fab(props: FabProps) {
  const theme = useTheme();
  const c = theme.colors;
  return (
    <Pressable
      testID={props.testID ?? 'assistant-open'}
      accessibilityRole="button"
      accessibilityLabel={props.label}
      onPress={props.onPress}
      style={(state) => [
        {
          position: 'absolute',
          right: props.right ?? 16,
          bottom: props.bottom ?? 16,
          width: 58,
          height: 58,
          borderRadius: theme.shape.radius.fab,
          backgroundColor: c.fabBg,
          alignItems: 'center',
          justifyContent: 'center',
          opacity: state.pressed ? 0.8 : 1,
          boxShadow: '0px 6px 18px rgba(0,0,0,0.22), 0px 1px 3px rgba(0,0,0,0.18)',
        },
        keyboardFocusRing(theme, (state as { focused?: boolean }).focused),
      ]}
    >
      <ToneContext.Provider value={{ fg: c.fabText }}>
        <Icon name={props.icon} size={26} />
      </ToneContext.Provider>
      {props.badge === undefined ? null : (
        <CountBadge
          count={props.badge}
          placement="fab"
          testID={`${props.testID ?? 'assistant-open'}-badge`}
        />
      )}
    </Pressable>
  );
}

/** A bar fixed above the tab bar that holds an input, e.g. "Artikel hinzufügen". */
export function ComposerBar(props: {
  children?: ReactNode;
  /** Spec 0067: the agent's slim bar, so the chat stays in view while typing. */
  dense?: boolean;
  /** Spec 0069 (Gemini): no bar of its own; the field floats over the page. */
  floating?: boolean;
  testID?: string;
}) {
  const theme = useTheme();
  const { isPhone } = useBreakpoint();
  const padding = props.dense ? 8 : 10;
  return (
    <View
      testID={props.testID}
      pointerEvents={props.floating ? 'box-none' : 'auto'}
      style={{
        backgroundColor: props.floating ? 'transparent' : theme.colors.barBg,
        ...(props.floating ? {} : { borderTopWidth: 1, borderTopColor: theme.colors.border }),
        paddingHorizontal: isPhone ? theme.shape.gutter : WIDE_GUTTER,
        paddingTop: padding,
        paddingBottom: padding,
        gap: 8,
      }}
    >
      <View
        pointerEvents={props.floating ? 'box-none' : 'auto'}
        style={{
          width: '100%',
          maxWidth: CONTENT_MAX_WIDTH,
          alignSelf: 'center',
          gap: 8,
        }}
      >
        {props.children}
      </View>
    </View>
  );
}
