import { formProblemLine, type FormSeed, type Id } from '@housekeeping/core';
import { handOverWindow } from '@housekeeping/ui';
import { useState } from 'react';

import { ActivityFormSheet } from '@/features/activities/activity-form';
import { useOpenActivity } from '@/features/activities/navigation';
import { ArticleSheet } from '@/features/articles/article-sheet';
import { MergeArticleDialog } from '@/features/articles/merge-article-dialog';
import { NewArticleSheet } from '@/features/articles/new-article-sheet';
import { NewChoreSheet } from '@/features/chores/new-chore-sheet';
import { RecurringSheet } from '@/features/recurring/recurring-screen';
import { AddRestaurantSheet } from '@/features/restaurants/add-restaurant-sheet';
import { useOpenRestaurant } from '@/features/restaurants/navigation';
import { TripSheet } from '@/features/trips/trip-sheet';
import { afterWindowClosed } from '@/lib/url-state';

// Spec 0127, REQ-005 (decision 3): the real window of a form draft, filled with it and titled
// "Vorschlag prüfen". It saves through its own "Anlegen" or "Speichern", nothing else; `onSaved`
// marks the card's row as done.

export function AgentFormWindow(props: {
  seed: FormSeed;
  onSaved: () => void;
  onClose: () => void;
}) {
  const { seed, onSaved, onClose } = props;
  const problems = seed.problems.map((problem) => formProblemLine(seed.form, problem));
  const openActivity = useOpenActivity();
  const openRestaurant = useOpenRestaurant();
  // The article: after "neu anlegen", "Artikel bearbeiten" opens as by hand (AC-020).
  const [articleId, setArticleId] = useState<Id>();
  const [merging, setMerging] = useState<{ sourceId: Id; targetId: Id }>();
  // One window takes the place of the other here: it grows out of it instead of the two trading
  // places in one frame (spec 0167, F-09; spec 0114, REQ-008).
  const openArticle = (id: Id) => {
    handOverWindow();
    setArticleId(id);
  };
  const merge = (next: { sourceId: Id; targetId: Id }) => {
    handOverWindow();
    setMerging(next);
  };

  switch (seed.form) {
    case 'trip':
      return (
        <TripSheet seed={{ fields: seed.fields, problems }} onSaved={onSaved} onClose={onClose} />
      );
    case 'chore':
      return (
        <NewChoreSheet
          visible
          seed={{ draft: seed.draft, ...(seed.time ? { time: seed.time } : {}), problems }}
          onSaved={onSaved}
          onClose={onClose}
        />
      );
    case 'recurring':
      return (
        <RecurringSheet
          seed={{
            articleId: seed.articleId,
            query: seed.query,
            amountText: seed.amountText,
            note: seed.note,
            rule: seed.rule,
            problems,
          }}
          onSaved={onSaved}
          onClose={onClose}
          // "Für Milch gibt es schon einen Dauerposten" › opens it like on "Dauerposten".
          onOpen={onClose}
        />
      );
    case 'article':
      if (merging)
        return (
          <MergeArticleDialog
            sourceId={merging.sourceId}
            targetId={merging.targetId}
            onCancel={onClose}
            onMerged={onClose}
          />
        );
      if (articleId)
        return (
          <ArticleSheet
            visible
            articleId={articleId}
            onClose={onClose}
            onMerge={(targetId) => merge({ sourceId: articleId, targetId })}
          />
        );
      return (
        <NewArticleSheet
          seed={{ input: seed.input, problems }}
          onSaved={onSaved}
          onOpen={openArticle}
          onClose={onClose}
        />
      );
    case 'activity':
      return (
        <ActivityFormSheet
          seed={{ create: seed.create, problems }}
          onSaved={onSaved}
          onClose={onClose}
          onOpenExisting={(id) => afterWindowClosed(() => openActivity(id))}
        />
      );
    case 'restaurant':
      return (
        <AddRestaurantSheet
          seed={{ create: seed.create, problems }}
          onCreated={onSaved}
          onClose={onClose}
          onOpenExisting={(id) => afterWindowClosed(() => openRestaurant(id))}
        />
      );
  }
}
