import { surveyAnswerSummary, surveyEditedMessage } from '@housekeeping/core';

import type { ChatTurn } from './use-agent-chat';

// Spec 0075, AC-062: the person's answer to a survey shows as one short line, in her bubble and when
// she edits it; to the agent it goes in its fixed form.

/** The answers in one line, when `text` answers a survey of the answer before it. */
export function surveyReplyLine(before: ChatTurn | undefined, text: string): string | undefined {
  for (const extra of before?.extras ?? []) {
    const line = extra.kind === 'survey' ? surveyAnswerSummary(extra.survey, text) : undefined;
    if (line) return line;
  }
  return undefined;
}

/** What an edit of the message `text` sends: unchanged, the answer in its fixed form again. */
export function surveyReplySent(
  before: ChatTurn | undefined,
  text: string,
  edited: string,
): string {
  for (const extra of before?.extras ?? []) {
    if (extra.kind !== 'survey') continue;
    const message = surveyEditedMessage(extra.survey, text, edited);
    if (message !== edited) return message;
  }
  return edited;
}
