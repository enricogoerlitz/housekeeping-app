import { IconButton } from '@housekeeping/ui';

import { useSettings } from '@/lib/settings';

/**
 * "Auswahlmodus" at the right end of the tabs of "Erleben" (spec 0070, AC-036): on, the tiles,
 * rows and pages carry ⊕/✓ for the selection; it stays on this device until tapped again. Its
 * symbol is the list, like the floating "Auswahl" (Enrico, 23.12.2026); ⊕ is for the items only.
 */
export function SelectionModeButton() {
  const settings = useSettings();
  const on = settings.selectionMode;
  return (
    <IconButton
      icon="clipboard-list"
      label={on ? 'Auswahlmodus beenden' : 'Auswahlmodus'}
      variant={on ? 'filled' : 'plain'}
      size={40}
      onPress={() => settings.update({ selectionMode: !on })}
      testID="selection-mode"
    />
  );
}
