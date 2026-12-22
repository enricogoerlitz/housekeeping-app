import { DESTRUCTIVE_HINT } from '@housekeeping/core';
import { Icon, Notice, Text, useTheme } from '@housekeeping/ui';
import { View } from 'react-native';

// Spec 0128, REQ-003: a change the AI Agent proposes, opened in the real edit dialog of its kind.
// The dialog shows the stored entry with the proposed values put in; this says above its fields
// what the agent changes and what does not fit. Saving is the dialog's own "Speichern"; ✕ saves
// nothing.

export const PROPOSAL_TITLE = 'Vorschlag prüfen';

export interface ChangeProposal {
  /** "Adresse: Karl-Heine-Str. 93 statt …". */
  lines: readonly string[];
  /** "Webseite: Ein Link mit https://" – the field keeps its stored value. */
  problems: readonly string[];
  /** Empties a filled field or points a link elsewhere. */
  destructive: boolean;
  /** After the dialog saved through its own way. */
  onSaved: () => void;
  /** Spec 0191, REQ-008 (K11-11): the "Rückgängig" of what the dialog saved took it back. */
  onUndone?: () => void;
}

export function ChangeProposalNotice(props: { proposal: ChangeProposal; testID?: string }) {
  const theme = useTheme();
  const { lines, problems, destructive } = props.proposal;
  const testID = props.testID ?? 'change-proposal';
  return (
    <View style={{ gap: 6 }} testID={testID}>
      {lines.length > 0 ? (
        <View
          style={{
            gap: 4,
            paddingHorizontal: 12,
            paddingVertical: 10,
            borderRadius: theme.shape.radius.control,
            backgroundColor: theme.colors.accentSoft,
          }}
        >
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <Icon name="sparkles" size={15} color="accent" />
            <Text variant="smallStrong">Der Agent ändert</Text>
          </View>
          {lines.map((line) => (
            <Text key={line} variant="small" testID={`${testID}-line`}>
              {line}
            </Text>
          ))}
        </View>
      ) : null}
      {destructive ? <Notice text={DESTRUCTIVE_HINT} testID={`${testID}-destructive`} /> : null}
      {problems.map((problem) => (
        <Notice key={problem} text={`Passt nicht – ${problem}`} testID={`${testID}-problem`} />
      ))}
    </View>
  );
}
