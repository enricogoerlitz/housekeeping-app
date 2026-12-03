import { useSelectionItems } from '@housekeeping/api';
import { noticeBadge } from '@housekeeping/core';
import { Fab, useBreakpoint, useKeyboard, useTabPreview } from '@housekeeping/ui';

import { useAssistant } from '@/lib/assistant';
import { features } from '@/lib/features';
import { usePageParams } from '@/lib/url-state';

import { SelectionSheet } from './selection-sheet';

const FAB_SIZE = 58;
const FAB_GAP = 12;

/**
 * The floating "Auswahl" over every list of "Erleben" and the pages of a recipe, restaurant and
 * activity (spec 0070, AC-036) and over the calendar (spec 0076, REQ-012): with the red circle and the number of picks, none while empty. A
 * tap opens the selection as a window over the page, so closing it returns to the same view,
 * place and filter; the window stands in the page's address.
 */
export function SelectionFab(props: {
  page: 'rezepte' | 'rezept' | 'restaurant' | 'aktivitaet' | 'kalender';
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
          right={isPhone ? 16 : 28}
          bottom={isPhone ? 14 + (assistantShown ? FAB_SIZE + FAB_GAP : 0) : 28}
          onPress={() => address.open({ fenster: 'auswahl' })}
          testID="selection-fab"
        />
      )}
      {open && !preview ? <SelectionSheet onClose={close} /> : null}
    </>
  );
}
