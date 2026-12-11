import {
  setSportColor,
  useCurrentMember,
  useOwnSportColor,
  useSportColors,
} from '@housekeeping/api';
import { SPORT_COLORS, sportColorLabel, type SportColor } from '@housekeeping/core';
import { Chip, Icon, List, ListRow, Row, Section, Stack, Text, toast } from '@housekeeping/ui';
import { useRouter, type Href } from 'expo-router';
import { useState } from 'react';

import { errorMessage } from '@/features/shell/error-message';
import { useOnlineOnly } from '@/features/shell/offline';

import { SPORT_MANAGE_ENTRIES } from './sport-nav';

const STANDARD = 'standard';

/**
 * „Meine Farbe“ in Sport's settings (spec 0130, REQ-007): the own Personenfarbe, or „Standard“ =
 * the next free one in the order the members joined. Only one's own (Entscheidung 12). Needs the
 * network; offline the chips are greyed out with the hint (AC-029).
 */
export function SportColorChoice() {
  const member = useCurrentMember();
  const own = useOwnSportColor();
  const shown = useSportColors()[member.id];
  const online = useOnlineOnly();
  const [busy, setBusy] = useState(false);
  const choose = (color: SportColor | null) => {
    if (busy || color === (own ?? null)) return;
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
        <Chip
          label={shown ? `Standard (${sportColorLabel(shown)})` : 'Standard'}
          selected={own === undefined}
          disabled={online.disabled || busy}
          hint={online.hint}
          onPress={() => choose(null)}
          testID={`sport-color-${STANDARD}`}
        />
        {SPORT_COLORS.map((color) => (
          <Chip
            key={color}
            label={sportColorLabel(color)}
            dot={color}
            selected={own === color}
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

/** Phones: „Verwalten“ with „Übungen“ and „Geräte“ in the settings (spec 0130, REQ-009). */
export function SportManageSection() {
  const router = useRouter();
  return (
    <Section title="Verwalten" testID="settings-sport-manage">
      <List>
        {SPORT_MANAGE_ENTRIES.map((entry) => (
          <ListRow
            key={entry.key}
            title={entry.label}
            leading={<Icon name={entry.icon} color="muted" />}
            trailing={<Icon name="chevron-right" size={20} color="muted" />}
            onPress={() => router.push(entry.href as Href)}
            testID={`settings-sport-${entry.key}`}
          />
        ))}
      </List>
    </Section>
  );
}
