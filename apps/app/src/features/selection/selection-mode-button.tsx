import { IconButton } from '@housekeeping/ui';

import { useSettings } from '@/lib/settings';

/**
 * "Auswahlmodus" at the right end of the tabs of "Erleben" (spec 0070, AC-036): on, the tiles,
 * rows and pages carry ⊕/✓ for the selection; it stays on this device until tapped again. Its
 * symbol is the ⊕ it puts on them, not the list of the floating "Auswahl" (spec 0171, REQ-011).
 */
export function SelectionModeButton() {
  const settings = useSettings();
  const on = settings.selectionMode;
  return (
    <IconButton
      icon="circle-plus"
      label={on ? 'Auswahlmodus beenden' : 'Auswahlmodus'}
      variant={on ? 'filled' : 'plain'}
      size={40}
      onPress={() => settings.update({ selectionMode: !on })}
      testID="selection-mode"
    />
  );
}
