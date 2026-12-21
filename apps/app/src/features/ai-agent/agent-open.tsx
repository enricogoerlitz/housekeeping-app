import { clampPanel, Sheet, SplitHandle, useBreakpoint, useTheme } from '@housekeeping/ui';
import { useIsFocused } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { ScrollView, View } from 'react-native';

import { ActivityDetail, type ActivityWindow } from '@/features/activities/activity-detail';
import { RecipeDetail } from '@/features/recipes/recipe-detail';
import { RestaurantDetail, type RestaurantWindow } from '@/features/restaurants/restaurant-detail';
import { ClosedByWindow } from '@/features/shell/closed-by-window';
import { useSettings } from '@/lib/settings';
import { LocalPageParams } from '@/lib/url-state';

import { OpenContext, type OpenTarget } from './agent-open-context';

// Spec 0067, decision 29 (preview 28.11.): the household's own entries opened from the chat stay
// beside it — on the phone a window over the whole chat (closing it returns to the same place of
// the chat, like the Maps link), on wider screens a panel to the right of the chat; another card
// replaces the panel. Outside the agent page the entries open as usual (`useAgentOpen` in
// `agent-open-context.tsx`).

/** The panel beside the chat on wide screens until it is dragged, and after a double click. */
const PANEL_WIDTH = 560;
/** Spec 0075, REQ-016: the chat keeps 400 px, the entry 420 px. */
const LIMITS = { minMain: 400, minPanel: 420 };

/** The window's title on phones (spec 0167, decision 7). */
const KIND_TITLES: Record<OpenTarget['kind'], string> = {
  recipe: 'Rezept',
  collection: 'Sammlung',
  restaurant: 'Restaurant',
  activity: 'Aktivität',
};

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
  return <RecipeDetail recipeId={target.id} onBack={props.onClose} backLabel="KI-Agent" quick />;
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
  // "Kochen" in the window leads to a page of its own: the window waits under it meanwhile and is
  // back with the chat; it would lie over that page (spec 0075, AC-004).
  const focused = useIsFocused();
  const close = () => setOpened(undefined);
  const key = opened ? `${opened.kind}-${opened.id}-${opened.again ?? 0}` : undefined;
  const entry = opened ? (
    // Another entry starts afresh, its own windows closed.
    <LocalPageParams key={key}>
      <Detail target={opened} onClose={close} onOpen={setOpened} />
    </LocalPageParams>
  ) : null;
  return (
    <OpenContext.Provider value={{ open: setOpened, beside: isPhone ? undefined : opened }}>
      {isPhone ? (
        <>
          {props.children}
          {/* Spec 0167, F-05: the central window, with its keyboard handling, dragging and
              leaving, instead of a `Modal` outside the app's layout; it slides down with the entry
              still in it (spec 0088, REQ-005) and leaves the chat where it was. */}
          <Sheet
            visible={opened !== undefined}
            suspended={!focused}
            onClose={close}
            title={opened ? KIND_TITLES[opened.kind] : ''}
            size="l"
            phoneShare={0.94}
            {...(key ? { contentKey: key } : {})}
            testID="agent-open-window"
          >
            <ClosedByWindow.Provider value>{entry}</ClosedByWindow.Provider>
          </Sheet>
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
          {entry ? (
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
          {entry ? (
            <View
              testID="agent-open-panel"
              style={{
                width: panel,
                paddingHorizontal: 24,
                backgroundColor: theme.colors.bg,
              }}
            >
              {/* The details of a quick view have no scrolling of their own (spec 0069, AC-014). */}
              <ScrollView
                key={key}
                style={{ flex: 1 }}
                contentContainerStyle={{ paddingTop: 8, paddingBottom: 96 }}
                keyboardShouldPersistTaps="handled"
                showsVerticalScrollIndicator={false}
              >
                {entry}
              </ScrollView>
            </View>
          ) : null}
        </View>
      )}
    </OpenContext.Provider>
  );
}
