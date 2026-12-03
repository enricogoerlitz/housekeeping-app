import { Button } from '@housekeeping/ui';

import { useOnlineOnly } from '@/features/shell/offline';
import { features } from '@/lib/features';

/**
 * "Im Web suchen" under a search of "Erleben" that found nothing (spec 0076, REQ-007): hands over
 * the searched text. Nothing without text (only a filter is set) and without the AI switch.
 */
export function SearchWebButton(props: { text: string; onPress: (text: string) => void }) {
  const online = useOnlineOnly();
  const text = props.text.trim();
  if (!text || !features.aiRecipes) return null;
  return (
    <Button
      label="Im Web suchen"
      icon="search"
      disabled={online.disabled}
      hint={online.hint}
      onPress={() => props.onPress(text)}
      testID="empty-search-web"
    />
  );
}
