import { useSportTypes } from '@housekeeping/api';
import { sportTypeKeys, sportTypeOf } from '@housekeeping/core';
import { Chip, Row, Stack, Text } from '@housekeeping/ui';

/**
 * „Sportarten“ of an activity (spec 0130, REQ-006): several of the household's Sportarten; with
 * at least one the activity counts as sport. A key of a newer app version stays chosen.
 */
export function ActivitySportField(props: {
  sportKeys: string[];
  onChange: (sportKeys: string[]) => void;
}) {
  const sportTypes = useSportTypes();
  const keys = sportTypeKeys(sportTypes);
  const shown = [...keys, ...props.sportKeys.filter((key) => !keys.includes(key))];
  const toggle = (key: string) =>
    props.onChange(
      props.sportKeys.includes(key)
        ? props.sportKeys.filter((other) => other !== key)
        : shown.filter((other) => other === key || props.sportKeys.includes(other)),
    );
  return (
    <Stack gap={8}>
      <Text variant="smallStrong">Sportarten</Text>
      <Text variant="small" color="muted">
        Mit einer Sportart zählt die Aktivität als Sport.
      </Text>
      <Row gap={8} wrap>
        {shown.map((key) => {
          const sport = sportTypeOf(key, sportTypes);
          return (
            <Chip
              key={key}
              label={sport.name}
              icon={sport.icon}
              selected={props.sportKeys.includes(key)}
              onPress={() => toggle(key)}
              testID={`activity-sport-${key}`}
            />
          );
        })}
      </Row>
    </Stack>
  );
}

/** „Krafttraining, Kardio (Geräte)“ for the activity's page; empty without Sportarten. */
export function useSportNames(sportKeys: readonly string[] | undefined): string {
  const sportTypes = useSportTypes();
  return (sportKeys ?? []).map((key) => sportTypeOf(key, sportTypes).name).join(', ');
}
