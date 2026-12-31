import {
  addPlanEntry,
  useArticlesById,
  useCurrentMemberId,
  useHousehold,
  useMembers,
  useRecipe,
  useRecipeBook,
  useToday,
} from '@housekeeping/api';
import {
  cookedToday,
  cookingIngredients,
  cookingKey,
  cookingStepFromParam,
  defaultPlanChoice,
  flatGroups,
  groupIngredients,
  ingredientArticleName,
  ingredientLine,
  isTimerFinished,
  isTimerRunning,
  leaveCookingPrompt,
  otherStepTimers,
  pauseStepTimer,
  resetStepTimer,
  servingsLabel,
  slotSideFor,
  startStepTimer,
  stepsForVariants,
  stepTimerLabel,
  timersToRing,
  videoLabel,
  type Id,
  type Recipe,
  type RecipeIngredient,
  type RecipeVideo,
  type StepTimers,
} from '@housekeeping/core';
import {
  Button,
  Chip,
  EmptyState,
  expandableA11y,
  focusMark,
  focusQuietly,
  Icon,
  List,
  ListRow,
  Menu,
  READING_WIDTH,
  returnFocusWhenShown,
  Row,
  Screen,
  Stack,
  SwipeArea,
  Text,
  toast,
  useBreakpoint,
  useToastClearance,
  useBottomInset,
  useWakeLock,
  Unfold,
  useBackLayer,
} from '@housekeeping/ui';
import { Redirect, useIsFocused, useRouter } from 'expo-router';
import {
  useEffect,
  useEffectEvent,
  useRef,
  useState,
  type ComponentRef,
  type ReactNode,
} from 'react';
import { Platform, Pressable, View } from 'react-native';

import { usePlanHistory } from '@/features/meal-plan/series-entries';
import { ConfirmDialog, confirmFirst } from '@/features/shell/confirm-dialog';
import { errorMessage, FAILED_MESSAGE } from '@/features/shell/error-message';
import { useOnlineOnly } from '@/features/shell/offline';
import { ringChime, unlockChime } from '@/lib/chime';
import { usePageParams } from '@/lib/url-state';

import { cookedTodayEntry } from './cooked-today-entry';
import { IngredientGroupTree } from './ingredient-group-tree';
import { VideoPlayer } from './recipe-video';
import { ServingsStepper } from './servings-stepper';

/**
 * Cooking mode (spec 0023, REQ-010): one step per screen as calm reading text, the ingredients of
 * the variant beside it from 1100 px, below it on phones and tablets (open at the start, the head
 * folds them). Timers keep running on other steps and ring when they run out (spec 0056,
 * REQ-007); the screen stays awake. "Fertig" on the last step asks "Heute gekocht eintragen?"
 * while today counts nothing as cooked (REQ-008). Full screen on phones, the sidebar stays on
 * wider screens (spec 0005, D5).
 */
export function CookingScreen() {
  // Step, variant and portions stand in the address, so a reload cooks on (spec 0019, REQ-015).
  const { params, replace } = usePageParams('kochen');
  const router = useRouter();
  const id = params.id;
  const recipe = useRecipe(id);

  const leave = () => {
    if (router.canGoBack()) router.back();
    else if (id) router.replace({ pathname: '/rezept/[id]', params: { id } });
    else router.replace('/erleben');
  };

  if (!recipe) {
    return (
      <Screen testID="cooking-screen">
        <EmptyState icon="book-open" title="Dieses Rezept gibt es nicht mehr">
          <Button
            label="Zu Essen"
            onPress={() => router.replace('/erleben')}
            testID="cooking-not-found-back"
          />
        </EmptyState>
      </Screen>
    );
  }
  // A collection has no cooking mode: its address leads to its page (spec 0009, E13).
  if (recipe.kind === 'collection') {
    return <Redirect href={{ pathname: '/rezept/[id]', params: { id: recipe.id } }} />;
  }
  return (
    <Cooking
      recipe={recipe}
      variantParam={params.variante}
      servings={params.portionen ?? recipe.servings}
      // Like on the recipe page, the recipe's own portions stay out of the address (spec 0095,
      // REQ-006); they count only for this cooking mode.
      onServings={(value) => replace({ portionen: value === recipe.servings ? undefined : value })}
      step={params.schritt}
      // The first step is the default and stays out of the address.
      onStep={(index) => replace({ schritt: index > 0 ? index + 1 : undefined })}
      onLeave={leave}
    />
  );
}

