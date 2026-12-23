import { weekDates, type ChangeSeed, type ProposalData } from '@housekeeping/core';

import { ActivityFormSheet } from '@/features/activities/activity-form';
import { ArticleSheet } from '@/features/articles/article-sheet';
import { ChoreSheet } from '@/features/chores/chore-sheet';
import { EntrySheet } from '@/features/meal-plan/entry-sheet';
import { RecurringSheet } from '@/features/recurring/recurring-screen';
import { EditRestaurantSheet } from '@/features/restaurants/add-restaurant-sheet';
import type { ChangeProposal } from '@/features/shell/change-proposal';
import { TripWindow } from '@/features/trips/trip-window';

import { useAgentOpen } from './agent-open-context';

// Spec 0128, REQ-003: "Prüfen und ändern" and "Ändern" of a change line open the real edit dialog
// of its kind with the agent's values put in ("Vorschlag prüfen"). Each dialog saves through its
// own way; nothing is written here. A recipe has no dialog: its page opens in the edit mode
// (agent-proposal-card.tsx, handOverRecipeChange).

export function AgentChangeDialog(props: {
  seed: Exclude<ChangeSeed, { entity: 'recipe' }>;
  data: ProposalData;
  onSaved: () => void;
  onUndone: () => void;
  onClose: () => void;
}) {
  const { seed, data, onClose } = props;
  const openEntry = useAgentOpen();
  const proposal: ChangeProposal = {
    lines: seed.lines,
    problems: seed.problems,
    destructive: seed.destructive,
    onSaved: props.onSaved,
    onUndone: props.onUndone,
  };
  switch (seed.entity) {
    case 'activity':
      return (
        <ActivityFormSheet
          activity={seed.row}
          proposal={proposal}
          onClose={onClose}
          onOpenExisting={(id) => openEntry({ kind: 'activity', id })}
        />
      );
    case 'restaurant':
      return (
        <EditRestaurantSheet
          restaurant={seed.row}
          proposal={proposal}
          onClose={onClose}
          onOpenExisting={(id) => openEntry({ kind: 'restaurant', id })}
        />
      );
    case 'calendar':
      return (
        <EntrySheet
          entryId={seed.id}
          weekDates={weekDates(seed.row.date ?? data.today)}
          proposal={{ ...proposal, row: seed.row }}
          onClose={onClose}
        />
      );
    case 'article':
      return (
        <ArticleSheet
          visible
          articleId={seed.id}
          proposal={{ ...proposal, row: seed.row }}
          onClose={onClose}
          // Merging is no part of a proposal (the dialog hides it).
          onMerge={() => undefined}
        />
      );
    case 'recurring':
      return (
        <RecurringSheet
          recurringId={seed.id}
          proposal={{ ...proposal, row: seed.row }}
          onClose={onClose}
          onOpen={() => undefined}
        />
      );
    case 'chore': {
      const stored = data.chores.find((chore) => chore.id === seed.id);
      return stored ? (
        <ChoreSheet
          chore={stored}
          proposal={{ ...proposal, row: seed.row }}
          onClose={onClose}
          onShowEntries={() => undefined}
        />
      ) : null;
    }
    case 'trip':
      return (
        <TripWindow tripId={seed.id} proposal={{ ...proposal, row: seed.row }} onClose={onClose} />
      );
  }
}
