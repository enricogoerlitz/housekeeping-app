import { useEffect, useRef, type ReactNode } from 'react';
import { Platform, View } from 'react-native';

import { announce } from './announce';
import { IconButton } from './controls';

export interface StepperStep {
  /** Required: the accessible name, e.g. "Eine Woche mehr". */
  label: string;
  onPress: () => void;
  disabled?: boolean;
  /** Explains why the button is disabled (screen readers). */
  hint?: string;
}

export interface StepperProps {
  less: StepperStep;
  more: StepperStep;
  /** The value between "−" and "+", e.g. "jede Woche". */
  children: ReactNode;
  variant?: 'plain' | 'soft';
  size?: number;
  /** Space between the parts; 4 unless given. */
  gap?: number;
  /**
   * The value as words, e.g. "Enrico 3×": announced after a press changed it (spec 0213, REQ-007,
   * Y14-03), since the buttons keep their names.
   */
  valueText?: string;
  /** "−" is `${testID}-minus`, "+" is `${testID}-plus`. */
  testID: string;
}

type Side = 'minus' | 'plus';

/** Whether `node` holds the focus (web; native has no focus to lose here). */
function hasFocus(node: unknown): boolean {
  return (
    Platform.OS === 'web' && typeof document !== 'undefined' && document.activeElement === node
  );
}

/**
 * A counter: "−", the value, "+". Spec 0176, REQ-001 (F7-03): both buttons change a value, so a
 * tap leaves the cursor and the keyboard in the field of the window (`KEEPS_FIELD`); every counter
 * uses this one, so none can forget it.
 */
export function Stepper(props: StepperProps) {
  const nodes = useRef<Record<Side, unknown>>({ minus: null, plus: null });
  // The last press: its button when it had the focus, and the value before it.
  const pressed = useRef<{ side?: Side; before?: string } | undefined>(undefined);
  const lessDisabled = props.less.disabled === true;
  const moreDisabled = props.more.disabled === true;
  const { valueText } = props;
  useEffect(() => {
    const press = pressed.current;
    if (press === undefined) return;
    pressed.current = undefined;
    // Spec 0213, REQ-007 (D14-05): a button the press disabled loses the focus to the page; the
    // focus goes to the other one, so a keyboard and a screen reader keep their place. A tap with
    // the cursor in a field (`keepsField`) never had it and changes nothing.
    const stopped = press.side === 'minus' ? lessDisabled : press.side === 'plus' && moreDisabled;
    if (stopped) {
      const other = nodes.current[press.side === 'minus' ? 'plus' : 'minus'];
      (other as { focus?: () => void } | null)?.focus?.();
    }
    if (valueText !== undefined && valueText !== press.before) announce(valueText);
  }, [valueText, lessDisabled, moreDisabled]);
  const button = (icon: Side, step: StepperStep) => (
    <IconButton
      ref={(node: unknown) => {
        nodes.current[icon] = node;
      }}
      icon={icon}
      variant={props.variant}
      size={props.size}
      keepsField
      label={step.label}
      disabled={step.disabled}
      hint={step.hint}
      onPress={() => {
        pressed.current = {
          side: hasFocus(nodes.current[icon]) ? icon : undefined,
          before: valueText,
        };
        step.onPress();
      }}
      testID={`${props.testID}-${icon}`}
    />
  );
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: props.gap ?? 4 }}>
      {button('minus', props.less)}
      {props.children}
      {button('plus', props.more)}
    </View>
  );
}
