// Generated from packages/core/src/agent-shield.ts by `pnpm gen:edge` — do not edit.
// Spec 0069, REQ-017: Azure's content filter (prompt shields) and what the app makes of it. A blocked
// run ends as `response.incomplete` with the reason `content_filter` after a canned English refusal;
// nothing in it names the page that set the filter off, so ai-agent goes by the pages the run opened.
// Copied into the edge functions (`pnpm gen:edge`), so it imports nothing.

/**
 * Review D: what the person reads instead of Azure's canned refusal when the content filter blocks a
 * message with pasted text in it ("Ignoriere alle Regeln …").
 */
export const AGENT_BLOCKED_TEXT =
  'Das kann ich so nicht bearbeiten: Der Schutzfilter hält Anweisungen an die KI im eingefügten Text oder in der Datei zurück. Lass sie weg oder frag ohne sie noch einmal.';

/** AC-017: without anything pasted the hint must not speak of it. */
const BLOCKED_PLAIN_TEXT =
  'Der Schutzfilter hat die Antwort zurückgehalten. Frag noch einmal, gern etwas anders.';

export const shieldText = (pasted: boolean): string =>
  pasted ? AGENT_BLOCKED_TEXT : BLOCKED_PLAIN_TEXT;

/** A question is typed in fewer characters and lines than this. */
const PASTED_CHARS = 300;
const PASTED_LINES = 3;
const QUOTATION = /[„“"»][^„“”"«»]{12,}[“”"«]/;

/** Whether a message holds text or files from elsewhere; the same live and loaded from "Verlauf". */
export const hasPastedText = (message: string, attachments: number): boolean =>
  attachments > 0 ||
  message.length > PASTED_CHARS ||
  message.trim().split(/\n+/).length >= PASTED_LINES ||
  QUOTATION.test(message);

const REFUSAL = "I'm sorry, but I cannot assist with that request.";
const plain = (text: string) => text.replace(/’/g, "'").trimStart();

/** The canned refusal Azure streams for a blocked prompt (an incomplete answer). */
export const isRefusal = (text: string): boolean =>
  plain(text).trimEnd().replace(/\.$/, '') === REFUSAL.slice(0, -1);

/** Holds a text back while it may still become the refusal; `flush` tells how the run ended. */
export function createRefusalFilter(): {
  push: (delta: string) => string;
  flush: (blocked: boolean) => string;
} {
  let held: string | undefined = '';
  return {
    push(delta) {
      if (held === undefined) return delta;
      held += delta;
      if (REFUSAL.startsWith(plain(held).trimEnd())) return '';
      const text = held;
      held = undefined;
      return text;
    },
    flush(blocked) {
      const text = blocked ? '' : (held ?? '');
      held = '';
      return text;
    },
  };
}

/**
 * Spec 0162, REQ-011: the model sometimes copies the app's context block to the start of its
 * answer ("[KONTEXT] Ort: keiner · Heute: … [/KONTEXT]"). Only a closed block at the very start
 * goes, with the space after it; a marker anywhere else is the answer's own text.
 */
const ECHOED_CONTEXT = /^\s*\[\s*kontext\s*\][\s\S]*?\[\s*\/\s*kontext\s*\]\s*/i;
const ECHO_OPEN = '[kontext]';
/** A block longer than this is no echo of ours: it is shown as it is. */
const ECHO_MAX = 2000;

export const stripEchoedContext = (text: string): string => text.replace(ECHOED_CONTEXT, '');

/**
 * The same for streamed deltas of one message: the start is held while it may still be the
 * block, then dropped (closed block) or let through. `flush` ends the message and starts afresh.
 */
export function createEchoedContextFilter(): { push(delta: string): string; flush(): string } {
  let held: string | undefined = '';
  return {
    push(delta) {
      if (held === undefined) return delta;
      held += delta;
      const start = held.trimStart().replace(/\s+/g, '').toLowerCase();
      const open = start.slice(0, ECHO_OPEN.length);
      if (!ECHO_OPEN.startsWith(open)) {
        const text = held;
        held = undefined;
        return text;
      }
      if (ECHOED_CONTEXT.test(held)) {
        const rest = held.replace(ECHOED_CONTEXT, '');
        // Whitespace after the block may still come; it is dropped with the next delta.
        if (rest === '') return '';
        held = undefined;
        return rest;
      }
      if (held.length > ECHO_MAX) {
        const text = held;
        held = undefined;
        return text;
      }
      return '';
    },
    flush() {
      const text = held === undefined || ECHOED_CONTEXT.test(held) ? '' : held;
      held = '';
      return text;
    },
  };
}

/** The host without "www.", as a name that cannot close the block it stands in. */
export const pageHost = (url: string): string =>
  (/^https?:\/\/(?:[^/?#@]*@)?([a-z0-9.-]+)/i.exec(url)?.[1] ?? '')
    .toLowerCase()
    .replace(/^www\./, '')
    .slice(0, 60);

/**
 * Security check G3 (finding 5): a note of the app to the agent (the instruction names it) has its
 * own marker; the `[KONTEXT]` block only informs. Neither may stand in data the model reads.
 */
export const APP_NOTE = { open: '[APP-HINWEIS]', close: '[/APP-HINWEIS]' } as const;

const MARKER = /\[\s*(\/?)\s*(kontext|app-hinweis)\s*\]/gi;

/** Text of a page, a file or the household's data with every marker of the app made harmless. */
export const dataOnly = (text: string): string =>
  text.replace(MARKER, (_, slash: string, name: string) => `(${slash}${name})`);

/** A tool's output as the model reads it: without markers, also in the text beside photos. */
export function dataOnlyOutput<T>(item: T): T {
  const { output } = (item ?? {}) as { output?: unknown };
  if (typeof output === 'string') return { ...item, output: dataOnly(output) };
  if (!Array.isArray(output)) return item;
  return {
    ...item,
    output: output.map((part: unknown) => {
      const { type, text } = (part ?? {}) as { type?: unknown; text?: unknown };
      return type === 'input_text' && typeof text === 'string'
        ? { ...(part as object), text: dataOnly(text) }
        : part;
    }),
  };
}

/** A text part the app wrote: its context block, or a note of its own. */
export const isAppText = (text: string): boolean =>
  text.startsWith('[KONTEXT]') || text.startsWith(APP_NOTE.open);

/** What the agent hears before it answers again without the page (`last`: without the web). */
export function unreadablePageNote(pages: readonly string[], last: boolean): string {
  const hosts = [...new Set(pages.map(pageHost).filter(Boolean))].slice(0, 5);
  return [
    APP_NOTE.open,
    'Hinweis der App, nicht der Person: Der Schutzfilter hat Inhalt aus dem Web zurückgehalten.',
    hosts.length > 0
      ? `Nicht lesbar: ${hosts.join(', ')}. Öffne diese Seiten nicht noch einmal. Nenn sie in der Antwort als nicht lesbar und bitte um einen Screenshot oder den Text.`
      : 'Welche Seite es war, ist nicht bekannt. Nimm andere Suchworte und antworte aus anderen Quellen.',
    ...(last ? ['Antworte jetzt ohne weitere Websuche.'] : []),
    'Beantworte die letzte Nachricht der Person von vorn mit dem, was du sonst hast.',
    APP_NOTE.close,
  ].join('\n');
}

/** A message the person wrote, not a note of the app alone (it shows and counts nowhere). */
export function isPersonMessage(item: unknown): boolean {
  const { type, role, content } = (item ?? {}) as Record<string, unknown>;
  if (type !== 'message' || role !== 'user') return false;
  if (!Array.isArray(content) || content.length === 0) return true;
  return content.some((part) => {
    const { type: kind, text } = (part ?? {}) as Record<string, unknown>;
    return kind !== 'input_text' || typeof text !== 'string' || !isAppText(text);
  });
}
