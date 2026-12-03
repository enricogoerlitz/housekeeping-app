import { loadPhotoFromAddress } from '@housekeeping/api';
import type { AgentCard } from '@housekeeping/core';
import { ScrollRow, Text, useBreakpoint, useTheme } from '@housekeeping/ui';
import { useEffect, useState } from 'react';
import { View } from 'react-native';

import { AgentResults } from './agent-results';
import { PlaceCard, PlaceRow, type CardPhoto } from './place-card';

// Spec 0066, REQ-005/REQ-006, spec 0069, REQ-014 and REQ-024: the places of one `show_suggestions`
// as cards or as a list, and the quiet placeholders while the agent builds them.

const CARD_WIDTH_PHONE = 272;
const CARD_WIDTH_WIDE = 300;

const useCardWidth = () => (useBreakpoint().isPhone ? CARD_WIDTH_PHONE : CARD_WIDTH_WIDE);

/** The Google photos through fetch-image, once per set: changing the view loads none again. */
function useCardPhotos(cards: readonly AgentCard[]): (card: AgentCard) => CardPhoto {
  const [photos, setPhotos] = useState<Record<string, CardPhoto>>({});
  const addresses = [...new Set(cards.flatMap((card) => card.imageUrl ?? []))].join('\n');
  useEffect(() => {
    let live = true;
    const made: string[] = [];
    const show = (address: string, photo: CardPhoto) =>
      setPhotos((current) => ({ ...current, [address]: photo }));
    for (const address of addresses.split('\n').filter(Boolean))
      loadPhotoFromAddress(address).then(
        (blob) => {
          if (!live) return;
          const uri = URL.createObjectURL(blob);
          made.push(uri);
          show(address, { uri, loading: false });
        },
        () => {
          if (live) show(address, { loading: false });
        },
      );
    return () => {
      live = false;
      made.forEach((uri) => URL.revokeObjectURL(uri));
    };
  }, [addresses]);
  return (card) =>
    card.imageUrl ? (photos[card.imageUrl] ?? { loading: true }) : { loading: false };
}

function Pending(props: { testID: string }) {
  const theme = useTheme();
  const width = useCardWidth();
  return (
    <>
      <ScrollRow gap={10}>
        {[0, 1].map((index) => (
          <View
            key={index}
            testID={`${props.testID}-skeleton-${index}`}
            style={{
              width,
              height: 280,
              borderRadius: theme.shape.radius.card,
              backgroundColor: theme.colors.surfaceSunken,
            }}
          />
        ))}
      </ScrollRow>
      <Text variant="small" color="muted">
        Vorschläge werden geladen · dauert meist 15–25 Sekunden
      </Text>
    </>
  );
}

export function AgentPlaceCards(props: {
  cards: readonly AgentCard[];
  title?: string;
  /** Test id of the set; its cards are `${cardTestID}-card-n`. */
  testID: string;
  cardTestID: string;
}) {
  const { cards, cardTestID } = props;
  const cardWidth = useCardWidth();
  const photoOf = useCardPhotos(cards);
  if (cards.length === 0)
    return (
      <View style={{ gap: 12 }} testID={props.testID}>
        <Pending testID={cardTestID} />
      </View>
    );
  return (
    <AgentResults
      title={props.title ?? (cards.length > 1 ? `${cards.length} Vorschläge` : undefined)}
      items={cards.map((card) => {
        const shared = { card, photo: photoOf(card), testID: `${cardTestID}-card-${card.index}` };
        return {
          key: String(card.index),
          card: () => <PlaceCard {...shared} />,
          row: (narrow) => <PlaceRow {...shared} narrow={narrow} />,
        };
      })}
      cardWidth={cardWidth}
      testID={props.testID}
    />
  );
}
