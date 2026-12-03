// Spec 0069, REQ-017 (AC-017, AC-020): the content of a web page set off Azure's prompt shield and
// ended the run. What the run left in the conversation goes (the page's text would set the filter
// off again), then the agent is asked once more with a note that names the page.
import { unreadablePageNote } from '../_shared/agent-shield.gen.ts';
import type { Foundry } from './foundry-agent.ts';

/** Further runs of one answer after blocked ones; the last goes without the web. */
export const SHIELD_RETRIES = 2;

const record = (value: unknown): Record<string, unknown> =>
  typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : {};

/** What tells an input item of ours in the conversation: the call it answers, or its first text. */
function inputKey(raw: unknown): string | undefined {
  const item = record(raw);
  if (item.type === 'function_call_output') return `call ${String(item.call_id)}`;
  if (item.type !== 'message' || item.role !== 'user') return undefined;
  const content = Array.isArray(item.content) ? item.content : [];
  return `text ${String(record(content[0]).text)}`;
}

/**
 * The input of the run after the blocked one. Only what stands after our own input is deleted, and
 * nothing of another response: an answer the filter stopped early may not have been stored at all,
 * then the newest items belong to an earlier answer and stay, and the input goes again.
 */
export async function inputWithoutPage(
  foundry: Foundry,
  conversation: string,
  blocked: { input: readonly unknown[]; responseId?: string; pages: readonly string[] },
  retry: number,
): Promise<unknown[]> {
  const note = {
    type: 'message',
    role: 'user',
    content: [
      { type: 'input_text', text: unreadablePageNote(blocked.pages, retry === SHIELD_RETRIES) },
    ],
  };
  const newest = await foundry.items(conversation, 'desc', 1);
  const at = newest.findIndex((item) => inputKey(item) !== undefined);
  const ours = new Set(blocked.input.map(inputKey));
  // "Neu erzeugen" sends no input: the question in the conversation is the one asked.
  const stored = at >= 0 && (blocked.input.length === 0 || ours.has(inputKey(newest[at])));
  if (!stored) return [...blocked.input, note];
  for (const raw of newest.slice(0, at)) {
    const { id, response_id: response } = record(raw);
    const foreign = typeof response === 'string' && response !== blocked.responseId;
    if (typeof id === 'string' && !foreign) await foundry.deleteItem(conversation, id);
  }
  return [note];
}
