import { Notice } from '@housekeeping/ui';
import { View } from 'react-native';

/**
 * Spec 0127, REQ-005: what is still to fix in an agent's draft, at the top of the real window
 * ("Vorschlag prüfen"), as in "Hinzufügen" of spec 0123.
 */
export function DraftProblems(props: { lines: readonly string[]; testID: string }) {
  if (props.lines.length === 0) return null;
  return (
    <View style={{ gap: 4 }} testID={props.testID}>
      {[...new Set(props.lines)].map((line) => (
        <Notice key={line} text={line} />
      ))}
    </View>
  );
}
