// Spec 0069, REQ-007 (AC-011): a chat with the agent as Markdown, for the clipboard or the share
// menu of the device. Stays on the device; there is no link on a server (decision 3).
import { markdownPlainText } from './answer-plain';

/** A paragraph of text, or the names of a set of cards (a list). */
export type ChatExportPart = string | readonly string[];

export interface ChatExportMessage {
  role: 'user' | 'assistant';
  /** The message's text and cards in the order they were sent (REQ-026). */
  parts: readonly ChatExportPart[];
}

function partMarkdown(part: ChatExportPart): string {
  if (typeof part === 'string') return part.trim();
  return part
    .map((name) => name.trim())
    .filter(Boolean)
    .map((name) => `- ${name}`)
    .join('\n');
}

/** One message without a heading. */
export function messageMarkdown(parts: readonly ChatExportPart[]): string {
  return parts.map(partMarkdown).filter(Boolean).join('\n\n');
}

/** Spec 0193, REQ-012: "Kopieren" under a message, as plain text for a messenger or a note. */
export function messagePlainText(parts: readonly ChatExportPart[]): string {
  return markdownPlainText(messageMarkdown(parts));
}

/** The whole chat: the title as `#`, each message under `## Du` or `## Agent`. */
export function chatMarkdown(
  title: string | undefined,
  messages: readonly ChatExportMessage[],
): string {
  const blocks = [`# ${title?.trim() || 'KI-Agent'}`];
  for (const message of messages) {
    const body = messageMarkdown(message.parts);
    if (body) blocks.push(`## ${message.role === 'user' ? 'Du' : 'Agent'}`, body);
  }
  return `${blocks.join('\n\n')}\n`;
}
