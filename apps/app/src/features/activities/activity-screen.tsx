import { View } from 'react-native';
import { useRouter } from 'expo-router';

import { useAddressedId } from '@/lib/addressed';
import { BrowseSwipeProvider, browseSwipe } from '@/lib/browse-order';
import { PagePreview, useOriginBack, usePageParams } from '@/lib/url-state';
import { SelectionFab } from '@/features/selection/selection-fab';
import { PlannedWindowPageProvider } from '@/features/shell/visits';

import { ActivityDetail } from './activity-detail';

/**
 * An activity on its own page under "Verwalten" (phones, deep links; spec 0024, REQ-009):
 * "‹ Aktivitäten", or the section it came from with `von` (spec 0019, REQ-006).
 */
export function ActivityScreen() {
  const address = usePageParams('aktivitaet');
  const { params } = address;
  const router = useRouter();
  // Spec 0070: the list lives in "Erleben".
  const origin = useOriginBack(params.von, 'essen', {
    label: 'Erleben',
    href: '/erleben?ansicht=aktivitaeten',
  });
  // Only an id of an own household reaches the lookup; anything else shows "nicht gefunden".
  const found = useAddressedId('activities', params.id);
  if (found === 'switching' || found === 'left') return null;
  const activityId = found === 'shown' ? (params.id ?? '') : '';
  const openOther = (otherId: string) =>
    router.replace({
      pathname: '/aktivitaet/[id]',
      params: params.von ? { id: otherId, von: params.von } : { id: otherId },
    });
  // Phones: a swipe opens the neighbour in the list it came from, its page beside it while the
  // finger moves (spec 0070, AC-040).
  const swipe = browseSwipe('activities', activityId, openOther, (next) => (
    <PagePreview page="aktivitaet" params={{ id: next }}>
      <ActivityDetail
        activityId={next}
        onBack={origin.back}
        backLabel={origin.label}
        window={undefined}
        onWindow={() => undefined}
        onDeleted={origin.back}
        onOpen={openOther}
      />
    </PagePreview>
  ));
  return (
    <PlannedWindowPageProvider value="aktivitaet">
      <BrowseSwipeProvider value={swipe}>
        <View style={{ flex: 1 }}>
          <ActivityDetail
            activityId={activityId}
            onBack={origin.back}
            backLabel={origin.label}
            window={params.fenster === 'auswahl' ? undefined : params.fenster}
            onWindow={(window) =>
              window ? address.open({ fenster: window }) : address.close({ fenster: undefined })
            }
            onDeleted={origin.back}
            onOpen={openOther}
          />
          <SelectionFab page="aktivitaet" />
        </View>
      </BrowseSwipeProvider>
    </PlannedWindowPageProvider>
  );
}
