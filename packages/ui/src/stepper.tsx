import type { ReactNode } from 'react';
import { View } from 'react-native';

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
  /** "−" is `${testID}-minus`, "+" is `${testID}-plus`. */
  testID: string;
}

/**
 * A counter: "−", the value, "+". Spec 0176, REQ-001 (F7-03): both buttons change a value, so a
 * tap leaves the cursor and the keyboard in the field of the window (`KEEPS_FIELD`); every counter
 * uses this one, so none can forget it.
 */
export function Stepper(props: StepperProps) {
  const button = (icon: 'minus' | 'plus', step: StepperStep) => (
    <IconButton
      icon={icon}
      variant={props.variant}
      size={props.size}
      keepsField
      label={step.label}
      disabled={step.disabled}
      hint={step.hint}
      onPress={step.onPress}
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