function Cooking(props: {
  recipe: Recipe;
  variantParam: string | undefined;
  /** The portions chosen on the recipe page (spec 0018, AC-004) or with the stepper here. */
  servings: number;
  onServings: (value: number) => void;
  /** `schritt` from the address, 1-based; beyond the last gives the last (AC-046). */
  step: number | undefined;
  onStep: (index: number) => void;
  onLeave: () => void;
}) {
  const { recipe } = props;
  const { isPhone, bp } = useBreakpoint();
  // Two columns from 1100 px (spec 0023, Decision 4): the tablet in portrait has too little room.
  const twoColumns = bp === 'desktop';
  // Above the home bar with its gap (spec 0029, REQ-002).
  const bottomEdge = useBottomInset();
  const variant = recipe.variants.find((candidate) => candidate.id === props.variantParam);
  const steps = stepsForVariants(recipe, variant ? [variant.id] : undefined);
  const ingredients = cookingIngredients(recipe, variant?.id, props.servings);
  const index = cookingStepFromParam(props.step, steps.length);
  const setIndex = props.onStep;
  // Open at the start; the state stays while paging, not when the cooking mode opens again (AC-039).
  const [ingredientsOpen, setIngredientsOpen] = useState(true);
  // Timers keep running on other steps and end with the cooking mode (Decision 5).
  const [timers, setTimers] = useState<StepTimers>({});
  const now = useClock(Object.values(timers).some((timer) => timer.startedAt !== undefined));
  // No tab bar here: the toast stands above the step buttons (AC-024).
  const [footerHeight, setFooterHeight] = useState<number | undefined>();
  useToastClearance(footerHeight === undefined ? undefined : footerHeight - bottomEdge);
  // Only while it is the page on screen, not while a page lies above it.
  const focused = useIsFocused();
  useWakeLock(focused);
  const step = steps[Math.min(index, steps.length - 1)];
  const last = index >= steps.length - 1;
  const others = otherStepTimers(timers, step?.id, now);
  // The portions stand in the head and at the stepper (spec 0095, REQ-006), not a third time.
  const ingredientsTitle = 'Zutaten';
  // Spec 0046, AC-016: a saved video plays on the whole screen over the step.
  const [playing, setPlaying] = useState<RecipeVideo>();
  const videos = recipe.videos;
  useTimerChime(timers, now);
  const cooked = useCookedToday(recipe, variant?.id, props.servings, props.onLeave);
  // Spec 0196, REQ-002: the timers end with the cooking mode, so "Fertig" asks while one runs.
  const unlessTimerRuns = (leave: () => void) => () => {
    const prompt = leaveCookingPrompt(timers, Date.now());
    if (!prompt) {
      leave();
      return;
    }
    confirmFirst({
      ...prompt,
      needsNetwork: false,
      onConfirm: leave,
      testID: 'cook-leave-timer',
    });
  };
  // Spec 0203, REQ-001 (L12-03): the browser's Back, Android's back gesture and the swipe from the
  // edge ask like "Fertig" while a timer runs; without one they leave at once as before.
  const timerRuns = leaveCookingPrompt(timers, now) !== undefined;
  useBackLayer(focused && timerRuns, unlessTimerRuns(props.onLeave));
  // Spec 0209, REQ-004 (Y13-03): Escape leaves like ✕, the arrows page.
  useCookingKeys(index, steps.length, setIndex, unlessTimerRuns(props.onLeave));
  const title = useCookingFocus();
  // Spec 0203, REQ-002 (L12-05): on the last step both "Fertig" do the same, asking "Heute gekocht
  // eintragen?" where the one below does.
  const finish = unlessTimerRuns(last ? cooked.finish : props.onLeave);

  // One step's page; the steps beside it stand next to it while a finger moves it (spec 0116,
  // REQ-012, R-07).
  const stepPage = (at: number) => {
    const shown = steps[at];
    if (!shown) return null;
    return (
      <Stack gap={20} style={{ maxWidth: READING_WIDTH }}>
        <Text variant="smallStrong" color="accent" testID="cook-step-index">
          Schritt {at + 1} von {steps.length}
        </Text>
        {/* The step is reading text in the font of the controls, no heading (AC-037). */}
        <Text variant={twoColumns ? 'readingLarge' : 'reading'} selectable testID="cook-step-text">
          {shown.text}
        </Text>
        {shown.timerMinutes ? (
          <StepTimerControl
            stepId={shown.id}
            stepNumber={at + 1}
            minutes={shown.timerMinutes}
            timers={timers}
            now={now}
            onChange={setTimers}
          />
        ) : null}
      </Stack>
    );
  };
  // A swipe on the step pages like "Zurück" and "Weiter" (code review 03.12.; spec 0016, REQ-006);
  // in one column also on the ingredients below the step (spec 0197, REQ-013).
  const swipeStep = (page: (at: number) => ReactNode) => (
    <SwipeArea
      onSwipe={(direction) => setIndex(Math.min(steps.length - 1, Math.max(0, index + direction)))}
      // Before the first and after the last step the page only gives a little (spec 0090).
      canSwipe={(direction) => index + direction >= 0 && index + direction < steps.length}
      neighbours={{ page: index, render: (direction) => page(index + direction) }}
      testID="cook-step-swipe"
    >
      {page(index)}
    </SwipeArea>
  );
  const stepPart = step ? (
    swipeStep(stepPage)
  ) : (
    <EmptyState
      icon="chef-hat"
      title="Noch keine Schritte"
      text="Für dieses Rezept ist noch keine Zubereitung hinterlegt."
      testID="cook-no-steps"
    >
      <Button label="Zurück zum Rezept" onPress={props.onLeave} />
    </EmptyState>
  );

  const ingredientList =
    ingredients.length > 0 ? <CookingIngredients ingredients={ingredients} /> : null;
  // Spec 0095, REQ-006: the stepper of the recipe page; amounts and "Heute gekocht" follow it.
  const stepper = <ServingsStepper value={props.servings} onChange={props.onServings} />;
  // One column: the ingredients fold under the step.
  const ingredientsColumn = (
    <View>
      <Row justify="space-between" gap={8} wrap>
        <Pressable
          accessibilityRole="button"
          {...expandableA11y(ingredientsTitle, ingredientsOpen, Platform.OS, {
            expanded: 'aufgeklappt',
            collapsed: 'zugeklappt',
          })}
          onPress={() => setIngredientsOpen(!ingredientsOpen)}
          style={{ flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 44 }}
          testID="cook-ingredients-toggle"
        >
          <Text variant="bodyStrong">{ingredientsTitle}</Text>
          <Icon name={ingredientsOpen ? 'chevron-up' : 'chevron-down'} size={18} color="muted" />
        </Pressable>
        {stepper}
      </Row>
      <Unfold open={ingredientsOpen}>
        <View style={{ marginTop: 4 }} testID="cook-ingredients">
          {ingredientList}
        </View>
      </Unfold>
    </View>
  );

  return (
    <Screen
      testID="cooking-screen"
      tone="essen"
      maxWidth={twoColumns ? WIDE_MAX_WIDTH : NARROW_MAX_WIDTH}
      clearFab={false}
      footer={
        steps.length > 0 ? (
          <View
            onLayout={(event) => setFooterHeight(Math.round(event.nativeEvent.layout.height))}
            style={{
              width: '100%',
              maxWidth: twoColumns ? WIDE_MAX_WIDTH : NARROW_MAX_WIDTH,
              alignSelf: 'center',
              paddingHorizontal: isPhone ? 16 : 36,
              paddingTop: 14,
              paddingBottom: 14 + bottomEdge,
            }}
          >
            <Row gap={12}>
              <View style={{ flex: 1 }}>
                <Button
                  label="Zurück"
                  icon="arrow-left"
                  variant="secondary"
                  full
                  disabled={index === 0}
                  onPress={() => setIndex(Math.max(0, index - 1))}
                  testID="cook-prev"
                />
              </View>
              <View style={{ flex: 1 }}>
                {last ? (
                  <Button label="Fertig" icon="check" full onPress={finish} testID="cook-done" />
                ) : (
                  <Button
                    label="Weiter"
                    icon="arrow-right"
                    full
                    onPress={() => setIndex(index + 1)}
                    testID="cook-next"
                  />
                )}
              </View>
            </Row>
          </View>
        ) : null
      }
    >
      <Row justify="space-between" style={{ marginBottom: 16 }}>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text variant="small" color="muted" numberOfLines={1} testID="cook-subtitle">
            {['Kochmodus', variant?.name, servingsLabel(props.servings)]
              .filter(Boolean)
              .join(' · ')}
          </Text>
          {/* The page's title (spec 0209, REQ-004, Y13-03): the focus starts here. */}
          <Text ref={title} variant="heading" heading level={1} numberOfLines={1}>
            {recipe.title}
          </Text>
        </View>
        <Row gap={8}>
          {videos.length === 1 ? (
            <Button
              label="Video"
              icon="film"
              variant="secondary"
              size="sm"
              onPress={() => setPlaying(videos[0])}
              testID="cook-video"
            />
          ) : videos.length > 1 ? (
            <Menu
              label="Video"
              accessibilityLabel="Video wählen"
              icon="film"
              options={videos.map((_, at) => ({
                value: String(at),
                label: videoLabel(at, videos.length),
              }))}
              onChange={(at) => setPlaying(videos[Number(at)])}
              testID="cook-video"
            />
          ) : null}
          {/* Full screen on phones, so "Fertig" is the way out (spec 0005, D5). */}
          <Button
            label="Fertig"
            variant="secondary"
            size="sm"
            hint="Kochmodus beenden"
            onPress={finish}
            testID="cook-close"
          />
        </Row>
      </Row>
      {playing ? (
        <VideoPlayer video={playing} title={recipe.title} onClose={() => setPlaying(undefined)} />
      ) : null}
      {cooked.dialog}

      {others.length > 0 ? (
        <View testID="cook-other-timers" style={{ marginBottom: 16 }}>
          <Row gap={8} wrap>
            {others.map((timer) => (
              <Chip
                key={timer.stepId}
                label={timer.label}
                selected
                onPress={() => {
                  const at = steps.findIndex((candidate) => candidate.id === timer.stepId);
                  if (at >= 0) setIndex(at);
                }}
                testID={`cook-other-timer-${timer.stepNumber}`}
              />
            ))}
          </Row>
        </View>
      ) : null}

      {twoColumns ? (
        <Row gap={40} align="flex-start">
          <View style={{ flex: 1, minWidth: 0 }}>{stepPart}</View>
          {ingredientList ? (
            <View
              role="complementary"
              aria-label={ingredientsTitle}
              style={{ width: SIDE_WIDTH }}
              testID="cook-ingredients"
            >
              <Row justify="space-between" gap={8} wrap style={{ marginBottom: 8 }}>
                <Text variant="bodyStrong">{ingredientsTitle}</Text>
                {stepper}
              </Row>
              {ingredientList}
            </View>
          ) : null}
        </Row>
      ) : step && ingredientList ? (
        // The ingredients are the same on every step: they move along with it.
        swipeStep((at) => (
          <Stack gap={32}>
            {stepPage(at)}
            {ingredientsColumn}
          </Stack>
        ))
      ) : (
        <Stack gap={32}>
          {stepPart}
          {ingredientList ? ingredientsColumn : null}
        </Stack>
      )}
    </Screen>
  );
}

