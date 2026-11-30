import { useSelectionItems } from '@housekeeping/api';
import { noticeBadge } from '@housekeeping/core';
import { Fab, useBreakpoint, useKeyboard } from '@housekeeping/ui';
import { useEffect } from 'react';

import { useAssistant } from '@/lib/assistant';
import { features } from '@/lib/features';
import { usePageParams } from '@/lib/url-state';

import { SelectionSheet } from './selection-sheet';

const FAB_SIZE = 58;
const FAB_GAP = 12;

/**
 * The floating "Auswahl" over every list of "Erleben" (spec 0070, AC-036): with the red circle and
 * the number of picks, none while empty. A tap opens the selection as a window over the list, so
 * closing it returns to the same view, place and filter; the window stands in the address.
 */
export function SelectionFab() {
  const items = useSelectionItems();
  const address = usePageParams('rezepte');
  const { isPhone } = useBreakpoint();
  const keyboard = useKeyboard();
  const assistant = useAssistant();
  const open = address.params.fenster === 'auswahl';
  // An old link to the former tab ("?ansicht=auswahl") opens the window over the recipes.
  const oldTab = address.params.ansicht === 'auswahl';
  const { replace } = address;
  useEffect(() => {
    if (oldTab) replace({ ansicht: undefined, fenster: 'auswahl' });
  }, [oldTab, replace]);
  const close = () => address.close({ fenster: undefined });
  // On phones it stands above the assistant's button when that one shows (tabs layout).
  const assistantShown = isPhone && features.ai && !assistant.buttonHidden;
  const badge = items.length === 0 ? undefined : noticeBadge(items.length).count;
  return (
    <>
      {badge === undefined || open || (isPhone && keyboard.open) ? null : (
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
      {open ? <SelectionSheet onClose={close} /> : null}
    </>
  );
}
