import type { Id } from '@housekeeping/core';
import { clampPanel, SplitHandle, useBreakpoint, useTheme } from '@housekeeping/ui';
import { useIsFocused } from 'expo-router';
import { createContext, useContext, useState, type ReactNode } from 'react';
import { Modal, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ActivityDetail, type ActivityWindow } from '@/features/activities/activity-detail';
import { useOpenActivity } from '@/features/activities/navigation';
import { RecipeDetail } from '@/features/recipes/recipe-detail';
import { useOpenRecipe } from '@/features/recipes/navigation';
import { RestaurantDetail, type RestaurantWindow } from '@/features/restaurants/restaurant-detail';
import { useOpenRestaurant } from '@/features/restaurants/navigation';
import { useSettings } from '@/lib/settings';
import { LocalPageParams } from '@/lib/url-state';

// Spec 0067, decision 29 (preview 28.11.): the household's own entries opened from the chat stay
// beside it — on the phone a window over the whole chat (closing it returns to the same place of
// the chat, like the Maps link), on wider screens a panel to the right of the chat; another card
// replaces the panel. Outside the agent page the entries open as usual.

export interface OpenTarget {
  kind: 'recipe' | 'collection' | 'restaurant' | 'activity';
  id: Id;
  /**
   * Opens the entry anew even when it is shown already: "Änderung ansehen" of a second change
   * card for the recipe beside the chat must start "Mit KI ändern" again (review D, 28.11.).
   */
  again?: number;
}

const OpenContext = createContext<
  { open: (target: OpenTarget) => void; beside?: OpenTarget } | undefined
>(undefined);

/** The entry standing beside the chat, to mark its card; none on phones, where it covers the chat. */
export const useOpenedBeside = (): OpenTarget | undefined => useContext(OpenContext)?.beside;

/** Opens an entry: beside the chat on the agent page, otherwise its own page. */
export function useAgentOpen(): (target: OpenTarget) => void {
  const inChat = useContext(OpenContext);
  const openRecipe = useOpenRecipe();
  const openRestaurant = useOpenRestaurant();
  const openActivity = useOpenActivity();
  return (target) => {
    if (inChat) inChat.open(target);
    else if (target.kind === 'restaurant') openRestaurant(target.id);
    else if (target.kind === 'activity') openActivity(target.id);
    else openRecipe(target.id);
  };
}

/** The panel beside the chat on wide screens until it is dragged, and after a double click. */
const PANEL_WIDTH = 560;
/** Spec 0075, REQ-016: the chat keeps 400 px, the entry 420 px. */
const LIMITS = { minMain: 400, minPanel: 420 };

function Detail(props: {
  target: OpenTarget;
  onClose: () => void;
  onOpen: (target: OpenTarget) => void;
}) {
  const [placeWindow, setPlaceWindow] = useState<RestaurantWindow | ActivityWindow | undefined>();
  const { target } = props;
  if (target.kind === 'restaurant')
    return (
      <RestaurantDetail
        restaurantId={target.id}
        onClose={props.onClose}
        window={placeWindow}
        onWindow={setPlaceWindow}
        onDeleted={props.onClose}
        onOpen={(id) => props.onOpen({ kind: 'restaurant', id })}
      />
    );
  if (target.kind === 'activity')
    return (
      <ActivityDetail
        activityId={target.id}
        onClose={props.onClose}
        window={placeWindow}
        onWindow={setPlaceWindow}
        onDeleted={props.onClose}
        onOpen={(id) => props.onOpen({ kind: 'activity', id })}
      />
    );
  return <RecipeDetail recipeId={target.id} onBack={props.onClose} backLabel="AI Agent" quick />;
}

/**
 * The chat with its entry viewer: `children` is the chat page; an opened entry shows as a window
 * (phone) or a panel beside it.
 */
export function AgentOpenHost(props: {
  children: ReactNode;
  opened: OpenTarget | undefined;
  onOpened: (target: OpenTarget | undefined) => void;
  /** The width of the chat beside an entry (and without one). */
  onChatWidth: (width: number) => void;
}) {
  const { isPhone } = useBreakpoint();
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const { opened, onOpened: setOpened } = props;
  const settings = useSettings();
  const [total, setTotal] = useState(0);
  const [dragged, setDragged] = useState<number | undefined>();
  const panel = clampPanel(dragged ?? settings.agentPanelWidth ?? PANEL_WIDTH, total, LIMITS);
  const keep = (width: number | undefined) => {
    setDragged(undefined);
    settings.update({
      agentPanelWidth: width === undefined ? undefined : clampPanel(width, total, LIMITS),
    });
  };
  // "Kochen" in the window leads to a page of its own: the window goes meanwhile and is back with
  // the chat; it would lie over that page (spec 0075, AC-004).
  const focused = useIsFocused();
  const close = () => setOpened(undefined);
  // Spec 0088, REQ-005: on phones the window slides down with the entry still in it; emptied at
  // once, it went down blank and the chat under it showed late.
  const [leaving, setLeaving] = useState<OpenTarget | undefined>();
  if (opened && leaving !== opened) setLeaving(opened);
  const inWindow = isPhone ? (opened ?? leaving) : opened;
  const detail = inWindow ? (
    // The details of a quick view have no scrolling of their own (spec 0069, AC-014).
    <ScrollView
      key={`${inWindow.kind}-${inWindow.id}-${inWindow.again ?? 0}`}
      style={{ flex: 1 }}
      contentContainerStyle={{ paddingTop: 8, paddingBottom: 96 }}
      keyboardShouldPersistTaps="handled"
      showsVerticalScrollIndicator={false}
    >
      <LocalPageParams>
        <Detail target={inWindow} onClose={close} onOpen={setOpened} />
      </LocalPageParams>
    </ScrollView>
  ) : null;
  return (
    <OpenContext.Provider value={{ open: setOpened, beside: isPhone ? undefined : opened }}>
      {isPhone ? (
        <>
          {props.children}
          <Modal
            visible={opened !== undefined && focused}
            animationType="slide"
            onRequestClose={close}
            onDismiss={() => setLeaving(undefined)}
            transparent={false}
          >
            <View
              style={{
                flex: 1,
                backgroundColor: theme.colors.bg,
                paddingTop: insets.top,
                paddingHorizontal: theme.shape.gutter,
              }}
              testID="agent-open-window"
            >
              {detail}
            </View>
          </Modal>
        </>
      ) : (
        <View
          style={{ flex: 1, flexDirection: 'row' }}
          onLayout={(event) => setTotal(event.nativeEvent.layout.width)}
        >
          <View
            style={{ flex: 1, minWidth: 0 }}
            onLayout={(event) => props.onChatWidth(event.nativeEvent.layout.width)}
            testID="agent-chat-pane"
          >
            {props.children}
          </View>
          {detail ? (
            <SplitHandle
              width={panel}
              min={LIMITS.minPanel}
              max={clampPanel(Number.MAX_SAFE_INTEGER, total, LIMITS)}
              label="Breite von Chat und Eintrag"
              onChange={setDragged}
              onDone={keep}
              onReset={() => keep(undefined)}
              testID="agent-split"
            />
          ) : null}
          {detail ? (
            <View
              testID="agent-open-panel"
              style={{
                width: panel,
                paddingHorizontal: 24,
                backgroundColor: theme.colors.bg,
              }}
            >
              {detail}
            </View>
          ) : null}
        </View>
      )}
    </OpenContext.Provider>
  );
}
