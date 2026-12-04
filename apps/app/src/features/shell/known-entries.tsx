import { agentProposalData } from '@housekeeping/api';
import { similarEntries, type Id, type SimilarEntry } from '@housekeeping/core';
import { Button, createRequestSlot, List, ListRow, Sheet, Stack, Text } from '@housekeeping/ui';
import { useSyncExternalStore } from 'react';

import { useOnlineOnly } from './offline';

// "Gibt es das schon?" (spec 0076, REQ-008): before a recipe, restaurant or activity is created,
// its name (and website) is compared with what the household has, on the device. An activity of
// exactly the same name never gets here: its forms refuse it (decision 2).

type EntryKind = 'recipe' | 'restaurant' | 'activity';

const QUESTION: Record<EntryKind, string> = {
  recipe: 'Dieses Rezept gibt es vielleicht schon:',
  restaurant: 'Dieses Restaurant gibt es vielleicht schon:',
  activity: 'Diese Aktivität gibt es vielleicht schon:',
};
const REASON: Record<SimilarEntry['reason'], string> = {
  same: 'gleicher Name',
  similar: 'ähnlicher Name',
  website: 'gleiche Website',
};

interface NewEntryRequest {
  kind: EntryKind;
  name: string;
  websiteUrl?: string;
  /** Nothing similar, or "Trotzdem anlegen". */
  onCreate: () => void;
  /** The existing entry instead. */
  onOpen: (id: Id) => void;
  /** "Öffnen" unless given, e.g. "Auswählen" while planning. */
  openLabel?: string;
  /** "Abbrechen", Escape, a tap outside. */
  onCancel?: () => void;
}

type OpenRequest = NewEntryRequest & { hits: SimilarEntry[] };

const slot = createRequestSlot<OpenRequest>();

function existingOf(kind: EntryKind): { id: Id; name: string; websiteUrl?: string }[] {
  const data = agentProposalData();
  if (kind === 'restaurant') return [...data.restaurants];
  if (kind === 'activity') return [...data.activities];
  return data.recipes
    .filter((recipe) => recipe.kind === 'recipe')
    .map((recipe) => ({ id: recipe.id, name: recipe.title }));
}

/** Creates at once when nothing is similar; otherwise the window asks first. */
export function createUnlessKnown(request: NewEntryRequest): void {
  const hits = similarEntries(request, existingOf(request.kind));
  if (hits.length === 0) request.onCreate();
  else slot.open({ ...request, hits });
}

/** Sign-out: the question names entries of the household, and its window is outside AuthGate. */
export function closeKnownEntries(): void {
  slot.close();
}

/** Shows the open question; mounted once at the root, over every window. */
export function KnownEntriesHost() {
  const request = useSyncExternalStore(slot.subscribe, slot.current, slot.current);
  return request ? <KnownEntries request={request} /> : null;
}

function KnownEntries({ request }: { request: OpenRequest }) {
  const online = useOnlineOnly();
  const answer = (then: (() => void) | undefined) => {
    slot.close(request);
    then?.();
  };
  return (
    <Sheet
      visible
      size="s"
      title="Gibt es das schon?"
      onClose={() => answer(request.onCancel)}
      actions={{
        cancel: {
          label: 'Abbrechen',
          onPress: () => answer(request.onCancel),
          testID: 'known-entries-cancel',
        },
        primary: {
          label: 'Trotzdem anlegen',
          disabled: online.disabled,
          hint: online.hint,
          onPress: () => answer(request.onCreate),
          testID: 'known-entries-create',
        },
      }}
      testID="known-entries"
    >
      <Stack gap={8}>
        <Text>{QUESTION[request.kind]}</Text>
        <List>
          {request.hits.map((hit) => (
            <ListRow
              key={hit.id}
              title={hit.name}
              subtitle={REASON[hit.reason]}
              controls={
                <Button
                  label={request.openLabel ?? 'Öffnen'}
                  variant="link"
                  size="sm"
                  accessibilityLabel={`${hit.name}: ${request.openLabel ?? 'Öffnen'}`}
                  onPress={() => answer(() => request.onOpen(hit.id))}
                  testID={`known-entries-${hit.id}-open`}
                />
              }
              testID={`known-entries-${hit.id}`}
            />
          ))}
        </List>
      </Stack>
    </Sheet>
  );
}
