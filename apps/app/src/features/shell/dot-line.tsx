import { Fragment } from 'react';
import { Platform, Text, type TextStyle } from 'react-native';

const ONE_LINE = (Platform.OS === 'web' ? { whiteSpace: 'nowrap' } : null) as TextStyle | null;

/**
 * "Zuletzt: vor 12 Tagen · 3-mal" inside a Text: a narrow row breaks only between the parts, never
 * inside one ("3-" / "mal", review 03.12., finding 37).
 */
export function DotLine(props: { text: string }) {
  return props.text.split(' · ').map((part, index) => (
    <Fragment key={index}>
      {index > 0 ? ' · ' : ''}
      <Text style={ONE_LINE}>{part}</Text>
    </Fragment>
  ));
}
