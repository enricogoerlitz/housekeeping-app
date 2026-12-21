import { IconButton, Row, Text } from '@housekeeping/ui';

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
    <Row gap={4}>
      <IconButton
        icon="minus"
        variant="soft"
        keepsField
        label={`${props.label} weniger`}
        disabled={props.value <= props.min}
        onPress={() => props.onChange(Math.max(props.min, props.value - step))}
        testID={`${props.testID}-minus`}
      />
      <Text
        variant="bodyStrong"
        style={{ minWidth: 132, textAlign: 'center' }}
        testID={`${props.testID}-value`}
      >
        {props.format(props.value)}
      </Text>
      <IconButton
        icon="plus"
        variant="soft"
        keepsField
        label={`${props.label} mehr`}
        disabled={props.value >= props.max}
        onPress={() => props.onChange(Math.min(props.max, props.value + step))}
        testID={`${props.testID}-plus`}
      />
    </Row>
  );
}
