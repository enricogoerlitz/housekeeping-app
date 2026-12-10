// Spec 0069, REQ-006, REQ-008, REQ-014: an answer that announces a card ("Hier zum Übernehmen") or
// lists places from the web, but ends without one, is asked once more for exactly that call. The
// catalogue showed it in about every twelfth answer, whatever the instruction said. The note is the
// app's, not the person's (core agent-shield isPersonMessage), and what the model writes to it is
// not shown; when it calls nothing, note and reply leave the conversation again.
import { APP_NOTE } from '../_shared/agent-shield.gen.ts';
import type { Foundry } from './foundry-agent.ts';

const ANNOUNCED =
  /zum übernehmen|zur auswahl|als karten?\b|ich (?:zeige|schlage)\b|hier (?:ist|sind|kommt|kommen)\b|(?:die|der) (?:folgende[n]?|vorschläge?)\b.*:\s*$|vorschlag (?:ist|steht) bereit/im;
/** Two bold entries of a list: own entries when the household's were read, else places. */
const BOLD_LIST = /^\s*[-*•]\s+\*\*.+\*\*[\s\S]*^\s*[-*•]\s+\*\*/m;

/** A change announced in words; cards of entries do not stand for it. */
const CHANGE =
  /zum übernehmen|(?:ich )?schlage\b[^.]*\b(?:änder|ergänz|eintrag|ein(?:zu)?plan|an(?:zu)?pass|um(?:zu)?stell|um(?:zu)?rechn|zu(?:zu)?ordn|verschieb|aus(?:zu)?arbeit|hinzu(?:zu)?füg)|brauche ich (?:noch |nur )?(?:kurz )?(?:\*\*)?(?:die |eure )?(?:personen|gäste|angaben)/i;
/** What a bold name is when the answer searched the web for somewhere to go. */
const PLACE =
  /restaurant|café|\bbars?\b|museum|ausstellung|führung|\bmarkt\b|geöffnet|öffnet|\d uhr/i;

/** Whether an answer should have a card it did not bring. */
export function missesCard(answer: {
  text: string;
  /** It searched the web. */
  web: boolean;
  /** It read the household's recipes, restaurants or activities. */
  entries: boolean;
  shownPlaces: boolean;
  shownCards: boolean;
  /** A collect card, a draft or a change of a recipe. */
  shownProposal: boolean;
}): boolean {
  const { text, web } = answer;
  if (web && !answer.shownPlaces && /\*\*/.test(text) && PLACE.test(text)) return true;
  if (CHANGE.test(text) && !answer.shownProposal) return true;
  if (answer.shownCards || answer.shownPlaces) return false;
  return ANNOUNCED.test(text) || (answer.entries && BOLD_LIST.test(text));
}

const NOTE = [
  APP_NOTE.open,
  'Hinweis der App, nicht der Person: Deine Antwort kündigt eine Karte an oder nennt neue Orte, aber du hast kein Werkzeug dafür aufgerufen. Hol genau das nach: show_entities, propose_actions, propose_changes, propose_drafts, change_recipe, show_suggestions oder show_survey. Schreib keinen Text dazu. Braucht die Antwort keine Karte, schreib nur „keine“.',
  APP_NOTE.close,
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
