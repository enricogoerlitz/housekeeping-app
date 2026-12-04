import { useCurrentMember } from '@housekeeping/api';
import {
  AGENT_BADGES,
  agentSearchOf,
  badgeLabel,
  type AgentBadgeSlug,
  type AgentSearchSlug,
} from '@housekeeping/core';
import {
  Chip,
  KEEPS_KEYBOARD,
  Row,
  ScrollRow,
  Text,
  useKeepFieldFocus,
  type IconName,
} from '@housekeeping/ui';
import { View } from 'react-native';

// Spec 0075, REQ-011: the empty chat is one line and its suggestions; a tap on a topic sets the
// command in the input (spec 0067, AC-005). Nachtrag 04.12.2026 (REQ-027): the topics of the
// places and the recipes beside the greeting, the three searches right above the field, where the
// thumb is; "/" offers everything else.

/** Places first, as in the searches below (Enrico 04.12.). */
const START_TOPICS: readonly { slug: AgentBadgeSlug; icon: IconName }[] = [
  { slug: 'ausgehen', icon: 'map-pin' },
  { slug: 'rezepte', icon: 'chef-hat' },
];

/** Enrico 04.12.: the places first; recipes last, he mostly has the agent write them. */
const START_SEARCHES: readonly { slug: AgentSearchSlug; icon: IconName }[] = [
  { slug: 'restaurant-suche', icon: 'utensils' },
  { slug: 'aktivitaet-suche', icon: 'mountain' },
  { slug: 'rezept-suche', icon: 'chef-hat' },
];

export function AgentStart(props: { onPick: (slug: AgentBadgeSlug) => void; disabled: boolean }) {
  const member = useCurrentMember();
  const firstName = member?.name.trim().split(/\s+/)[0];
  // AC-090: a chip never takes the cursor out of the field.
  const keepFocus = useKeepFieldFocus(true);
  return (
    <View style={{ gap: 16 }} testID="agent-start">
      <Text variant="heading" testID="agent-greeting">
        {firstName ? `Hi ${firstName}, was steht an?` : 'Hi, was steht an?'}
      </Text>
      {/* AC-090: the tap writes into the field; the keyboard stays. */}
      <View ref={keepFocus} {...KEEPS_KEYBOARD}>
        <Row gap={8} wrap>
          {START_TOPICS.map(({ slug, icon }) => (
            <Chip
              key={slug}
              label={badgeLabel(slug)}
              icon={icon}
              onPress={() => props.onPick(slug)}
              disabled={props.disabled}
              accessibilityLabel={`${badgeLabel(slug)}: ${AGENT_BADGES.find((badge) => badge.slug === slug)?.line ?? ''}`}
              testID={`agent-ability-${slug}`}
            />
          ))}
        </Row>
      </View>
    </View>
  );
}

/**
 * AC-086, AC-087: one tap sets the search in the field, as its row in the "/" menu does, and puts
 * the cursor behind it. One row that scrolls where it is narrower than the three.
 */
export function AgentSearchStart(props: {
  onPick: (slug: AgentSearchSlug) => void;
  disabled: boolean;
}) {
  const keepFocus = useKeepFieldFocus(true);
  return (
    <View ref={keepFocus}>
      <ScrollRow gap={8} testID="agent-start-searches">
        {START_SEARCHES.map(({ slug, icon }) => {
          const search = agentSearchOf(slug);
          return (
            <Chip
              key={slug}
              label={`/${search.label}`}
              icon={icon}
              onPress={() => props.onPick(search.slug)}
              disabled={props.disabled}
              accessibilityLabel={`/${search.label}: ${search.line}`}
              testID={`agent-start-search-${slug}`}
            />
          );
        })}
      </ScrollRow>
    </View>
  );
}
