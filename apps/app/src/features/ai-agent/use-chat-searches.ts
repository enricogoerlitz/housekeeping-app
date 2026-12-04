import { agentProposalData } from '@housekeeping/api';
import {
  agentSearchOf,
  freshSearchNotes,
  searchNote,
  WEB_SEARCH_LIMITS,
  type AgentSearchNote,
  type AgentSearchSlug,
  type Id,
  type WebResult,
  type WebSearchKind,
} from '@housekeeping/core';
import { useCallback, useRef, useState } from 'react';

import type { AgentChat } from './use-agent-chat';

// Spec 0069, REQ-005: the searches without the agent of this page. They stand in the chat after the
// message they followed, live while the page is open, and reach the agent only as a note that goes
// with the next message.

export interface ChatSearch {
  id: string;
  slug: AgentSearchSlug;
  query: string;
  /** The last message before it; none at the beginning of a new chat. */
  after?: string;
  /** Once the search answered. */
  found?: readonly WebResult[];
  /** What "Übernehmen" opened; it counts as created once the household has it. */
  taken: readonly { kind: WebSearchKind; id: Id }[];
}

/** The page of a hit: its recipe, or the website of a place (its map link is no page to read). */
const pageOf = (kind: WebSearchKind, hit: WebResult) =>
  kind === 'recipe' ? hit.url : hit.websiteUrl;

function noteOf(search: ChatSearch): AgentSearchNote {
  const { kind } = agentSearchOf(search.slug);
  const data = agentProposalData();
  const nameOf = (entry: ChatSearch['taken'][number]) => {
    if (entry.kind === 'recipe') return data.recipes.find(({ id }) => id === entry.id)?.title;
    const places = entry.kind === 'restaurant' ? data.restaurants : data.activities;
    return places.find(({ id }) => id === entry.id)?.name;
  };
  return searchNote({
    kind,
    query: search.query,
    found: (search.found ?? []).map((hit) => ({ title: hit.title, url: pageOf(kind, hit) })),
    created: search.taken.flatMap((entry) => {
      const name = nameOf(entry);
      return name ? [{ ...entry, name }] : [];
    }),
  });
}

export interface ChatSearches {
  entries: readonly ChatSearch[];
  start: (slug: AgentSearchSlug, query: string) => void;
  clear: () => void;
  onFound: (id: string, found: readonly WebResult[]) => void;
  onTaken: (id: string, entry: ChatSearch['taken'][number]) => void;
  /** What the next message takes along; `again`: the chat may have lost what went before. */
  notes: (again: boolean) => AgentSearchNote[];
}

export function useChatSearches(chat: AgentChat): ChatSearches {
  const [entries, setEntries] = useState<readonly ChatSearch[]>([]);
  const sent = useRef(new Map<string, string>());
  // Another chat has other searches; a new one that only gets its id keeps them.
  const [chatId, setChatId] = useState(chat.chatId);
  if (chatId !== chat.chatId) {
    setChatId(chat.chatId);
    if (chatId !== undefined || !chat.busy) setEntries([]);
  }
  const change = useCallback(
    (id: string, next: (search: ChatSearch) => ChatSearch) =>
      setEntries((current) => current.map((entry) => (entry.id === id ? next(entry) : entry))),
    [],
  );
  const onFound = useCallback<ChatSearches['onFound']>(
    (id, found) => change(id, (search) => ({ ...search, found })),
    [change],
  );
  const onTaken = useCallback<ChatSearches['onTaken']>(
    (id, entry) => change(id, (search) => ({ ...search, taken: [...search.taken, entry] })),
    [change],
  );
  return {
    entries,
    start: (slug, query) => {
      const search: ChatSearch = {
        id: crypto.randomUUID(),
        slug,
        query: query.trim().slice(0, WEB_SEARCH_LIMITS.query).trim(),
        after: chat.turns[chat.turns.length - 1]?.key,
        taken: [],
      };
      setEntries((current) => [...current, search]);
    },
    clear: () => setEntries([]),
    onFound,
    onTaken,
    notes: (again) => {
      if (again) sent.current.clear();
      // One still running is told with the message after its hits.
      const answered = entries.filter((entry) => entry.found !== undefined);
      return freshSearchNotes(
        answered.map((entry) => ({ id: entry.id, note: noteOf(entry) })),
        sent.current,
      );
    },
  };
}
