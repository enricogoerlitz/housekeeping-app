import {
  addDays,
  choreDayLabel,
  PLAN_DAYS_AHEAD,
  START_PAST_DAYS,
  type ISODate,
} from '@housekeeping/core';
import { Chip, Row, Stack, Unfold } from '@housekeeping/ui';
import { useState, type ReactNode } from 'react';

import { PlanDateCalendar } from '@/lib/plan-date-calendar';

/**
 * „Tag“ of „Training starten“, „Nächstes Mal planen“, „Für … kopieren“ and „Gewicht eintragen“
 * (spec 0150, REQ-001, S-16; spec 0170, SP-14: the same chips everywhere in Sport): a few named
 * days and „Datum …“, wrapping instead of scrolling, so no chip is ever cut off. A day chosen in
 * the calendar stands on its own chip. `past` offers „Gestern“ and days before today.
 */
export function DayChoice(props: {
  today: ISODate;
  value: ISODate;
  onChange: (date: ISODate) => void;
  /** The named days, e.g. heute, morgen, gestern. */
  quick: readonly { date: ISODate; label: string }[];
  past: boolean;
  /** Spec 0170 (SP-14): other bounds, e.g. no day after today for a weight. */
  min?: ISODate;
  max?: ISODate;
  /** Off for another person's entry. */
  disabled?: boolean;
  /** Spec 0235, REQ-001: „Mehrere Tage“ and what it opens in place of the single day. */
  several?: { open: boolean; onOpen: () => void; onClose: () => void; children: ReactNode };
  testIDPrefix: string;
}) {
  const { today, value } = props;
  const [open, setOpen] = useState(false);
  const { several } = props;
  const many = several?.open === true;
  const custom = !many && !props.quick.some((day) => day.date === value);
  const min = props.min ?? (props.past ? addDays(today, -START_PAST_DAYS) : today);
  const max = props.max ?? addDays(today, PLAN_DAYS_AHEAD);
  const pick = (date: ISODate) => {
    setOpen(false);
    several?.onClose();
    props.onChange(date);
  };
  return (
    <Stack gap={8}>
      <Row wrap gap={8}>
        {props.quick.map((day) => (
          <Chip
            key={day.date}
            label={day.label}
            selected={!many && value === day.date}
            disabled={props.disabled}
            onPress={() => pick(day.date)}
            testID={`${props.testIDPrefix}-${day.date}`}
          />
        ))}
        <Chip
          label={custom ? choreDayLabel(value, today) : 'Datum …'}
          icon="calendar-days"
          selected={custom || open}
          disabled={props.disabled}
          onPress={() => {
            several?.onClose();
            setOpen((before) => !before);
          }}
          testID={`${props.testIDPrefix}-pick`}
        />
        {several ? (
          <Chip
            label="Mehrere Tage"
            selected={many}
            disabled={props.disabled}
            onPress={() => {
              setOpen(false);
              several.onOpen();
            }}
            testID={`${props.testIDPrefix}-several`}
          />
        ) : null}
      </Row>
      <Unfold open={open}>
        <PlanDateCalendar
          month={value}
          today={today}
          marked={value}
          isDisabled={(date) => date < min || date > max}
          onSelect={pick}
          testID={`${props.testIDPrefix}-calendar`}
        />
      </Unfold>
      {several ? <Unfold open={many}>{several.children}</Unfold> : null}
    </Stack>
  );
}
