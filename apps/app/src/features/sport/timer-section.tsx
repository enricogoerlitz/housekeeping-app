import { REST_PRESETS_S, timerClock } from '@housekeeping/core';
import { Chip, Row, Section } from '@housekeeping/ui';
import { useState } from 'react';

import { CircuitSheet } from './circuit-sheet';
import { useSportTimer } from './timer-context';

/**
 * „Timer“ on „Heute“ (spec 0131, REQ-011): a rest with one tap, the circuit through its sheet. A new
 * start replaces a running timer (Entscheidung 11).
 */
export function TimerSection() {
  const timer = useSportTimer();
  // Each opening starts from the template started last.
  const [sheet, setSheet] = useState<{ visible: boolean; opening: number }>({
    visible: false,
    opening: 0,
  });
  return (
    <Section title="Timer" testID="sport-timer-section">
      <Row wrap gap={8}>
        {REST_PRESETS_S.map((seconds) => (
          <Chip
            key={seconds}
            label={timerClock(seconds * 1000)}
            icon="timer"
            accessibilityLabel={`Pause ${timerClock(seconds * 1000)} starten`}
            onPress={() => timer.startRest(seconds)}
            testID={`sport-rest-${seconds}`}
          />
        ))}
        <Chip
          label="Zirkel"
          icon="repeat"
          accessibilityLabel="Zirkel-Timer einstellen"
          onPress={() => setSheet((current) => ({ visible: true, opening: current.opening + 1 }))}
          testID="sport-circuit"
        />
      </Row>
      {sheet.opening > 0 ? (
        <CircuitSheet
          key={sheet.opening}
          visible={sheet.visible}
          onClose={() => setSheet((current) => ({ ...current, visible: false }))}
        />
      ) : null}
    </Section>
  );
}
