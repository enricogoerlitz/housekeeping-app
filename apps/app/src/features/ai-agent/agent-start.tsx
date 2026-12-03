import { useCurrentMember } from '@housekeeping/api';
import { AGENT_BADGES, type AgentBadgeSlug } from '@housekeeping/core';
import { Chip, Row, Text, type IconName } from '@housekeeping/ui';
import { View } from 'react-native';

// Spec 0075, REQ-011: the empty chat is one line and three suggestions; a tap sets the command in
// the input (spec 0067, AC-005). "/" offers them all.

const SUGGESTED: Partial<Record<AgentBadgeSlug, IconName>> = {
  rezepte: 'utensils',
  planen: 'calendar-days',
  einkaufen: 'shopping-basket',
};

export function AgentStart(props: { onPick: (slug: AgentBadgeSlug) => void; disabled: boolean }) {
  const member = useCurrentMember();
  const firstName = member?.name.trim().split(/\s+/)[0];
  return (
    <View style={{ gap: 16 }} testID="agent-start">
      <Text variant="heading" testID="agent-greeting">
        {firstName ? `Hi ${firstName}, was steht an?` : 'Hi, was steht an?'}
      </Text>
      <Row gap={8} wrap>
        {AGENT_BADGES.filter((badge) => SUGGESTED[badge.slug]).map((badge) => (
          <Chip
            key={badge.slug}
            label={badge.label}
            icon={SUGGESTED[badge.slug]}
            onPress={() => props.onPick(badge.slug)}
            disabled={props.disabled}
            accessibilityLabel={`${badge.label}: ${badge.line}`}
            testID={`agent-ability-${badge.slug}`}
          />
        ))}
      </Row>
    </View>
  );
}
