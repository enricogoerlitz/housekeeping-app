import type { Id } from '@housekeeping/core';
import { createContext, useContext } from 'react';

import { useOpenActivity } from '@/features/activities/navigation';
import { useOpenRecipe } from '@/features/recipes/navigation';
import { useOpenRestaurant } from '@/features/restaurants/navigation';

// How a card or a name in an answer opens an entry, without the viewer that shows it
// (`AgentOpenHost` in `agent-open.tsx`). The viewer renders the details, and the details show
// windows whose text is an answer (spec 0125, Umsetzung): kept apart, they do not require each other.

export interface OpenTarget {
  kind: 'recipe' | 'collection' | 'restaurant' | 'activity';
  id: Id;
  /**
   * Opens the entry anew even when it is shown already: "Änderung ansehen" of a second change
   * card for the recipe beside the chat must start "Mit KI ändern" again (review D, 28.11.).
   */
  again?: number;
}

export const OpenContext = createContext<
  { open: (target: OpenTarget) => void; beside?: OpenTarget } | undefined
>(undefined);

/** The entry standing beside the chat, to mark its card; none on phones, where it covers the chat. */
export const useOpenedBeside = (): OpenTarget | undefined => useContext(OpenContext)?.beside;

/** Opens an entry: beside the chat on the agent page, otherwise its own page. */
export function useAgentOpen(): (target: OpenTarget) => void {
  const inChat = useContext(OpenContext);
  const openRecipe = useOpenRecipe();
  const openRestaurant = useOpenRestaurant();
  const openActivity = useOpenActivity();
  return (target) => {
    if (inChat) inChat.open(target);
    else if (target.kind === 'restaurant') openRestaurant(target.id);
    else if (target.kind === 'activity') openActivity(target.id);
    else openRecipe(target.id);
  };
}
