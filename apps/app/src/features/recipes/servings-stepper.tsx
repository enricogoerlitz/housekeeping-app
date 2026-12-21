import { IconButton, Row, Text } from '@housekeeping/ui';

/** "– 4 + Portionen" on the recipe page and in the cooking mode (spec 0095, REQ-006). */
export function ServingsStepper(props: { value: number; onChange: (value: number) => void }) {
  return (
    <Row gap={4}>
      <IconButton
        icon="minus"
        label="Eine Portion weniger"
        variant="soft"
        keepsField
        size={36}
        disabled={props.value <= 1}
        onPress={() => props.onChange(props.value - 1)}
        testID="servings-minus"
      />
      <Text variant="bodyStrong" align="center" style={{ minWidth: 28 }} testID="servings-value">
        {props.value}
      </Text>
      <IconButton
        icon="plus"
        label="Eine Portion mehr"
        variant="soft"
        keepsField
        size={36}
        onPress={() => props.onChange(props.value + 1)}
        testID="servings-plus"
      />
      <Text variant="small" color="muted">
        {props.value === 1 ? 'Portion' : 'Portionen'}
      </Text>
    </Row>
  );
}
