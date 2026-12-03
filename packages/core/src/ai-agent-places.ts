import { findDuplicateActivity } from './activities';
import type { AgentCard } from './ai-agent';
import { addDays, toISODate } from './dates';
import { overviewTitle } from './overview';
import { findDuplicateRestaurant } from './restaurants';
import { normalizeText } from './text';
import type { Activity, ActivityKind, GeoPoint, Id, ISODate, Restaurant } from './types';

// Spec 0066, app side of the KI-Agent: what "Speichern" creates from a card and the line of a chat
// in "Verlauf". The places of "In der Nähe von" went with the place chip (spec 0069, REQ-003).

// ---------- "Speichern" (REQ-007) ----------

export interface CardRestaurantDraft {
  name: string;
  address?: string;
  location?: GeoPoint;
  mapsUrl?: string;
  cuisine?: string;
  priceLevel?: 1 | 2 | 3 | 4;
  websiteUrl?: string;
}

export interface CardActivityDraft {
  name: string;
  description?: string;
  placeName?: string;
  address?: string;
  location?: GeoPoint;
  mapsUrl?: string;
  websiteUrl?: string;
  kindId?: Id;
}

const defined = <T extends object>(value: T): T =>
  Object.fromEntries(Object.entries(value).filter(([, entry]) => entry !== undefined)) as T;

/** AC-021: the card as a restaurant; its kind ("Deutsch") is the cuisine. */
export function restaurantDraftOfCard(card: AgentCard): CardRestaurantDraft {
  return defined({
    name: card.name,
    address: card.address,
    location: card.location,
    mapsUrl: card.mapsUrl,
    cuisine: card.category,
    priceLevel: card.priceLevel,
    websiteUrl: card.websiteUrl,
  });
}

/** AC-023: the card as an activity; a kind only when the household has one of that name. */
export function activityDraftOfCard(
  card: AgentCard,
  kinds: readonly ActivityKind[],
): CardActivityDraft {
  const category = card.category ? normalizeText(card.category) : '';
  const kind = category ? kinds.find((entry) => normalizeText(entry.name) === category) : undefined;
  return defined({
    name: card.name,
    description: card.why || undefined,
    placeName: card.name,
    address: card.address,
    location: card.location,
    mapsUrl: card.mapsUrl,
    websiteUrl: card.websiteUrl,
    kindId: kind?.id,
  });
}

/** AC-022: the restaurant or activity this card was saved as before (same link or name). */
export function savedPlaceOf(
  card: AgentCard,
  restaurants: readonly Restaurant[],
  activities: readonly Activity[],
): { kind: 'restaurant' | 'activity'; id: Id } | undefined {
  if (card.kind === 'restaurant') {
    const byLink = card.mapsUrl
      ? restaurants.find((restaurant) => restaurant.mapsUrl === card.mapsUrl)
      : undefined;
    const found =
      byLink ??
      findDuplicateRestaurant({ name: card.name, location: card.location }, [...restaurants]);
    return found ? { kind: 'restaurant', id: found.id } : undefined;
  }
  const byLink = card.mapsUrl
    ? activities.find((activity) => activity.mapsUrl === card.mapsUrl)
    : undefined;
  const found = byLink ?? findDuplicateActivity(card.name, [...activities]);
  return found ? { kind: 'activity', id: found.id } : undefined;
}

// ---------- "Verlauf" (AC-024) ----------

/** "Friedrichshain · Mo., 23. Nov. · Nadja"; today "heute", yesterday "gestern". */
const UNCHOSEN = new Set(['Ohne Ort', 'Aktueller Standort']);

export function chatMetaLine(
  chat: { placeLabel?: string; createdAt: string; createdBy?: Id },
  names: Readonly<Record<Id, string>>,
  today: ISODate,
): string {
  const day = toISODate(new Date(chat.createdAt));
  const when =
    day === today
      ? 'heute'
      : day === addDays(today, -1)
        ? 'gestern'
        : overviewTitle(day, today, 'short');
  const who = chat.createdBy ? names[chat.createdBy] : undefined;
  // Spec 0069, REQ-003: only a place the person chose names the chat, not "no place".
  const place = chat.placeLabel && !UNCHOSEN.has(chat.placeLabel) ? chat.placeLabel : undefined;
  return [place, when, who].filter(Boolean).join(' · ');
}