const NARROW_MAX_WIDTH = 860;
const WIDE_MAX_WIDTH = 1200;
const SIDE_WIDTH = 340;

/**
 * The ingredients of the variant, scaled, without group first, then each group (REQ-004) with its
 * subgroups, in the order of the reading page (spec 0077, REQ-002). Each
 * group folds and unfolds; all are open whenever the cooking mode opens (spec 0073, REQ-001).
 */
function CookingIngredients(props: { ingredients: RecipeIngredient[] }) {
  const articlesById = useArticlesById();
  const [folded, setFolded] = useState<string[]>([]);
  const rows = (items: RecipeIngredient[]) => (
    <List>
      {items.map((ingredient) => (
        <ListRow
          key={ingredient.id}
          // The Hinweis after "·" ("Zwiebeln · fein gehackt"); the amount stands in front.
          title={ingredientLine(
            { prepNote: ingredient.prepNote },
            // Spec 0196, AC-008: "1 Zwiebel"; the amount is already scaled.
            ingredientArticleName(
              articlesById[ingredient.articleId]?.name ?? '',
              ingredient.amount,
            ),
          )}
          testID={`cook-ingredient-${ingredient.id}`}
          leading={
            <Text variant="bodyStrong" style={{ width: 76 }}>
              {ingredient.amount?.text ?? ''}
            </Text>
          }
        />
      ))}
    </List>
  );
  const parts = groupIngredients(props.ingredients);
  const groups = flatGroups(parts).flatMap((part) => part.group ?? []);
  return (
    <IngredientGroupTree
      groups={parts}
      folding={{
        isFolded: (group) => folded.includes(group),
        toggle: (group) =>
          setFolded((current) =>
            current.includes(group)
              ? current.filter((known) => known !== group)
              : [...current, group],
          ),
      }}
      testID={(group) => `cook-group-${groups.indexOf(group)}`}
    >
      {(part) => rows(part.items)}
    </IngredientGroupTree>
  );
}

