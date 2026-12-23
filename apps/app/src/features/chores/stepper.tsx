import { Stepper as StepperFrame, Text } from '@housekeeping/ui';

/** A number picker with minus and plus, e.g. "alle 2 Wochen". */
export function Stepper(props: {
  value: number;
  min: number;
  max: number;
  /** Size of one step, 1 unless given (quarters for "je Tag", spec 0153). */
  step?: number;
  onChange: (value: number) => void;
  /** Text shown for the value, e.g. "alle 2 Wochen". */
  format: (value: number) => string;
  /** Accessible name of the setting, e.g. "Wochen". */
  label: string;
  testID: string;
}) {
  const step = props.step ?? 1;
  return (
    <StepperFrame
      variant="soft"
      less={{
        label: `${props.label} weniger`,
        disabled: props.value <= props.min,
        onPress: () => props.onChange(Math.max(props.min, props.value - step)),
      }}
      more={{
        label: `${props.label} mehr`,
        disabled: props.value >= props.max,
        onPress: () => props.onChange(Math.min(props.max, props.value + step)),
      }}
      // Spec 0213, REQ-007 (Y14-03): the new value is announced, the buttons keep their names.
      valueText={props.format(props.value)}
      testID={props.testID}
    >
      <Text
        variant="bodyStrong"
        style={{ minWidth: 132, textAlign: 'center' }}
        testID={`${props.testID}-value`}
      >
        {props.format(props.value)}
      </Text>
    </StepperFrame>
  );
}
