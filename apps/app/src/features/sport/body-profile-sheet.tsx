import { saveBodyProfile, useToday } from '@housekeeping/api';
import {
  checkBirthYear,
  checkNumber,
  estimatedMaxPulse,
  EXPERIENCE_LABELS,
  EXPERIENCES,
  formatDecimal,
  HEIGHT_LIMITS,
  MAX_PULSE_LIMITS,
  RESTING_PULSE_LIMITS,
  SEX_LABELS,
  SEXES,
  type BodyProfile,
  type Experience,
  type Sex,
} from '@housekeeping/core';
import { Chip, GroupLabel, Row, Sheet, Stack, Text, TextField, toast } from '@housekeeping/ui';
import { useState } from 'react';

import { discardFirst } from '@/features/shell/confirm-dialog';
import { errorMessage, FAILED_MESSAGE } from '@/features/shell/error-message';
import { useOnlineOnly } from '@/features/shell/offline';

const text = (value: number | undefined) => (value === undefined ? '' : formatDecimal(value));

/** Chips of which at most one is chosen; tapping the chosen one takes it back (all optional). */
function OptionalChoice<T extends string>(props: {
  label: string;
  options: readonly T[];
  labels: Record<T, string>;
  value: T | undefined;
  onChange: (value: T | undefined) => void;
  testIDPrefix: string;
}) {
  return (
    <Stack gap={8}>
      <GroupLabel>{props.label}</GroupLabel>
      <Row wrap gap={8}>
        {props.options.map((option) => (
          <Chip
            key={option}
            label={props.labels[option]}
            selected={props.value === option}
            onPress={() => props.onChange(props.value === option ? undefined : option)}
            testID={`${props.testIDPrefix}-${option}`}
          />
        ))}
      </Row>
    </Stack>
  );
}

/**
 * „Körperdaten“ (spec 0133, REQ-001): Größe, Geburtsjahr, Geschlecht and optional Ruhepuls,
 * Maximalpuls (the estimate as placeholder, REQ-002) and Erfahrung, all optional. Only the own
 * profile; online only. „Speichern“ takes exactly what is in the fields, an empty field empties
 * the value (AC-002).
 */
export function BodyProfileSheet(props: { profile: BodyProfile | undefined; onClose: () => void }) {
  const today = useToday();
  const online = useOnlineOnly();
  const { profile } = props;
  const [height, setHeight] = useState(text(profile?.heightCm));
  const [birthYear, setBirthYear] = useState(profile?.birthYear ? String(profile.birthYear) : '');
  const [sex, setSex] = useState<Sex | undefined>(profile?.sex);
  const [restingPulse, setRestingPulse] = useState(text(profile?.restingPulse));
  const [maxPulse, setMaxPulse] = useState(text(profile?.maxPulse));
  const [experience, setExperience] = useState<Experience | undefined>(profile?.experience);
  const [dirty, setDirty] = useState(false);
  const [error, setError] = useState<string | undefined>();

  const heightCheck = checkNumber(height, HEIGHT_LIMITS);
  const yearCheck = checkBirthYear(birthYear, today);
  const restingCheck = checkNumber(restingPulse, RESTING_PULSE_LIMITS);
  const maxCheck = checkNumber(maxPulse, MAX_PULSE_LIMITS);
  const valid = [heightCheck, yearCheck, restingCheck, maxCheck].every((check) => !check.error);
  const estimate = estimatedMaxPulse(yearCheck.value, today);

  const touched =
    <T,>(set: (value: T) => void) =>
    (value: T) => {
      set(value);
      setDirty(true);
      setError(undefined);
    };
  const digits = (set: (value: string) => void, decimals: boolean) =>
    touched((value: string) => set(value.replace(decimals ? /[^\d.,]/g : /\D/g, '')));

  const save = () => {
    if (!valid || online.disabled) return;
    try {
      saveBodyProfile({
        heightCm: heightCheck.value,
        birthYear: yearCheck.value,
        sex,
        restingPulse: restingCheck.value,
        maxPulse: maxCheck.value,
        experience,
      });
    } catch (caught) {
      setError(errorMessage(caught, FAILED_MESSAGE));
      return;
    }
    toast.show({ message: 'Körperdaten gespeichert' });
    props.onClose();
  };

  return (
    <Sheet
      visible
      size="m"
      title="Körperdaten"
      onClose={() => discardFirst(dirty, props.onClose, 'body-profile-discard')}
      actions={{
        primary: {
          label: 'Speichern',
          onPress: save,
          disabled: !valid || online.disabled,
          hint: online.hint,
          testID: 'body-profile-save',
        },
      }}
      testID="body-profile-sheet"
    >
      <Stack gap={18}>
        {online.hint ? (
          <Text variant="small" color="warn" testID="body-profile-offline">
            {online.hint}
          </Text>
        ) : null}
        <Text variant="small" color="muted">
          Alles ist freiwillig. Alle im Haushalt sehen deine Körperdaten, ändern kannst nur du sie.
        </Text>
        <TextField
          label="Größe in cm"
          placeholder="z. B. 178"
          value={height}
          onChangeText={digits(setHeight, true)}
          keyboardType="decimal-pad"
          maxLength={5}
          error={heightCheck.error}
          testID="body-height"
        />
        <TextField
          label="Geburtsjahr"
          placeholder="z. B. 1993"
          value={birthYear}
          onChangeText={digits(setBirthYear, false)}
          keyboardType="number-pad"
          maxLength={4}
          error={birthYear.length < 4 && birthYear !== '' ? undefined : yearCheck.error}
          testID="body-birth-year"
        />
        <OptionalChoice
          label="Geschlecht"
          options={SEXES}
          labels={SEX_LABELS}
          value={sex}
          onChange={touched(setSex)}
          testIDPrefix="body-sex"
        />
        <TextField
          label="Ruhepuls (optional)"
          placeholder="z. B. 60"
          value={restingPulse}
          onChangeText={digits(setRestingPulse, false)}
          keyboardType="number-pad"
          maxLength={3}
          error={restingCheck.error}
          testID="body-resting-pulse"
        />
        <TextField
          label="Maximalpuls (optional)"
          placeholder={estimate === undefined ? 'z. B. 185' : `geschätzt ${estimate}`}
          value={maxPulse}
          onChangeText={digits(setMaxPulse, false)}
          keyboardType="number-pad"
          maxLength={3}
          error={maxCheck.error}
          testID="body-max-pulse"
        />
        <Text variant="small" color="muted">
          Ohne eigenen Wert schätzt die App ihn aus dem Alter: 208 − 0,7 × Alter.
        </Text>
        <OptionalChoice
          label="Erfahrung"
          options={EXPERIENCES}
          labels={EXPERIENCE_LABELS}
          value={experience}
          onChange={touched(setExperience)}
          testIDPrefix="body-experience"
        />
        {error ? (
          <Text variant="small" color="warn" testID="body-profile-error">
            {error}
          </Text>
        ) : null}
      </Stack>
    </Sheet>
  );
}
