import { groupKey } from '@housekeeping/core';
import { Chip, Row, Stack, TextField } from '@housekeeping/ui';
import { View } from 'react-native';

import { PACKING_GROUP_HINT } from './packing-labels';

/**
 * "Gruppe" in the window of a Packstück (spec 0163, REQ-001, REQ-008), like the field of an
 * ingredient: the path with its hint or problem, the groups of the bag as chips below.
 */
export function PackingGroupField(props: {
  value: string;
  onChange: (value: string) => void;
  /** Why the group cannot be saved ("Höchstens 60 Zeichen"). */
  error?: string;
  /** The groups of the bag, in the order shown. */
  suggestions: readonly string[];
  editable: boolean;
  testID: string;
}) {
  const others = props.suggestions.filter(
    (suggestion) => groupKey(suggestion) !== groupKey(props.value),
  );
  return (
    <Stack gap={8}>
      <TextField
        label="Gruppe"
        placeholder="z. B. Kleidung"
        hint={props.error ? undefined : PACKING_GROUP_HINT}
        error={props.error}
        value={props.value}
        onChangeText={props.onChange}
        editable={props.editable}
        testID={props.testID}
      />
      {others.length > 0 && props.editable ? (
        <View testID={`${props.testID}-suggestions`}>
          <Row gap={8} wrap>
            {others.map((suggestion) => (
              <Chip
                key={suggestion}
                label={suggestion}
                onPress={() => props.onChange(suggestion)}
                testID={`${props.testID}-${suggestion}`}
              />
            ))}
          </Row>
        </View>
      ) : null}
    </Stack>
  );
}
