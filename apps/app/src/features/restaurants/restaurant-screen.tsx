import { View } from 'react-native';
import { useRouter } from 'expo-router';

import { useAddressedId } from '@/lib/addressed';
import { BrowseSwipeProvider, browseSwipe } from '@/lib/browse-order';
import { PagePreview, useOriginBack, usePageParams } from '@/lib/url-state';
import { SelectionFab } from '@/features/selection/selection-fab';
import { PlannedWindowPageProvider } from '@/features/shell/visits';

import { RestaurantDetail } from './restaurant-detail';

/** A restaurant on its own page (phones, deep links). */
export function RestaurantScreen() {
  const address = usePageParams('restaurant');
  const { params } = address;
  const router = useRouter();
  // "‹ Erleben" (the restaurant list) or the section it came from (spec 0019, REQ-006; spec 0070).
  // Opened by its address alone, back and "Löschen" lead to the restaurants, not to the recipes.
  const origin = useOriginBack(params.von, 'essen', {
    label: 'Erleben',
    href: '/erleben?ansicht=restaurants',
  });
  // Only an id of an own household reaches the lookup; anything else shows "nicht gefunden".
  const found = useAddressedId('restaurants', params.id);
  if (found === 'switching' || found === 'left') return null;
  const restaurantId = found === 'shown' ? (params.id ?? '') : '';
  const openOther = (otherId: string) =>
    router.replace({
      pathname: '/restaurant/[id]',
      params: params.von ? { id: otherId, von: params.von } : { id: otherId },
    });
  return (
    // Phones: a swipe opens the neighbour in the list it came from (spec 0034, REQ-008).
    <PlannedWindowPageProvider value="restaurant">
      <BrowseSwipeProvider
        value={browseSwipe('restaurants', restaurantId, openOther, (next) => (
          // Spec 0070, AC-040: the neighbour's page beside it while the finger moves.
          <PagePreview page="restaurant" params={{ id: next }}>
            <RestaurantDetail
              restaurantId={next}
              onBack={origin.back}
              backLabel={origin.label}
              window={undefined}
              onWindow={() => undefined}
              onDeleted={origin.back}
              onOpen={openOther}
            />
          </PagePreview>
        ))}
      >
        <View style={{ flex: 1 }}>
          <RestaurantDetail
            restaurantId={restaurantId}
            onBack={origin.back}
            backLabel={origin.label}
            window={
              params.fenster === 'route' || params.fenster === 'auswahl'
                ? undefined
                : params.fenster
            }
            onWindow={(window) =>
              window ? address.open({ fenster: window }) : address.close({ fenster: undefined })
            }
            // Spec 0024, REQ-010: after "Löschen" back to the list it came from.
            onDeleted={origin.back}
            onOpen={openOther}
          />
          <SelectionFab page="restaurant" />
        </View>
      </BrowseSwipeProvider>
    </PlannedWindowPageProvider>
  );
}
