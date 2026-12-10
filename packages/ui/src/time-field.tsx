import { View } from 'react-native';

import { IconButton } from './controls';
import { Text } from './primitives';
import {
  hourOptions,
  minuteOptions,
  timeFieldParts,
  timeFieldShowsClear,
  timePlusHour,
  timeSelectLabel,
  timeWithHour,
  timeWithMinute,
} from './time-field-state';
import { TimeSelect } from './time-select';

export interface TimeFieldProps {
  /** Visible label: "Uhrzeit", "Uhrzeit (optional)". */
  label: string;
  /** What a screen reader hears before "Stunde" and "Minute"; defaults to the label. */
  accessibilityName?: string;
  /** "Stunde" and "Minute", the names of the two selects. */
  hourLabel: string;
  minuteLabel: string;
  /** "HH:MM" in five-minute steps, or no time. */
  value: string | undefined;
  /** A choice is a finished input: the feature saves it as it saved a finished typed time. */
  onChange: (time: string | undefined) => void;
  /** "–" stays a choice of the hour and ✕ removes the time (AC-030). */
  optional?: boolean;
  /** Accessible name of ✕, e.g. "Uhrzeit entfernen"; needed with `optional`. */
  clearLabel?: string;
  /** Message below the field (orange, never red). */
  error?: string;
  hint?: string;
  /** Greyed out, e.g. offline; the reason goes into `hint`. */
  disabled?: boolean;
  /**
   * "bis" beside the time (spec 0096, REQ-001): its own selects after the word "bis", always
   * optional, `${testID}-until-hour`, `-until-minute`, ✕ `-until-clear`. With it every select is
   * the compact one (REQ-002).
   */
  until?: {
    value: string | undefined;
    onChange: (time: string | undefined) => void;
    clearLabel: string;
  };
  /** The field; the selects are `${testID}-hour` and `${testID}-minute`, ✕ `${testID}-clear`. */
  testID?: string;
}

/** IconButton's own size: ✕ and the place kept for it. */
const CLEAR_SIZE = 40;

/** Hour, ":", minute and ✕ of one time. */
function TimeSelects(props: {
  name: string;
  hourLabel: string;
  minuteLabel: string;
  value: string | undefined;
  onChange: (time: string | undefined) => void;
  optional: boolean;
  editable: boolean;
  clearLabel: string;
  compact: boolean;
  /** Touching the empty hour sets this time first ("bis": an hour after the time). */
  preset?: string;
  id: (part: string) => string | undefined;
}) {
  const parts = timeFieldParts(props.value);
  const hasHour = parts.hour !== '';
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
      <TimeSelect
        accessibilityLabel={timeSelectLabel(props.name, props.hourLabel)}
        options={hourOptions(props.optional || !hasHour)}
        value={parts.hour}
        onChange={(hour) => props.onChange(timeWithHour(props.value, hour))}
        disabled={!props.editable}
        compact={props.compact}
        onOpen={
          props.preset !== undefined && !hasHour && props.editable
            ? () => props.onChange(props.preset)
            : undefined
        }
        testID={props.id('hour')}
      />
      <Text color="muted">:</Text>
      <TimeSelect
        accessibilityLabel={timeSelectLabel(props.name, props.minuteLabel)}
        options={minuteOptions(!hasHour)}
        value={parts.minute}
        onChange={(minute) => props.onChange(timeWithMinute(props.value, minute))}
        disabled={!props.editable || !hasHour}
        compact={props.compact}
        testID={props.id('minute')}
      />
      {timeFieldShowsClear({
        value: props.value,
        optional: props.optional,
        editable: props.editable,
      }) ? (
        <IconButton
          icon="x"
          label={props.clearLabel}
          onPress={() => props.onChange(undefined)}
          testID={props.id('clear')}
        />
      ) : props.optional && props.editable ? (
        // The place of ✕ before a time is chosen, so nothing moves when it comes (spec 0119,
        // REQ-007).
        <View
          aria-hidden
          style={{ width: CLEAR_SIZE, height: CLEAR_SIZE }}
          testID={props.id('clear-space')}
        />
      ) : null}
    </View>
  );
}

/**
 * A time of day chosen from "Stunde" (0–23) and "Minute" (00, 05, … 55) (spec 0027, REQ-007,
 * Decision 6). Without an hour the minute is "–" and greyed out.
 */
export function TimeField(props: TimeFieldProps) {
  const editable = !props.disabled;
  const optional = props.optional ?? false;
  const name = props.accessibilityName ?? props.label;
  const id = (part: string) => (props.testID ? `${props.testID}-${part}` : undefined);
  const until = props.until;
  const compact = until !== undefined;
  return (
    <View style={{ gap: 6 }} testID={props.testID}>
      <Text variant="smallStrong">{props.label}</Text>
      <View
        style={{
          flexDirection: 'row',
          flexWrap: 'wrap',
          alignItems: 'center',
          columnGap: 12,
          rowGap: 6,
        }}
      >
        <TimeSelects
          name={name}
          hourLabel={props.hourLabel}
          minuteLabel={props.minuteLabel}
          value={props.value}
          onChange={props.onChange}
          optional={optional}
          editable={editable}
          clearLabel={props.clearLabel ?? props.label}
          compact={compact}
          id={id}
        />
        {until ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <Text color="muted">bis</Text>
            <TimeSelects
              name="bis"
              hourLabel={props.hourLabel}
              minuteLabel={props.minuteLabel}
              value={until.value}
              onChange={until.onChange}
              optional
              editable={editable}
              clearLabel={until.clearLabel}
              compact
              preset={timePlusHour(props.value)}
              id={(part) => id(`until-${part}`)}
            />
          </View>
        ) : null}
      </View>
      {props.error ? (
        <Text variant="small" color="warn" testID={id('error')}>
          {props.error}
        </Text>
      ) : props.hint ? (
        <Text variant="small" color="muted">
          {props.hint}
        </Text>
      ) : null}
    </View>
  );
}
