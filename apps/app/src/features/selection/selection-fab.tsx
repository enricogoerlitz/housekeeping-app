import { useSelectionItems } from '@housekeeping/api';
import { noticeBadge } from '@housekeeping/core';
import { Fab, useBreakpoint, useKeyboard, useTabPreview } from '@housekeeping/ui';

import { useAssistant } from '@/lib/assistant';
import { features } from '@/lib/features';
import { usePageParams } from '@/lib/url-state';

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
  const assistant = useAssistant();
  // A page drawn beside a swipe has no button of its own.
  const preview = useTabPreview();
  const open = address.params.fenster === 'auswahl';
  const close = () => address.close({ fenster: undefined });
  // On phones it stands above the assistant's button when that one shows (tabs layout).
  const assistantShown = isPhone && features.ai && !assistant.buttonHidden;
  const badge = items.length === 0 ? undefined : noticeBadge(items.length).count;
  return (
    <>
      {badge === undefined || open || preview || (isPhone && keyboard.open) ? null : (
        <Fab
          icon="clipboard-list"
          label={`Auswahl, ${items.length} ${items.length === 1 ? 'Eintrag' : 'Einträge'}`}
          badge={badge}
          right={isPhone ? 16 : FAB_RIGHT_WIDE}
          bottom={props.bottom ?? (isPhone ? 14 + (assistantShown ? FAB_SIZE + FAB_GAP : 0) : 28)}
          onPress={() => address.open({ fenster: 'auswahl' })}
          testID="selection-fab"
        />
      )}
      {open && !preview ? <SelectionSheet onClose={close} /> : null}
    </>
  );
}
