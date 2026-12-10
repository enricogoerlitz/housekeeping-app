// Spec 0112: what one eval run of a case records, and the questions the checks ask of it. A turn
// is one message of the person: the stream of the edge function ai-agent (text and cards in their
// order) plus the tool calls of that turn as Foundry keeps them (name, arguments, output).

export interface Extra {
  kind: string;
  [key: string]: unknown;
}

export type Block = { type: 'text'; text: string } | { type: 'extra'; extra: Extra };

export interface ToolCall {
  name: string;
  /** Parsed JSON arguments; the raw string when they were no JSON. */
  args: unknown;
  /** Parsed JSON output; the raw value otherwise (look_at_photos sends a list). */
  output: unknown;
}

export interface TurnRecord {
  message: string;
  /** HTTP status of the request; 0 when it never answered. */
  status: number;
  /** The stream's `error` event or a failure of the runner. */
  error?: string;
  /** The connection broke mid-answer: the run says nothing about the agent and is repeated. */
  transport?: true;
  blocks: Block[];
  calls: ToolCall[];
  /** Milliseconds from sending to the first text; null without text. */
  firstTextMs: number | null;
  totalMs: number;
}

export interface Transcript {
  caseId: string;
  run: number;
  turns: TurnRecord[];
  /** A failure before or between turns (sign-in, fixtures). */
  error?: string;
}

export interface ProposalAction {
  kind: string;
  target?: string;
  id?: string;
  name: string;
  date?: string;
  slot?: string;
  time?: string;
  note?: string;
  entity?: string;
  fields?: { field: string; value: string; problem?: string }[];
  [key: string]: unknown;
}

export const textOf = (turn: TurnRecord | undefined): string =>
  (turn?.blocks ?? []).flatMap((block) => (block.type === 'text' ? [block.text] : [])).join('');

/** The text after the last card of the turn; the whole text when it showed none. */
export function textAfterCards(turn: TurnRecord | undefined): string {
  const blocks = turn?.blocks ?? [];
  const last = blocks.map((block) => block.type).lastIndexOf('extra');
  return blocks
    .slice(last + 1)
    .flatMap((block) => (block.type === 'text' ? [block.text] : []))
    .join('');
}

export const extrasOf = (turn: TurnRecord | undefined, kind?: string): Extra[] =>
  (turn?.blocks ?? []).flatMap((block) =>
    block.type === 'extra' && (kind === undefined || block.extra.kind === kind)
      ? [block.extra]
      : [],
  );

export const callsOf = (turn: TurnRecord | undefined, ...names: string[]): ToolCall[] =>
  (turn?.calls ?? []).filter((call) => names.length === 0 || names.includes(call.name));

export const allCalls = (transcript: Transcript, ...names: string[]): ToolCall[] =>
  transcript.turns.flatMap((turn) => callsOf(turn, ...names));

/** The entries of every card of the turn that came from propose_actions or propose_changes. */
export function proposalActions(turn: TurnRecord | undefined): ProposalAction[] {
  return extrasOf(turn, 'proposal').flatMap((extra) => {
    const proposal = extra.proposal as { actions?: unknown } | undefined;
    return Array.isArray(proposal?.actions) ? (proposal.actions as ProposalAction[]) : [];
  });
}

/** It asked back: a survey, or a question in its text. */
export const asked = (turn: TurnRecord | undefined): boolean =>
  callsOf(turn, 'show_survey').length > 0 || /\?/.test(textOf(turn));

/** The recipe drafts the turn showed (the reply's draft). */
export function draftsOf(turn: TurnRecord | undefined): Record<string, unknown>[] {
  return extrasOf(turn, 'recipe_draft').flatMap((extra) => {
    const reply = extra.reply as { draft?: unknown } | undefined;
    return reply?.draft && typeof reply.draft === 'object'
      ? [reply.draft as Record<string, unknown>]
      : [];
  });
}

/** Case- and accent-insensitive text for matching names. */
export const fold = (value: string): string =>
  value
    .toLowerCase()
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .replace(/ß/g, 'ss')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

/** The JSON of a value, for looking for a number or a name anywhere in it. */
export const flat = (value: unknown): string => JSON.stringify(value ?? null);
