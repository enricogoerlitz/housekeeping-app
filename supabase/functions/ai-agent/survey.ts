// Spec 0069, REQ-027: `show_survey`, a UI tool. The app shows the survey and the person's answers come
// as her next message; nothing is stored here. An app that does not know surveys gets the questions
// as text (AC-075).
import { parseSurveyArgs, SURVEY_OUTPUT, surveyText } from '../_shared/agent-survey.gen.ts';
import type { AgentStreamEvent } from '../_shared/ai-agent.gen.ts';

/** Shows the survey of a call; returns the call's output. */
export function runSurveyTool(
  call: { args: string; callId: string },
  emit: (event: AgentStreamEvent) => void,
  shown: boolean,
): string {
  const survey = parseSurveyArgs(call.args, call.callId);
  if (!survey) return '{"error":"invalid_arguments"}';
  emit(
    shown
      ? { type: 'extra', extra: { kind: 'survey', survey } }
      : { type: 'text', delta: `\n\n${surveyText(survey)}` },
  );
  return SURVEY_OUTPUT;
}
