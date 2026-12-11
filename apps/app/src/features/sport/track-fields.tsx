import {
  formRate,
  TRACK_INTENSITIES,
  TRACK_SPLITS_MAX,
  type TrackForm,
  type TrackFormErrors,
} from '@housekeeping/core';
import {
  Button,
  Chip,
  GroupLabel,
  Icon,
  IconButton,
  Row,
  Stack,
  Text,
  TextField,
  useTheme,
} from '@housekeeping/ui';
import { useState } from 'react';
import { Pressable, View } from 'react-native';

/**
 * The fields of a Strecke in „Fertig“ and in the sheet (spec 0139, REQ-003, REQ-004): „Distanz (km)“
 * and „Zeit“ side by side, the live pace or speed, the Belastung as chips, and „Weitere Werte“
 * (pulse, elevation, calories, cadence, Teilstrecken), folded until something is in them.
 */
export function TrackFields(props: {
  form: TrackForm;
  errors: TrackFormErrors;
  sportKey: string;
  onChange: (form: TrackForm) => void;
  /** A running training has no time yet (the sheet of a running one). */
  withoutTime?: boolean;
  editable?: boolean;
  testID: string;
}) {
  const { form, errors } = props;
  const theme = useTheme();
  const editable = props.editable ?? true;
  const filled =
    form.avgHr !== '' ||
    form.maxHr !== '' ||
    form.elevation !== '' ||
    form.kcal !== '' ||
    form.cadence !== '' ||
    form.splits.length > 0;
  const [more, setMore] = useState(filled);
  const set = (change: Partial<TrackForm>) => props.onChange({ ...form, ...change });
  const rate = formRate(form, props.sportKey);
  const id = (part: string) => `${props.testID}-${part}`;
  const number = (
    key: 'avgHr' | 'maxHr' | 'elevation' | 'kcal' | 'cadence',
    label: string,
    placeholder: string,
  ) => (
    <View style={{ flexGrow: 1, flexBasis: 130 }}>
      <TextField
        label={label}
        placeholder={placeholder}
        value={form[key]}
        onChangeText={(value) => set({ [key]: value.replace(/[^\d]/g, '') })}
        keyboardType="number-pad"
        maxLength={5}
        editable={editable}
        error={errors[key]}
        testID={id(key)}
      />
    </View>
  );

  return (
    <View style={{ gap: 14 }} testID={props.testID}>
      <Row gap={12} align="flex-start">
        <View style={{ flex: 1 }}>
          <TextField
            label="Distanz (km)"
            placeholder="z. B. 5,2"
            value={form.distance}
            onChangeText={(value) => set({ distance: value })}
            keyboardType="decimal-pad"
            maxLength={10}
            editable={editable}
            error={errors.distance}
            testID={id('distance')}
          />
        </View>
        {props.withoutTime ? null : (
          <View style={{ flex: 1 }}>
            <TextField
              label="Zeit"
              placeholder="z. B. 28:30"
              value={form.time}
              onChangeText={(value) => set({ time: value })}
              keyboardType="numbers-and-punctuation"
              maxLength={8}
              editable={editable}
              error={errors.time}
              testID={id('time')}
            />
          </View>
        )}
      </Row>
      {rate ? (
        <View
          testID={id('rate')}
          style={{
            paddingHorizontal: 14,
            paddingVertical: 10,
            borderRadius: theme.shape.radius.tile,
            borderWidth: 1,
            borderColor: theme.colors.accent,
            backgroundColor: theme.colors.accentSoft,
          }}
        >
          <Row justify="space-between" gap={8} wrap>
            <Text variant="smallStrong" color="accent">
              {`${rate.label} · berechnet`}
            </Text>
            <Text variant="bodyStrong" color="accent" style={{ fontVariant: ['tabular-nums'] }}>
              {[`${rate.value} ${rate.unit}`, rate.secondary].filter(Boolean).join(' · ')}
            </Text>
          </Row>
        </View>
      ) : null}
      <Stack gap={8}>
        <GroupLabel>Belastung</GroupLabel>
        <Row wrap gap={8}>
          {TRACK_INTENSITIES.map((intensity) => (
            <Chip
              key={intensity.key}
              label={intensity.label}
              selected={form.intensity === intensity.key}
              disabled={!editable}
              onPress={() =>
                set({ intensity: form.intensity === intensity.key ? undefined : intensity.key })
              }
              testID={id(`intensity-${intensity.key}`)}
            />
          ))}
        </Row>
      </Stack>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: more }}
        onPress={() => setMore((open) => !open)}
        testID={id('more')}
        style={{ minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 8 }}
      >
        <Icon name={more ? 'chevron-down' : 'chevron-right'} size={18} color="muted" />
        <View style={{ flex: 1 }}>
          <Text variant="bodyStrong">Weitere Werte</Text>
          <Text variant="small" color="muted">
            Puls, Höhenmeter, Kalorien, Teilstrecken
          </Text>
        </View>
      </Pressable>
      {more ? (
        <View style={{ gap: 12 }} testID={id('more-body')}>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
            {number('avgHr', 'Puls Ø', 'z. B. 148')}
            {number('maxHr', 'Puls max', 'z. B. 171')}
            {number('elevation', 'Höhenmeter', 'z. B. 42')}
            {number('kcal', 'Kalorien', 'z. B. 612')}
            {number('cadence', 'Schritte/min', 'z. B. 168')}
          </View>
          <Stack gap={8}>
            <GroupLabel>Teilstrecken</GroupLabel>
            {form.splits.map((split, index) => (
              <Row key={index} gap={8} align="flex-end">
                <Text
                  variant="bodyStrong"
                  style={{ width: 24, paddingBottom: 12, fontVariant: ['tabular-nums'] }}
                >
                  {index + 1}
                </Text>
                <View style={{ flex: 1 }}>
                  <TextField
                    label="km"
                    placeholder="1"
                    value={split.distance}
                    onChangeText={(value) =>
                      set({
                        splits: form.splits.map((each, at) =>
                          at === index ? { ...each, distance: value } : each,
                        ),
                      })
                    }
                    keyboardType="decimal-pad"
                    maxLength={8}
                    editable={editable}
                    testID={id(`split-${index}-distance`)}
                  />
                </View>
                <View style={{ flex: 1 }}>
                  <TextField
                    label="Zeit"
                    placeholder="5:52"
                    value={split.time}
                    onChangeText={(value) =>
                      set({
                        splits: form.splits.map((each, at) =>
                          at === index ? { ...each, time: value } : each,
                        ),
                      })
                    }
                    keyboardType="numbers-and-punctuation"
                    maxLength={8}
                    editable={editable}
                    testID={id(`split-${index}-time`)}
                  />
                </View>
                <IconButton
                  icon="x"
                  label={`Teilstrecke ${index + 1} entfernen`}
                  variant="soft"
                  disabled={!editable}
                  onPress={() => set({ splits: form.splits.filter((_, at) => at !== index) })}
                  testID={id(`split-${index}-remove`)}
                />
              </Row>
            ))}
            {errors.splits ? (
              <Text variant="small" color="warn" testID={id('splits-error')}>
                {errors.splits}
              </Text>
            ) : null}
            {editable && form.splits.length < TRACK_SPLITS_MAX ? (
              <Row>
                <Button
                  label="Teilstrecke hinzufügen"
                  icon="plus"
                  variant="ghost"
                  size="sm"
                  onPress={() =>
                    set({
                      splits: [
                        ...form.splits,
                        { distance: form.splits.at(-1)?.distance ?? '1', time: '' },
                      ],
                    })
                  }
                  testID={id('split-add')}
                />
              </Row>
            ) : null}
          </Stack>
        </View>
      ) : null}
    </View>
  );
}
