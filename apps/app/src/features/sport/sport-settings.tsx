import {
  setSportColor,
  setWeightReminder,
  useBodyProfiles,
  useCurrentMember,
  useOwnSportColor,
  useSportColors,
} from '@housekeeping/api';
import { SPORT_COLORS, sportColorLabel, type SportColor } from '@housekeeping/core';
import { Chip, Row, Section, Stack, SwitchRow, Text, toast } from '@housekeeping/ui';
import { useState } from 'react';

import { errorMessage } from '@/features/shell/error-message';
import { useOnlineOnly } from '@/features/shell/offline';

/**
 * „Meine Farbe“ in Sport's settings (spec 0130, REQ-007): the own Personenfarbe. Without an own
 * choice the next free one in the order the members joined is shown as chosen; spec 0152, AC-019
 * (S-18): there is no „Standard (Limette)“ beside „Limette“ any more — tapping a colour keeps it.
 * Only one's own (Entscheidung 12). Needs the network; offline the chips are greyed out with the
 * hint (AC-029).
 */
export function SportColorChoice() {
  const member = useCurrentMember();
  const own = useOwnSportColor();
  const shown = useSportColors()[member.id];
  const online = useOnlineOnly();
  const [busy, setBusy] = useState(false);
  const choose = (color: SportColor) => {
    if (busy || color === own) return;
    setBusy(true);
    setSportColor(color)
      .then(() => toast.show({ message: 'Farbe gespeichert' }))
      .catch((caught: unknown) => toast.show({ message: errorMessage(caught) }))
      .finally(() => setBusy(false));
  };
  return (
    <Stack gap={8}>
      <Text variant="smallStrong">Meine Farbe</Text>
      <Text variant="small" color="muted">
        Der Punkt vor deinem Namen in Trainings.
      </Text>
      <Row gap={8} wrap>
        {SPORT_COLORS.map((color) => (
          <Chip
            key={color}
            label={sportColorLabel(color)}
            dot={color}
            selected={(own ?? shown) === color}
            disabled={online.disabled || busy}
            hint={online.hint}
            onPress={() => choose(color)}
            testID={`sport-color-${color}`}
          />
        ))}
      </Row>
      {online.hint ? (
        <Text variant="small" color="warn" testID="sport-color-offline">
          {online.hint}
        </Text>
      ) : null}
    </Stack>
  );
}

/**
 * „Erinnerung“ in Sport's settings (spec 0133, REQ-007; spec 0152, REQ-006): „Monatlich ans
 * Gewicht erinnern“ for the own person. „Körper“, „Ziele“, „Übungen“ and „Geräte“ are pages, not
 * settings (S-05). The switch needs the network; offline it is greyed out with the hint (AC-028).
 */
export function SportReminderSection() {
  const member = useCurrentMember();
  const own = useBodyProfiles().find((profile) => profile.memberId === member.id);
  const online = useOnlineOnly();
  const remind = (on: boolean) => {
    try {
      setWeightReminder(on);
    } catch (caught) {
      toast.show({ message: errorMessage(caught) });
    }
  };
  return (
    <Section title="Erinnerung" testID="settings-sport-reminder">
      <Stack gap={12}>
        <SwitchRow
          label="Monatlich ans Gewicht erinnern"
          description="„Gewicht nachtragen?“ an der Glocke in Sport, wenn du im Monat noch nichts eingetragen hast."
          value={own?.weightReminder ?? true}
          onValueChange={remind}
          disabled={online.disabled}
          testID="settings-weight-reminder"
        />
        {online.hint ? (
          <Text variant="small" color="warn" testID="settings-weight-reminder-offline">
            {online.hint}
          </Text>
        ) : null}
      </Stack>
    </Section>
  );
}
