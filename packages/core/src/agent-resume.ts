import type { AgentMessage } from './ai-agent';

/**
 * Spec 0069, REQ-019: the app lost the connection while the agent answered and loads the chat
 * again. Whether the answer to the message just sent (`asked`) is in it, and what stood before
 * that message. `repeated`: how often in a row the person asked these words with an answer to
 * each, this time included — "Ja" after "Ja" is not answered by the first one's answer.
 */
export function storedAnswer(
  messages: readonly AgentMessage[],
  asked: string,
  repeated: number,
): { arrived: boolean; before: AgentMessage[] } {
  const questions = messages.flatMap((message, index) =>
    message.role === 'user' ? [{ text: message.text, index }] : [],
  );
  let same = 0;
  while (questions[questions.length - 1 - same]?.text === asked) same += 1;
  const last = questions[questions.length - 1];
  if (!last || same < repeated) return { arrived: false, before: [...messages] };
  return { arrived: last.index < messages.length - 1, before: messages.slice(0, last.index) };
}
