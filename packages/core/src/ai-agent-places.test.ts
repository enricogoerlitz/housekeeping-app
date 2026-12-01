import { describe, expect, it } from 'vitest';

import type { AgentCard } from './ai-agent';
import {
  activityDraftOfCard,
  answerBlocks,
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

describe('answer text', () => {
  const plain = (text: string) => ({ text, bold: false });
  const bold = (text: string) => ({ text, bold: true });
  it('paragraphs, bullets and bold names of the agent text; no other markup', () => {
    expect(
      answerBlocks(
        'Drei Häuser in **Mitte**.\n\n### Crackers\nVersteckt.\n- Für Vegetarier: **stark**\n* Atmosphäre: dunkel\n\nEher klassisch?',
      ),
    ).toEqual([
      { kind: 'paragraph', spans: [plain('Drei Häuser in '), bold('Mitte'), plain('.')] },
      { kind: 'paragraph', spans: [bold('Crackers')] },
      { kind: 'paragraph', spans: [plain('Versteckt.')] },
      { kind: 'bullet', spans: [plain('Für Vegetarier: '), bold('stark')] },
      { kind: 'bullet', spans: [plain('Atmosphäre: dunkel')] },
      { kind: 'paragraph', spans: [plain('Eher klassisch?')] },
    ]);
  });
  it('spec 0067: a Markdown link and a bare https address are links; other schemes stay text', () => {
    expect(
      answerBlocks(
        'Rezept bei [Chefkoch](https://www.chefkoch.de/r/1) und https://koch.de/dal. [x](javascript:alert(1))',
      ),
    ).toEqual([
      {
        kind: 'paragraph',
        spans: [
          plain('Rezept bei '),
          { text: 'Chefkoch', bold: false, url: 'https://www.chefkoch.de/r/1' },
          plain(' und '),
          { text: 'koch.de/dal', bold: false, url: 'https://koch.de/dal' },
          plain('. [x](javascript:alert(1))'),
        ],
      },
    ]);
  });

  it('an unclosed ** while streaming stays text', () => {
    expect(answerBlocks('Das **Crack')).toEqual([
      { kind: 'paragraph', spans: [plain('Das **Crack')] },
    ]);
  });
});
