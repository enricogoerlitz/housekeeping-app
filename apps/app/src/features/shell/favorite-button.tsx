import { IconButton } from '@housekeeping/ui';

/**
 * The heart in the header of a recipe, restaurant or activity: the own favourite. Flat like ✨, ✎
 * and ⋯ beside it while off (review 03.12., finding 33).
 */
export function FavoriteButton(props: {
  active: boolean;
  disabled: boolean;
  hint?: string;
  onPress: () => void;
  testID: string;
}) {
  return (
    <IconButton
      icon="heart"
      label="Favorit"
      size={44}
      toggled={props.active}
      color={props.active ? 'accent' : 'muted'}
      disabled={props.disabled}
      hint={props.hint}
      onPress={props.onPress}
      testID={props.testID}
    />
  );
}