/** The time, ticking every second while a timer runs (a timer started since counts from its start). */
function useClock(ticking: boolean): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!ticking) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [ticking]);
  return now;
}

/** A timer that runs out rings once, also on another step (spec 0056, REQ-007). */
function useTimerChime(timers: StepTimers, now: number): void {
  const finished = useRef<ReadonlySet<Id>>(new Set());
  useEffect(() => {
    const next = timersToRing(finished.current, timers, now);
    finished.current = next.finished;
    if (next.ring.length > 0) ringChime();
  }, [timers, now]);
}

/**
 * "Fertig" on the last step (spec 0056, REQ-008): without a plan entry of today that counts as
 * cooked it asks "Heute gekocht eintragen?"; "Eintragen" adds today's entry (Tageszeit and eaters
 * as "Einplanen" opens with, the portions and variant cooked), so "Zuletzt gekocht" says today.
 * Offline it leaves as before (AC-034).
 */
function useCookedToday(
  recipe: Recipe,
  variantId: Id | undefined,
  servings: number,
  onLeave: () => void,
): { finish: () => void; dialog: ReactNode } {
  const online = useOnlineOnly();
  const entries = usePlanHistory();
  const book = useRecipeBook();
  const today = useToday();
  const household = useHousehold();
  const members = useMembers();
  const me = useCurrentMemberId();
  const [asking, setAsking] = useState(false);
  const finish = () => {
    if (online.disabled || cookedToday(entries, book.collectionRecipes, recipe.id, today)) {
      onLeave();
      return;
    }
    setAsking(true);
  };
  const enter = (): string | undefined => {
    const choice = defaultPlanChoice(
      today,
      household.mealSlots,
      members,
      slotSideFor(recipe.course),
    );
    if (!choice.slotId) return FAILED_MESSAGE;
    try {
      addPlanEntry(
        cookedTodayEntry({
          today,
          slotId: choice.slotId,
          eaterIds: choice.eaterIds,
          recipeId: recipe.id,
          servings,
          variantId,
          cookId: me,
        }),
      );
    } catch (error) {
      return errorMessage(error, FAILED_MESSAGE);
    }
    setAsking(false);
    toast.show({ message: 'Heute gekocht eingetragen' });
    onLeave();
    return undefined;
  };
  const dialog = asking ? (
    <ConfirmDialog
      title="Heute gekocht eintragen?"
      message="Dann steht es heute im Kalender, und „Zuletzt gekocht“ stimmt."
      confirmLabel="Eintragen"
      cancelLabel="Nicht eintragen"
      onConfirm={enter}
      onCancel={() => {
        setAsking(false);
        onLeave();
      }}
      onDismiss={() => setAsking(false)}
      testID="cook-cooked-today"
    />
  ) : null;
  return { finish, dialog };
}

