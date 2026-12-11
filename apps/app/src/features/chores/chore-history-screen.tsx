import { useChoreEvents, useChores } from '@housekeeping/api';
import type { Id } from '@housekeeping/core';
import { EmptyState, Screen, ScreenHeader } from '@housekeeping/ui';
import { useRouter } from 'expo-router';
import { useCallback } from 'react';

import { homePageUrl } from '@/features/sport/sport-links';
import { IS_SPORT } from '@/lib/app-variant';
import { openOtherApp } from '@/lib/open-link';
import { originFor, useOriginBack, usePageParams } from '@/lib/url-state';

import { ChoreHistory } from './chore-history';
import { HistoryEventSheet } from './history-event-sheet';

/**
 * „Alle Einträge ›“ in a chore's window outside "Haushalt" (spec 0114, REQ-007, V-09): the history
 * of the chore as a page over the one the window is open on, so "Zurück" finds the window again.
 */
export function useShowChoreEntries(): (choreId: Id) => void {
  const router = useRouter();
  return useCallback(
    (choreId: Id) => {
      // Spec 0158, REQ-002: the history is a page of Zuhause.
      if (IS_SPORT) openOtherApp(homePageUrl('/aufgabe-verlauf', { aufgabe: choreId }));
      else
        router.navigate({
          pathname: '/aufgabe-verlauf',
          params: { aufgabe: choreId, von: originFor('haushalt') },
        });
    },
    [router],
  );
}

/** The page "Verlauf" of one chore: its entries, newest first; a tap opens the entry. */
export function ChoreHistoryScreen() {
  const address = usePageParams('aufgabe-verlauf');
  const { params } = address;
  // "‹ Übersicht" or "‹ Kalender"; loaded directly "‹ Haushalt".
  const back = useOriginBack(params.von, 'haushalt');
  const chore = useChores().find((one) => one.id === params.aufgabe);
  const openEvent = useChoreEvents().find((event) => event.id === params.verlauf);
  const title = chore?.title ?? 'Verlauf';
  return (
    <Screen
      testID="chore-history-screen"
      tone="haushalt"
      scroll={false}
      style={{ flex: 1, paddingBottom: 0 }}
      header={
        <ScreenHeader title={title} kicker="Verlauf" backLabel={back.label} onBack={back.back} />
      }
    >
      <ChoreHistory
        selectedId={openEvent?.id}
        onSelect={(id) => address.open({ verlauf: id })}
        filter={{ choreId: params.aufgabe ?? '' }}
        onFilter={() => undefined}
        only={{
          empty: (
            <EmptyState
              icon="history"
              title="Noch keine Einträge"
              text={`Was ihr bei „${title}“ abhakt, steht hier – mit wer und wann.`}
              testID="chore-history-none"
            />
          ),
        }}
      />
      {openEvent ? (
        <HistoryEventSheet
          key={openEvent.id}
          event={openEvent}
          onClose={() => address.close({ verlauf: undefined })}
        />
      ) : null}
    </Screen>
  );
}
