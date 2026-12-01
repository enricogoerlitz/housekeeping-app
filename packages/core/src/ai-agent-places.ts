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

// ---------- The answer's text ----------

export interface AnswerSpan {
  text: string;
  bold: boolean;
  /** Spec 0067: an https link of the answer; opened in the app's way (in-app view on iPhone). */
  url?: string;
}

export interface AnswerBlock {
  kind: 'paragraph' | 'bullet';
  spans: AnswerSpan[];
}

function boldSpans(line: string): AnswerSpan[] {
  const spans: AnswerSpan[] = [];
  const pattern = /\*\*(.+?)\*\*/g;
  let last = 0;
  for (let match = pattern.exec(line); match; match = pattern.exec(line)) {
    if (match.index > last) spans.push({ text: line.slice(last, match.index), bold: false });
    spans.push({ text: match[1]!, bold: true });
    last = match.index + match[0].length;
  }
  if (last < line.length) spans.push({ text: line.slice(last), bold: false });
  return spans;
}

/** "[label](https://…)" or a bare https address (without a closing dot or bracket). */
const LINK =
  /\[([^\]]{1,200})\]\((https:\/\/[^\s)]{1,2000})\)|https:\/\/[^\s<>()]{0,2000}[^\s<>().,;:!?"“”]/g;

/** Spec 0067: links are spans of their own; only https, never another scheme. */
function spansOf(line: string): AnswerSpan[] {
  const spans: AnswerSpan[] = [];
  let last = 0;
  LINK.lastIndex = 0;
  for (let match = LINK.exec(line); match; match = LINK.exec(line)) {
    if (match.index > last) spans.push(...boldSpans(line.slice(last, match.index)));
    const url = match[2] ?? match[0];
    const label = match[1] ?? url.replace(/^https:\/\/(www\.)?/, '');
    spans.push({ text: label, bold: false, url });
    last = match.index + match[0].length;
  }
  if (last < line.length) spans.push(...boldSpans(line.slice(last)));
  return spans;
}

/**
 * The agent writes a little Markdown: paragraphs, "- " bullets, **bold** names, sometimes a "###"
 * heading. The app shows exactly that as plain text with bold spans; anything else stays text,
 * nothing is ever rendered as HTML (10-security).
 */
export function answerBlocks(text: string): AnswerBlock[] {
  const blocks: AnswerBlock[] = [];
  let paragraph: string[] = [];
  const close = () => {
    if (paragraph.length > 0)
      blocks.push({ kind: 'paragraph', spans: spansOf(paragraph.join(' ')) });
    paragraph = [];
  };
  for (const raw of text.split('\n')) {
    const line = raw.trim();
    if (line === '') {
      close();
    } else if (/^#{1,6}\s+/.test(line)) {
      close();
      const title = line.replace(/^#{1,6}\s+/, '').replace(/\*\*/g, '');
      blocks.push({ kind: 'paragraph', spans: [{ text: title, bold: true }] });
    } else if (/^[-*•]\s+/.test(line)) {
      close();
      blocks.push({ kind: 'bullet', spans: spansOf(line.replace(/^[-*•]\s+/, '')) });
    } else {
      paragraph.push(line);
    }
  }
  close();
  return blocks;
}
