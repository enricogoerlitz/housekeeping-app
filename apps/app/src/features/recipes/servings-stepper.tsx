import { Row, Stepper, Text } from '@housekeeping/ui';

/** "– 4 + Portionen" on the recipe page and in the cooking mode (spec 0095, REQ-006). */
export function ServingsStepper(props: { value: number; onChange: (value: number) => void }) {
  return (
    <Row gap={4}>
      <Stepper
        variant="soft"
        size={36}
        less={{
          label: 'Eine Portion weniger',
          disabled: props.value <= 1,
          onPress: () => props.onChange(props.value - 1),
        }}
        more={{ label: 'Eine Portion mehr', onPress: () => props.onChange(props.value + 1) }}
        // Spec 0218, REQ-009 (Y15-03): the new value is said, the buttons keep their names.
        valueText={props.value === 1 ? '1 Portion' : `${props.value} Portionen`}
        testID="servings"
      >
        <Text variant="bodyStrong" align="center" style={{ minWidth: 28 }} testID="servings-value">
          {props.value}
        </Text>
      </Stepper>
      <Text variant="small" color="muted">
        {props.value === 1 ? 'Portion' : 'Portionen'}
      </Text>
    </Row>
  );
}
