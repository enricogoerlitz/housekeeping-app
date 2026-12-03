// Spec 0075, REQ-018: "im neuen Chat weitermachen". ai-agent reads the whole chat, writes the handover
// and creates the new chat with it; the pull after it brings the chat's row into the history.
import type { AgentHandover, HandoverTexts, Id } from '@housekeeping/core';

import { AiError, aiCall } from './ai';
import { householdCall } from './backend';
import { getState } from './store';
import { TransportError } from './transport';

const HANDOVER_FAILED =
  'Übergabe hat nicht geklappt – du bist weiter im alten Chat. Versuch es noch einmal.';
const HANDOVER_BUSY = 'Der Agent antwortet hier noch. Versuch es, wenn die Antwort fertig ist.';
const CHANGE_FAILED =
  'Die Übergabe ist nicht geändert. Das geht nur mit Netz und vor der ersten Nachricht im Chat.';

const notFound = (error: unknown): never => {
  if (error instanceof TransportError && error.code === 'forbidden')
    throw new AiError('chatNotFound');
  throw error;
};

/** The message of the person's action instead of the general one of the AI. */
function explained(error: unknown, failed: string): unknown {
  if (!(error instanceof AiError)) return error;
  if (error.reason === 'busy') return new AiError('busy', HANDOVER_BUSY);
  return error.reason === 'unavailable' || error.reason === 'failed'
    ? new AiError(error.reason, failed)
    : error;
}

/** The id of the new chat (AC-036); after a failure there is none (AC-039). */
export async function continueInNewChat(chatId: Id): Promise<Id> {
  const householdId = getState().activeHouseholdId;
  try {
    return await aiCall(() =>
      householdCall((transport) => transport.agentHandover(householdId, chatId).catch(notFound)),
    );
  } catch (error) {
    throw explained(error, HANDOVER_FAILED);
  }
}

/** "Ändern" of the card, until the first message of the new chat. */
export async function changeAgentHandover(
  chatId: Id,
  texts: HandoverTexts,
): Promise<AgentHandover> {
  const householdId = getState().activeHouseholdId;
  try {
    return await aiCall((transport) =>
      transport.agentHandoverEdit(householdId, chatId, texts).catch(notFound),
    );
  } catch (error) {
    throw explained(error, CHANGE_FAILED);
  }
}
