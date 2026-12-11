import { BODY_PARTS, type BodyPart } from '@housekeeping/core';
import { Chip, Row, Stack, Text, TextField } from '@housekeeping/ui';

/** „Körperteile“ (spec 0130, Entscheidung 5): several at once; the first names the group. */
export function BodyPartChips(props: {
  value: BodyPart[];
  onChange: (value: BodyPart[]) => void;
  disabled?: boolean;
  hint?: string;
  testID: string;
}) {
  const toggle = (key: BodyPart) =>
    props.onChange(
      props.value.includes(key)
        ? props.value.filter((part) => part !== key)
        : // In catalogue order, so the list group does not depend on the order of the taps.
          BODY_PARTS.map((part) => part.key).filter(
            (part) => part === key || props.value.includes(part),
          ),
    );
  return (
    <Stack gap={8}>
      <Text variant="smallStrong">Körperteile</Text>
      <Row gap={8} wrap>
        {BODY_PARTS.map((part) => (
          <Chip
            key={part.key}
            label={part.label}
            selected={props.value.includes(part.key)}
            disabled={props.disabled}
            hint={props.hint}
            onPress={() => toggle(part.key)}
            testID={`${props.testID}-${part.key}`}
          />
        ))}
      </Row>
    </Stack>
  );
}

/** „Andere Namen“: Aliase, mit Komma getrennt; die Suche findet sie (AC-009). */
export function AliasesField(props: {
  value: string;
  onChange: (value: string) => void;
  error?: string;
  disabled?: boolean;
  testID: string;
}) {
  return (
    <Stack gap={4}>
      <TextField
        label="Andere Namen"
        value={props.value}
        onChangeText={props.onChange}
        placeholder="z. B. bench, bd"
        error={props.error}
        editable={!props.disabled}
        testID={props.testID}
      />
      <Text variant="small" color="muted">
        Mit Komma getrennt. Die Suche findet sie.
      </Text>
    </Stack>
  );
}
