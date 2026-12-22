import {
  Icon,
  ariaRef,
  mergeRefs,
  pressInLink,
  useTheme,
  useTooltip,
  type IconName,
} from '@housekeeping/ui';
import { Pressable, View } from 'react-native';

import { useOnlineOnly } from './offline';

/** The bookmark in the header of an activity: remembered by the household (spec 0041, AC-015). */
export function RememberButton(props: {
  active: boolean;
  disabled: boolean;
  hint?: string;
  onPress: () => void;
  testID: string;
}) {
  const theme = useTheme();
  const label = props.active ? 'Gemerkt' : 'Merken';
  // With a mouse it says what it is, like every symbol button (spec 0205, REQ-010, D12-04).
  const tip = useTooltip(label, props.testID, true);
  return (
    <>
      <Pressable
        testID={props.testID}
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityHint={props.hint}
        {...tip.hoverProps}
        // react-native-web drops accessibilityHint.
        ref={mergeRefs(ariaRef({ 'aria-description': props.hint }), tip.onTarget)}
        aria-pressed={props.active}
        disabled={props.disabled}
        onPress={props.onPress}
        style={(state) => ({
          width: 44,
          height: 44,
          borderRadius: 22,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: theme.colors.surfaceSunken,
          opacity: props.disabled ? 0.45 : state.pressed ? 0.6 : 1,
        })}
      >
        <Icon
          name="bookmark"
          size={22}
          color={props.active ? 'accent' : 'muted'}
          filled={props.active}
        />
      </Pressable>
      {tip.tooltip}
    </>
  );
}

/**
 * The heart and the bookmark at the top right of a list row or tile (spec 0041, AC-017): the
 * state at a glance, a tap toggles it without opening the item. `overlay` puts a round surface
 * behind it for the photo of a tile. The touch target is 44 pt either way.
 */
export function CornerToggle(props: {
  icon: IconName;
  /** The active symbol filled (heart, bookmark); off for outline symbols like the selection's. */
  fillActive?: boolean;
  label: string;
  active: boolean;
  disabled: boolean;
  hint?: string;
  overlay?: boolean;
  onPress: () => void;
  testID: string;
}) {
  const theme = useTheme();
  // With a mouse it says what it is, like every symbol button (spec 0205, REQ-010, D12-04).
  const tip = useTooltip(props.label, props.testID, true);
  return (
    <>
      <Pressable
        testID={props.testID}
        accessibilityRole="button"
        accessibilityLabel={props.label}
        accessibilityHint={props.hint}
        {...tip.hoverProps}
        ref={mergeRefs(ariaRef({ 'aria-description': props.hint }), tip.onTarget)}
        aria-pressed={props.active}
        disabled={props.disabled}
        onPress={pressInLink(props.onPress)}
        style={(state) => ({
          width: 44,
          height: 44,
          alignItems: 'center',
          justifyContent: 'center',
          opacity: props.disabled ? 0.45 : state.pressed ? 0.6 : 1,
        })}
      >
        <View
          style={{
            width: 34,
            height: 34,
            borderRadius: 17,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: props.overlay ? theme.colors.surface : 'transparent',
          }}
        >
          <Icon
            name={props.icon}
            size={20}
            color={props.active ? 'accent' : 'muted'}
            filled={props.active && props.fillActive !== false}
          />
        </View>
      </Pressable>
      {tip.tooltip}
    </>
  );
}

/**
 * The heart at the top right of a recipe, restaurant or activity in a list: my favourite, a tap
 * toggles without opening the entry (spec 0041, AC-017; recipes spec 0074, AC-008).
 */
export function FavoriteToggle(props: {
  active: boolean;
  overlay?: boolean;
  onPress: () => void;
  testID: string;
}) {
  const online = useOnlineOnly();
  return (
    <CornerToggle
      icon="heart"
      label={props.active ? 'Favorit' : 'Als Favorit markieren'}
      active={props.active}
      disabled={online.disabled}
      hint={online.hint}
      overlay={props.overlay}
      onPress={props.onPress}
      testID={props.testID}
    />
  );
}
