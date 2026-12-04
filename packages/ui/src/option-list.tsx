import { useRef } from 'react';
import { Platform, Pressable, View, type HostInstance } from 'react-native';

import { keyboardFocusRing } from './controls';
import { useHover } from './pointer';
import { Icon, Text } from './primitives';
import { useTheme } from './theme-context';

type PressState = { pressed: boolean; hovered?: boolean; focused?: boolean };
// react-native-web passes `onKeyDown` through to the DOM; native has no such prop and ignores it.
type KeyEvent = { key: string; repeat?: boolean; preventDefault: () => void };

const MARK = 26;

function RadioMark(props: { checked: boolean }) {
  const theme = useTheme();
  return (
    <View
      style={{
        width: MARK,
        height: MARK,
        borderRadius: MARK / 2,
        borderWidth: theme.shape.checkBorderWidth,
        borderColor: props.checked ? theme.colors.accent : theme.colors.checkLine,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      {props.checked ? (
        <View
          style={{
            width: MARK / 2,
            height: MARK / 2,
            borderRadius: MARK / 4,
            backgroundColor: theme.colors.accent,
          }}
        />
      ) : null}
    </View>
  );
}

/**
 * Review 03.12.: a square with slightly rounded corners in every theme, so it never reads as a radio
 * (the list's round check of "Markthalle" or "Wolke" did); filled in the accent like the radio.
 */
function BoxMark(props: { checked: boolean }) {
  const theme = useTheme();
  return (
    <View
      style={{
        width: MARK,
        height: MARK,
        borderRadius: Math.min(theme.shape.radius.check, 6),
        borderWidth: theme.shape.checkBorderWidth,
        borderColor: props.checked ? theme.colors.accent : theme.colors.checkLine,
        backgroundColor: props.checked ? theme.colors.accent : 'transparent',
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      {props.checked ? <Icon name="check" size={16} color="onAccent" /> : null}
    </View>
  );
}

export interface OptionListProps {
  /** Accessible name of the group: the question. */
  label: string;
  options: readonly string[];
  /** Checkboxes instead of radio buttons. */
  multiple: boolean;
  value: readonly string[];
  /** The chosen options in the order of `options`; a radio chosen again gives none. */
  onChange: (value: readonly string[]) => void;
  /** Each row gets `${testID}-${index}`. */
  testID?: string;
}

/**
 * The answers to a question one below the other, for texts too long for chips (spec 0069, REQ-027):
 * a radio group or checkboxes, each row 44 pt to tap. On the web the arrow keys move within a radio
 * group, which is one tab stop.
 */
export function OptionList(props: OptionListProps) {
  const theme = useTheme();
  const hover = useHover();
  const rows = useRef(new Map<number, HostInstance>());
  const { options, multiple, value } = props;
  const choose = (option: string) => {
    if (!multiple) {
      props.onChange(value.includes(option) ? [] : [option]);
      return;
    }
    props.onChange(
      options.filter((entry) =>
        entry === option ? !value.includes(entry) : value.includes(entry),
      ),
    );
  };
  const tabStop = Math.max(
    0,
    options.findIndex((option) => value.includes(option)),
  );
  const onKeyDown = (event: KeyEvent, index: number) => {
    if (event.key === ' ') {
      event.preventDefault();
      const option = options[index];
      if (!event.repeat && option !== undefined) choose(option);
      return;
    }
    const step = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[event.key];
    if (multiple || step === undefined) return;
    event.preventDefault();
    const next = (index + step + options.length) % options.length;
    const option = options[next];
    if (option !== undefined) props.onChange([option]);
    rows.current.get(next)?.focus();
  };
  return (
    <View
      testID={props.testID}
      accessibilityRole={multiple ? undefined : 'radiogroup'}
      role={multiple ? 'group' : undefined}
      accessibilityLabel={props.label}
    >
      {options.map((option, index) => {
        const checked = value.includes(option);
        return (
          <Pressable
            key={option}
            ref={(node) => {
              if (node) rows.current.set(index, node);
              else rows.current.delete(index);
            }}
            testID={props.testID ? `${props.testID}-${index}` : undefined}
            accessibilityRole={multiple ? 'checkbox' : 'radio'}
            accessibilityLabel={option}
            accessibilityState={{ checked }}
            aria-checked={checked}
            tabIndex={multiple || index === tabStop ? 0 : -1}
            onPress={() => choose(option)}
            {...(Platform.OS === 'web'
              ? ({ onKeyDown: (event: KeyEvent) => onKeyDown(event, index) } as object)
              : null)}
            style={(state) => {
              const { pressed, hovered, focused } = state as PressState;
              return [
                {
                  minHeight: 44,
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 12,
                  paddingVertical: 8,
                  paddingHorizontal: 8,
                  marginHorizontal: -8,
                  borderRadius: theme.shape.radius.control,
                  opacity: pressed ? 0.6 : 1,
                },
                hover(hovered) ? { backgroundColor: theme.colors.surfaceSunken } : null,
                keyboardFocusRing(theme, focused),
              ];
            }}
          >
            {multiple ? <BoxMark checked={checked} /> : <RadioMark checked={checked} />}
            <Text style={{ flex: 1 }}>{option}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}