/** Arrow right = "Weiter", arrow left = "Zurück" on the web, unless typing or a window is open. */
/**
 * Spec 0209, REQ-004 (Y13-03): the cooking mode starts with the focus on its title (the "Kochen"
 * that opened it is gone with the page) and gives it back to that "Kochen" once the recipe page
 * shows again.
 */
function useCookingFocus() {
  const title = useRef<ComponentRef<typeof Text>>(null);
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof document === 'undefined') return undefined;
    const opener = focusMark(document.activeElement);
    const node = title.current as unknown;
    if (node instanceof HTMLElement) focusQuietly(node);
    return () => {
      if (opener) returnFocusWhenShown(opener);
    };
  }, []);
  return title;
}

function useCookingKeys(
  index: number,
  count: number,
  onStep: (index: number) => void,
  onLeave: () => void,
): void {
  const press = useEffectEvent((event: KeyboardEvent) => {
    const action = cookingKey(event.key, index, count);
    if (!action) return;
    // The arrows page as they go down; Escape acts as it comes up, like the windows of
    // react-native-web, so the question it may open does not take the same key as its own.
    if ('step' in action) {
      if (event.type === 'keydown') onStep(action.step);
    } else if (event.type === 'keyup') {
      onLeave();
    }
  });
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return;
    const onKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return;
      const target = event.target as { tagName?: string } | null;
      if (target?.tagName === 'INPUT' || target?.tagName === 'TEXTAREA') return;
      // A window, menu or question over the page handles its own Escape (and stops it).
      if (document.querySelector('[aria-modal="true"]')) return;
      press(event);
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('keyup', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('keyup', onKey);
    };
  }, []);
}

