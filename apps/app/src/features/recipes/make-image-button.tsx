import { IconButton } from '@housekeeping/ui';

import { useOnlineOnly } from '@/features/shell/offline';

// Spec 0075, REQ-030 and REQ-031: the round sparkle on a preview that makes its image with AI —
// on a recipe draft and on a recipe without a photo among the agent's cards; spec 0082, REQ-005:
// on the placeholder of the recipe page. Online only.

/** Like the image card's hint (agent-image-cards): the function does not say why it failed. */
export const IMAGE_FAILED =
  'Das Bild ist diesmal nicht gelungen – manche Motive lehnt die Bild-KI ab. Versuch es neu.';

/** What a preview reads while its image is made. */
export const IMAGE_GENERATING = 'Bild wird erzeugt';

export function MakeImageButton(props: {
  /** Default "Bild mit KI erzeugen"; a draft with an image says "Neues Bild …". */
  label?: string;
  /** Default 26 pt; the small photo of a row takes a smaller one. The tap area stays 44 pt. */
  size?: number;
  onPress: () => void;
  testID: string;
}) {
  const online = useOnlineOnly();
  return (
    <IconButton
      icon="sparkles"
      label={props.label ?? 'Bild mit KI erzeugen'}
      variant="filled"
      size={props.size ?? 26}
      touchFrame
      disabled={online.disabled}
      hint={online.hint}
      onPress={props.onPress}
      testID={props.testID}
    />
  );
}
