import {
  chatMarkdown,
  messageMarkdown,
  surveyText,
  type ChatExportMessage,
  type ChatExportPart,
} from '@housekeeping/core';

import type { ChatTurn } from './use-agent-chat';

/** Spec 0069, REQ-007: a turn's text and card names in the order the agent sent them. */
function turnParts(turn: ChatTurn): ChatExportPart[] {
  if (turn.role === 'user') return [turn.text];
  return turn.blocks.flatMap((block): ChatExportPart[] => {
    if (block.type === 'text') return [block.text];
    if (block.type === 'cards') {
      const names = block.cards.map((card) => card.name);
      return block.title ? [`**${block.title}**`, names] : [names];
    }
    const extra = turn.extras[block.index];
    return extra?.kind === 'survey' ? [surveyText(extra.survey)] : [];
  });
}

/** "Kopieren" under a message. */
export function turnText(turn: ChatTurn): string {
  return messageMarkdown(turnParts(turn));
}

/** "Als Markdown kopieren" and "Teilen" of the whole chat. */
export function chatText(title: string | undefined, turns: readonly ChatTurn[]): string {
  const messages: ChatExportMessage[] = turns.map((turn) => ({
    role: turn.role,
    parts: turnParts(turn),
  }));
  return chatMarkdown(title, messages);
}