/**
 * The chip "Timer 35 Min" of a step (Start, Pause) and "Zurücksetzen" (AC-041): a countdown that
 * keeps running on other steps and rings when it runs out (spec 0056, REQ-007).
 */
function StepTimerControl(props: {
  stepId: string;
  stepNumber: number;
  minutes: number;
  timers: StepTimers;
  now: number;
  onChange: (timers: StepTimers) => void;
}) {
  const timer = props.timers[props.stepId];
  const running = isTimerRunning(timer, props.now);
  const finished = isTimerFinished(timer, props.now);
  const step = { stepId: props.stepId, stepNumber: props.stepNumber, minutes: props.minutes };
  return (
    <Row gap={8} wrap>
      <Chip
        label={stepTimerLabel(timer, props.minutes, props.now)}
        icon="timer"
        selected={running}
        onPress={() => {
          if (finished) props.onChange(resetStepTimer(props.timers, props.stepId));
          else if (running) props.onChange(pauseStepTimer(props.timers, props.stepId, Date.now()));
          else {
            // The tap allows the sound when the timer runs out (spec 0056, Entscheidung 8).
            unlockChime();
            props.onChange(startStepTimer(props.timers, step, Date.now()));
          }
        }}
        testID="cook-timer"
      />
      {timer && !finished ? (
        <Button
          label="Zurücksetzen"
          variant="link"
          size="sm"
          onPress={() => props.onChange(resetStepTimer(props.timers, props.stepId))}
          testID="cook-timer-reset"
        />
      ) : null}
    </Row>
  );
}
