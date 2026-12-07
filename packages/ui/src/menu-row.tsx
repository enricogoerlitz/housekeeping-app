import { Pressable, View } from 'react-native';

import { keyboardFocused, keyboardFocusRing } from './controls';
import type { IconName } from './icons';
import { useHover } from './pointer';
import { Icon, Text } from './primitives';
import { useTheme } from './theme-context';

type PressState = { pressed: boolean; hovered?: boolean; focused?: boolean };

export interface MenuRowProps {
  label: string;
  icon?: IconName;
  /** Small line below the label, e.g. why the row is greyed out (offline). */
  hint?: string;
  disabled?: boolean;
  onPress: () => void;
  testID?: string;
}

/**
 * One row of a small menu the page draws itself (the "+" of the AI Agent, spec 0101): 44 pt high,
 * grey under the mouse and while pressed, dimmed while pressed — like the rows of `Menu` (review
 * 07.12.: "auf Desktop definitiv Hover- und Klick-Effekt").
 */
export function MenuRow(props: MenuRowProps) {
  const theme = useTheme();
  const hover = useHover();
  return (
    <Pressable
      role="menuitem"
      accessibilityLabel={props.label}
      accessibilityHint={props.hint}
      accessibilityState={{ disabled: !!props.disabled }}
      disabled={props.disabled}
      onPress={props.onPress}
      testID={props.testID}
      style={(state) => {
        const { pressed, hovered, focused } = state as PressState;
        const marked = !props.disabled && (pressed || hover(hovered) || keyboardFocused(focused));
        return [
          {
            flexDirection: 'row',
            alignItems: 'center',
            gap: 10,
            minHeight: 44,
            paddingHorizontal: 10,
            paddingVertical: 6,
            borderRadius: theme.shape.radius.control,
            backgroundColor: marked ? theme.colors.surfaceSunken : 'transparent',
            opacity: props.disabled ? 0.5 : pressed ? 0.7 : 1,
          },
          keyboardFocusRing(theme, focused),
        ];
      }}
    >
      {props.icon ? <Icon name={props.icon} size={20} color="muted" /> : null}
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text variant="body">{props.label}</Text>
        {props.hint ? (
          <Text variant="small" color="muted">
            {props.hint}
          </Text>
        ) : null}
      </View>
    </Pressable>
  );
}
