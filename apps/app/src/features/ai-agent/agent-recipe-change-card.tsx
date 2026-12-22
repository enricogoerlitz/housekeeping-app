import { useAgentProposalData } from '@housekeeping/api';
import type { AgentExtra } from '@housekeeping/core';
import { Button, Icon, Surface, Text } from '@housekeeping/ui';
import { View } from 'react-native';

import { requestAiChange, useAiChangeApplied } from '@/features/recipes/ai-change-request';
import { useOnlineOnly } from '@/features/shell/offline';

import { useDecline } from './agent-decline';
import { AgentEntities } from './agent-entities';
import { useAgentOpen } from './agent-open-context';

// Spec 0067, step C (B's open point): "vegetarische Variante zur bestehenden Lasagne" from the
// chat. The card names the household's recipe and the wish; "Änderung ansehen" opens the recipe
// beside the chat with "Mit KI ändern" already asked — the Änderungsansicht of spec 0062 shows
// what would change, "Übernehmen" saves it with "Rückgängig". Nothing changes before that.
// Once taken over, the changed recipe stands under the card as its result (preview 28.11.).

export function AgentRecipeChangeCard(props: {
  extra: Extract<AgentExtra, { kind: 'recipe_change' }>;
  testID: string;
}) {
  const { extra, testID } = props;
  const data = useAgentProposalData();
  const online = useOnlineOnly();
  const open = useAgentOpen();
  const recipe = data?.recipes.find((row) => row.id === extra.recipeId);
  const applied = useAiChangeApplied(extra.id);
  const decline = useDecline(recipe?.title ?? extra.title, testID);
  if (decline.line) return decline.line;
  return (
    <Surface testID={testID} style={{ gap: 8 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <Icon name="sparkles" size={18} color="accent" />
        <Text variant="bodyStrong" heading level={2} style={{ flex: 1 }}>
          {recipe?.title ?? extra.title}
        </Text>
      </View>
      <Text variant="small" color="muted" testID={`${testID}-wish`}>
        {`Mit KI ändern: „${extra.wish}“`}
      </Text>
      {recipe && applied ? (
        <>
          {/* Taken over: the changed recipe is the result; asking again would cost another run. */}
          <Text variant="small" color="muted" testID={`${testID}-applied`}>
            Übernommen
          </Text>
          <AgentEntities
            extra={{
              kind: 'entities',
              id: `${extra.id}-made`,
              items: [{ kind: 'recipe', id: recipe.id }],
            }}
            testID={`${testID}-made`}
          />
        </>
      ) : recipe ? (
        <>
          <Text variant="small" color="muted">
            Du siehst zuerst, was sich ändert, und übernimmst es dort – mit Rückgängig.
          </Text>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <Button
              label="Änderung ansehen"
              icon="sparkles"
              size="sm"
              disabled={online.disabled}
              hint={online.hint}
              onPress={() => {
                requestAiChange(recipe.id, extra.wish, extra.id);
                open({ kind: 'recipe', id: recipe.id, again: Date.now() });
              }}
              testID={`${testID}-open`}
            />
            {decline.button}
          </View>
        </>
      ) : (
        <Text variant="small" color="warn" testID={`${testID}-gone`}>
          Das Rezept gibt es nicht mehr.
        </Text>
      )}
    </Surface>
  );
}
