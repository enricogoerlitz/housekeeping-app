import { describe, expect, it } from 'vitest';

import type { AgentCard } from './ai-agent';
import {
  activityDraftOfCard,
  chatMetaLine,
  restaurantDraftOfCard,
  savedPlaceOf,
} from './ai-agent-places';
import type { Activity, Restaurant } from './types';

const card = (over: Partial<AgentCard>): AgentCard => ({
  index: 0,
  kind: 'restaurant',
  name: 'Katz Orange',
  category: 'Deutsch',
  address: 'Bergstraße 22, 10115 Berlin',
  priceLevel: 3,
  why: 'Hinterhof einer alten Brauerei.',
  websiteUrl: 'https://katzorange.com',
  tags: [],
  mapsUrl: 'https://maps.google.com/?cid=77',
  location: { lat: 52.53, lng: 13.39 },
  ...over,
});

describe('saving a card', () => {
  it('AC-021: a restaurant with cuisine, price, link, address and coordinates', () => {
    expect(restaurantDraftOfCard(card({}))).toEqual({
      name: 'Katz Orange',
      address: 'Bergstraße 22, 10115 Berlin',
      location: { lat: 52.53, lng: 13.39 },
      mapsUrl: 'https://maps.google.com/?cid=77',
      cuisine: 'Deutsch',
      priceLevel: 3,
      websiteUrl: 'https://katzorange.com',
    });
  });
  it('AC-023: an activity takes "warum" as description and a kind only when the household has it', () => {
    const museum = card({ kind: 'activity', name: 'Computerspielemuseum', category: 'Museum' });
    expect(
      activityDraftOfCard(museum, [{ id: 'k1', name: 'museum', icon: 'mountain' }]),
    ).toMatchObject({
      name: 'Computerspielemuseum',
      description: 'Hinterhof einer alten Brauerei.',
      placeName: 'Computerspielemuseum',
      kindId: 'k1',
    });
    expect(activityDraftOfCard(museum, []).kindId).toBeUndefined();
  });
  it('AC-022: a place saved before (same maps link or same name) is found', () => {
    const saved = { id: 'r1', name: 'katz  orange', mapsUrl: undefined } as unknown as Restaurant;
    expect(savedPlaceOf(card({}), [saved], [])).toEqual({ kind: 'restaurant', id: 'r1' });
    const byLink = {
      id: 'r2',
      name: 'Anders',
      mapsUrl: 'https://maps.google.com/?cid=77',
    } as unknown as Restaurant;
    expect(savedPlaceOf(card({}), [byLink], [])).toEqual({ kind: 'restaurant', id: 'r2' });
    const activity = { id: 'a1', name: 'Katz Orange' } as unknown as Activity;
    expect(savedPlaceOf(card({ kind: 'activity' }), [], [activity])).toEqual({
      kind: 'activity',
      id: 'a1',
    });
    expect(savedPlaceOf(card({}), [], [activity])).toBeUndefined();
  });
});

describe('history line', () => {
  it('AC-024: place, day and who started it', () => {
    expect(
      chatMetaLine(
        { placeLabel: 'Friedrichshain', createdAt: '2026-11-23T09:00:00Z', createdBy: 'n' },
        { n: 'Nadja' },
        '2026-11-27',
      ),
    ).toBe('Friedrichshain · Mo., 23. Nov. · Nadja');
    expect(chatMetaLine({ createdAt: '2026-11-27T09:00:00Z' }, {}, '2026-11-27')).toBe('heute');
  });
  it('spec 0069, REQ-003: no place chosen is not named', () => {
    for (const placeLabel of ['Ohne Ort', 'Aktueller Standort'])
      expect(
        chatMetaLine({ placeLabel, createdAt: '2026-11-27T09:00:00Z' }, {}, '2026-11-27'),
      ).toBe('heute');
  });
});
