import type { TimeOption } from './time-field-state';

export interface TimeSelectProps {
  /** "Uhrzeit, Stunde": what a screen reader hears before the value (AC-031). */
  accessibilityLabel: string;
  options: TimeOption[];
  /** The chosen option's value; "" for "–". */
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
  /** Lower and narrower (spec 0096, REQ-002): 40 px high; the text stays 16 px. */
  compact?: boolean;
  /** The finger or mouse goes down on it, before its list opens (spec 0119, REQ-007). */
  onOpen?: () => void;
  testID?: string;
}
