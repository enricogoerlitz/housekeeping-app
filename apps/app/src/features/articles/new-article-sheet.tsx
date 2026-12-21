import {
  catalogChoice,
  createArticle,
  starterCatalogEntries,
  useAreas,
  useArticles,
} from '@housekeeping/api';
import { searchArticleCatalog, type ArticleSeedInput, type Id } from '@housekeeping/core';
import { SearchOrCreate, Sheet, Stack, Text } from '@housekeeping/ui';
import { useState } from 'react';

import { DraftProblems } from '@/features/ai-agent/draft-problems';
import { useOnlineOnly } from '@/features/shell/offline';
import { errorMessage, FAILED_MESSAGE } from '@/features/shell/error-message';

/**
 * "+ Neu" on the page "Artikel" (AC-026): "Suchen oder anlegen" over the household's articles and
 * the starter catalog, so a typed name that exists opens that article instead of a duplicate. A
 * starter entry becomes a household article with its data; then "Artikel bearbeiten" opens.
 */
export function NewArticleSheet(props: {
  initialName?: string;
  onClose: () => void;
  onOpen: (articleId: Id) => void;
  /**
   * Spec 0127, REQ-005 (decision 3): an agent's draft, "Vorschlag prüfen". "neu anlegen" creates
   * the article with the draft's values; "Artikel bearbeiten" shows them afterwards.
   */
  seed?: { input: ArticleSeedInput; problems: readonly string[] };
  /** After "neu anlegen" created the article. */
  onSaved?: () => void;
}) {
  const articles = useArticles();
  const areas = useAreas();
  const online = useOnlineOnly();
  const [query, setQuery] = useState(props.seed?.input.name ?? props.initialName ?? '');
  const [error, setError] = useState<string | undefined>();
  const result = searchArticleCatalog(query, articles, starterCatalogEntries);
  const name = query.trim();
  const areaName = (areaId: Id | undefined) => areas.find((area) => area.id === areaId)?.name;

  const attempt = (action: () => Id) => {
    try {
      props.onOpen(action());
    } catch (caught) {
      setError(errorMessage(caught, FAILED_MESSAGE));
    }
  };
  const choose = (key: string) => {
    const match = result.matches.find((candidate) => candidate.item.id === key);
    if (match) attempt(() => catalogChoice(match.item).id);
  };

  return (
    <Sheet
      visible
      size="m"
      title={props.seed ? 'Vorschlag prüfen' : 'Artikel anlegen'}
      onClose={props.onClose}
      testID="new-article-sheet"
    >
      <Stack gap={12}>
        {props.seed ? (
          <DraftProblems lines={props.seed.problems} testID="new-article-draft-problems" />
        ) : null}
        <SearchOrCreate
          query={query}
          onQueryChange={(value) => {
            setQuery(value);
            setError(undefined);
          }}
          label="Name des Artikels"
          placeholder="Name, z. B. Drachenfrucht"
          clearLabel="Eingabe leeren"
          // A draft of the agent opens calm, its name filled in (spec 0167, F-03), like a chore.
          autoFocus={!props.seed}
          hits={result.matches.map(({ item, matchedSynonym }) => ({
            key: item.id,
            title: item.name,
            detail: matchedSynonym
              ? `auch: ${matchedSynonym}`
              : item.kind === 'starter'
                ? 'Aus dem Starter-Katalog'
                : undefined,
            meta: item.kind === 'article' ? areaName(item.article.areaId) : item.entry.areaName,
          }))}
          onSelect={choose}
          createOptions={
            result.canCreate ? [{ key: 'article', label: `„${name}“ neu anlegen` }] : []
          }
          onCreate={() =>
            attempt(() => {
              const id = createArticle(props.seed ? { ...props.seed.input, name } : { name });
              props.onSaved?.();
              return id;
            })
          }
          brake={
            result.similar
              ? {
                  question: `Meinst du ${result.similar.name}?`,
                  acceptLabel: 'Ja',
                  createAnywayLabel: 'Trotzdem neu',
                  onAccept: () => {
                    const similar = result.similar;
                    if (similar) attempt(() => catalogChoice(similar).id);
                  },
                }
              : undefined
          }
          createDisabledHint={online.hint}
          testID="new-article-search"
        />
        {error ? (
          <Text variant="small" color="warn" testID="new-article-error">
            {error}
          </Text>
        ) : null}
      </Stack>
    </Sheet>
  );
}
