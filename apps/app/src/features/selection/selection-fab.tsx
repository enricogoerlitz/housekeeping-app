import { useSelectionItems } from '@housekeeping/api';
import { noticeBadge } from '@housekeeping/core';
import {
  Fab,
  keyboardAround,
  useBarRoom,
  useBreakpoint,
  useKeyboard,
  useTabPreview,
} from '@housekeeping/ui';
import { useIsFocused } from 'expo-router';

import { useAssistant } from '@/lib/assistant';
import { features } from '@/lib/features';
import { usePageParams } from '@/lib/url-state';

import { useSelectionFabHidden } from './fab-hidden';
import { SelectionSheet } from './selection-sheet';

export const FAB_SIZE = 58;
const FAB_GAP = 12;
/** From the right edge on wide screens. */
export const FAB_RIGHT_WIDE = 28;

/**
 * The floating "Auswahl" over every list of "Erleben" and the pages of a recipe, restaurant and
 * activity (spec 0070, AC-036), over the calendar (spec 0076, REQ-012) and over the agent's chat
 * (spec 0075, AC-079): with the red circle and the number of picks, none while empty. A
 * tap opens the selection as a window over the page, so closing it returns to the same view,
 * place and filter; the window stands in the page's address.
 */
export function SelectionFab(props: {
  page: 'rezepte' | 'rezept' | 'restaurant' | 'aktivitaet' | 'kalender' | 'ki-agent';
  /** In place of the usual distance from the bottom, e.g. above the agent's floating field. */
  bottom?: number;
}) {
  const items = useSelectionItems();
  const address = usePageParams(props.page);
  const { isPhone } = useBreakpoint();
  const keyboard = useKeyboard();
  const barRoom = useBarRoom();
  const assistant = useAssistant();
  // A page drawn beside a swipe has no button of its own.
  const preview = useTabPreview();
  const editing = useSelectionFabHidden();
  const open = address.params.fenster === 'auswahl';
  // Spec 0104, REQ-003: an entry opened from the window leaves it open underneath; while that page
  // stands above, the window (drawn over everything) is hidden, and back at once without sliding.
  const focused = useIsFocused();
  const close = () => address.close({ fenster: undefined });
  // On phones it stands above the assistant's button when that one shows (tabs layout).
  const assistantShown = isPhone && features.ai && !assistant.buttonHidden;
  const badge = items.length === 0 ? undefined : noticeBadge(items.length).count;
  // Spec 0182, REQ-003 (S9-07): back only once the keyboard has gone, not while the field above
  // which it stands still sinks.
  return (
    <>
      {badge === undefined ||
      open ||
      preview ||
      editing ||
      (isPhone && keyboardAround(keyboard)) ? null : (
        <Fab
          icon="clipboard-list"
          label={`Auswahl, ${items.length} ${items.length === 1 ? 'Eintrag' : 'Einträge'}`}
          badge={badge}
          right={isPhone ? 16 : FAB_RIGHT_WIDE}
          bottom={
            props.bottom ??
            (isPhone ? barRoom + 14 + (assistantShown ? FAB_SIZE + FAB_GAP : 0) : 28)
          }
          onPress={() => address.open({ fenster: 'auswahl' })}
          testID="selection-fab"
        />
      )}
      {open && !preview ? <SelectionSheet onClose={close} suspended={!focused} /> : null}
    </>
  );
}
