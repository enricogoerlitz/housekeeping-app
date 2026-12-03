// Spec 0069, REQ-006, REQ-008, REQ-014: an answer that announces a card ("Hier zum Übernehmen") or
// lists places from the web, but ends without one, is asked once more for exactly that call. The
// catalogue showed it in about every twelfth answer, whatever the instruction said. The note is the
// app's, not the person's (core agent-shield isPersonMessage), and what the model writes to it is
// not shown; when it calls nothing, note and reply leave the conversation again.
import type { Foundry } from './foundry-agent.ts';

const ANNOUNCED =
  /zum übernehmen|zur auswahl|als karten?\b|ich (?:zeige|schlage)\b|hier (?:ist|sind|kommt|kommen)\b|(?:die|der) (?:folgende[n]?|vorschläge?)\b.*:\s*$|vorschlag (?:ist|steht) bereit/im;
/** Two bold entries of a list: places, when they came from the web. */
const BOLD_LIST = /^\s*[-*•]\s+\*\*.+\*\*[\s\S]*^\s*[-*•]\s+\*\*/m;

/** Whether an answer without any card should have one. */
export const missesCard = (answer: { text: string; web: boolean }): boolean =>
  ANNOUNCED.test(answer.text) || (answer.web && BOLD_LIST.test(answer.text));

const NOTE = [
  '[KONTEXT]',
  'Hinweis der App, nicht der Person: Deine Antwort kündigt eine Karte an oder nennt neue Orte, aber du hast kein Werkzeug dafür aufgerufen. Hol genau das nach: show_entities, propose_actions, propose_changes, change_recipe oder show_suggestions. Schreib keinen Text dazu. Braucht die Antwort keine Karte, schreib nur „keine“.',
  '[/KONTEXT]',
].join('\n');

export const cardNote = () => ({
  type: 'message',
  role: 'user',
  content: [{ type: 'input_text', text: NOTE }],
});

/** Nothing was called: the note and what the model wrote to it go. */
export async function forgetNudge(foundry: Foundry, conversation: string): Promise<void> {
  const newest = (await foundry.items(conversation, 'desc', 1)) as {
    id?: unknown;
    content?: { text?: unknown }[];
  }[];
  const at = newest.findIndex(({ content }) => Array.isArray(content) && content[0]?.text === NOTE);
  for (const { id } of newest.slice(0, at + 1))
    if (typeof id === 'string') await foundry.deleteItem(conversation, id);
}
