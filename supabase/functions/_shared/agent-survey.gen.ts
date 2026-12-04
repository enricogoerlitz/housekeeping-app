// Generated from packages/core/src/agent-survey.ts by `pnpm gen:edge` — do not edit.
import { z } from 'zod';

// Spec 0069, REQ-027: the survey through which the agent asks back (`show_survey`) — a UI tool like
// show_suggestions: shown by the app, closed without a model run. The person's answers go to the
// agent as an ordinary message; its form is fixed, so the chosen answers are read back from it after
// a reload and nothing more is stored. Copied into the edge functions by `pnpm gen:edge`, so it
// imports nothing but zod.

export const SURVEY_TOOL = 'show_survey';

/** AC-074. */
export const SURVEY_LIMITS = {
  questions: 5,
  options: 8,
  title: 60,
  question: 200,
  option: 80,
  freeText: 500,
} as const;

export const AgentSurveySchema = z.strictObject({
  /** The function call it came from. */
  id: z.string().min(1).max(200),
  title: z.string().min(1).max(SURVEY_LIMITS.title).optional(),
  questions: z
    .array(
      z.strictObject({
        text: z.string().min(1).max(SURVEY_LIMITS.question),
        /** Several answers may be chosen. */
        multiple: z.boolean(),
        options: z.array(z.string().min(1).max(SURVEY_LIMITS.option)).max(SURVEY_LIMITS.options),
        freeText: z.boolean(),
      }),
    )
    .min(1)
    .max(SURVEY_LIMITS.questions),
});
export type AgentSurvey = z.infer<typeof AgentSurveySchema>;

/** What the person chose and wrote for one question. */
export interface SurveyAnswer {
  selected: readonly string[];
  text: string;
}

/** The tool's parameters; household-agent.yaml carries exactly these (foundry/src/run.test.ts). */
export const SURVEY_PARAMETERS = {
  type: 'object',
  additionalProperties: false,
  required: ['title', 'questions'],
  properties: {
    title: { type: ['string', 'null'], description: 'Kurzer Titel, z. B. „Abendessen am Freitag“' },
    questions: {
      type: 'array',
      description: 'Höchstens 5 Fragen, so wenige wie möglich',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['question', 'multiple', 'options', 'free_text'],
        properties: {
          question: { type: 'string', description: 'Kurze Frage, z. B. „Wie viele?“' },
          multiple: { type: 'boolean', description: 'true: mehrere Antworten möglich' },
          options: {
            type: 'array',
            items: { type: 'string' },
            description: 'Höchstens 8 kurze Antworten zur Auswahl; leer bei reinem Freitext',
          },
          free_text: { type: 'boolean', description: 'true: zusätzlich eigene Angabe als Text' },
        },
      },
    },
  },
} as const;

const CONTROLS = /[\u0000-\u001f\u007f-\u009f]+/g;
const oneLine = (value: unknown, max: number): string =>
  typeof value === 'string'
    ? value.replace(CONTROLS, ' ').replace(/\s+/g, ' ').trim().slice(0, max).trim()
    : '';

const ArgsSchema = z.object({
  title: z.unknown().optional(),
  questions: z.array(
    z.object({
      question: z.unknown().optional(),
      multiple: z.unknown().optional(),
      options: z.unknown().optional(),
      free_text: z.unknown().optional(),
    }),
  ),
});

/**
 * Security check G3: the person sends a chosen option verbatim, so an address in it would count as a
 * link she sent herself (read_page, draft_recipe).
 */
const WEB_ADDRESS = /https?:\/\//i;

/** The survey of a call (model output: every field checked, cut and once); undefined: none. */
export function parseSurveyArgs(args: string, callId: string): AgentSurvey | undefined {
  let json: unknown;
  try {
    json = JSON.parse(args);
  } catch {
    return undefined;
  }
  const parsed = ArgsSchema.safeParse(json);
  if (!parsed.success) return undefined;
  const questions: AgentSurvey['questions'] = [];
  for (const raw of parsed.data.questions) {
    // A leading dash would read as an answer (`surveyAnswersOf`).
    const text = oneLine(raw.question, SURVEY_LIMITS.question).replace(/^[-–•*\s]+/, '');
    if (!text || WEB_ADDRESS.test(text) || questions.some((question) => question.text === text))
      continue;
    if (questions.length >= SURVEY_LIMITS.questions) break;
    const options = (Array.isArray(raw.options) ? raw.options : [])
      .map((option) => oneLine(option, SURVEY_LIMITS.option))
      .filter((option) => option && !WEB_ADDRESS.test(option));
    const kept = [...new Set(options)].slice(0, SURVEY_LIMITS.options);
    questions.push({
      text,
      multiple: raw.multiple === true,
      options: kept,
      freeText: raw.free_text === true || kept.length === 0,
    });
  }
  const title = oneLine(parsed.data.title, SURVEY_LIMITS.title);
  const survey = AgentSurveySchema.safeParse({
    id: callId,
    ...(title ? { title } : {}),
    questions,
  });
  return survey.success ? survey.data : undefined;
}

/** The output of the call in the conversation. */
export const SURVEY_OUTPUT = JSON.stringify({
  shown: true,
  note: 'Die Umfrage steht im Chat. Die Antworten kommen als nächste Nachricht der Person.',
});

/** AC-075, "Kopieren" and the export: the questions as Markdown. */
export function surveyText(survey: AgentSurvey): string {
  return [
    ...(survey.title ? [`**${survey.title}**`] : []),
    ...survey.questions.map((question) =>
      [
        `**${question.text}**${question.multiple ? ' (mehrere möglich)' : ''}`,
        ...question.options.map((option) => `- ${option}`),
        ...(question.freeText && question.options.length > 0 ? ['- oder eigene Angabe'] : []),
      ].join('\n'),
    ),
  ].join('\n\n');
}

const NO_ANSWER = 'keine Angabe';

/** AC-032: the message with the answers, each question followed by its answers as "- …" lines. */
export function surveyAnswerText(survey: AgentSurvey, answers: readonly SurveyAnswer[]): string {
  return survey.questions
    .map((question, at) => {
      const answer = answers[at];
      const text = oneLine(answer?.text, SURVEY_LIMITS.freeText);
      const chosen = question.options.filter((option) => answer?.selected.includes(option));
      const lines = [...chosen, ...(text ? [text] : [])];
      return [
        question.text,
        ...(lines.length > 0 ? lines : [NO_ANSWER]).map((line) => `- ${line}`),
      ].join('\n');
    })
    .join('\n');
}

/**
 * AC-033: the answers of the message that followed the survey; undefined when it is another one (the
 * person wrote instead, or edited it).
 */
export function surveyAnswersOf(
  survey: AgentSurvey,
  message: string | undefined,
): SurveyAnswer[] | undefined {
  const lines = message?.trim().split('\n') ?? [];
  let at = 0;
  const answers = survey.questions.map((question): SurveyAnswer => {
    if (lines[at] === question.text) at += 1;
    const given: string[] = [];
    for (; lines[at]?.startsWith('- '); at += 1) given.push(lines[at]!.slice(2));
    const selected = question.options.filter((option) => given.includes(option));
    const own = given.filter((line) => !question.options.includes(line) && line !== NO_ANSWER);
    return { selected, text: question.freeText ? own.join(' ') : '' };
  });
  return message !== undefined && surveyAnswerText(survey, answers) === message.trim()
    ? answers
    : undefined;
}

/**
 * Review 03.12.: the person's bubble shows her answers in one short line, "4 · vegetarisch, ohne
 * Nüsse" (questions left open drop out); the message to the agent keeps its fixed form. Undefined
 * when the message is no answer to the survey.
 */
export function surveyAnswerSummary(
  survey: AgentSurvey,
  message: string | undefined,
): string | undefined {
  const answers = surveyAnswersOf(survey, message);
  if (!answers) return undefined;
  const parts = answers
    .map((answer) => [...answer.selected, ...(answer.text ? [answer.text] : [])].join(', '))
    .filter(Boolean);
  return parts.length > 0 ? parts.join(' · ') : NO_ANSWER;
}

/**
 * "Bearbeiten" of an answer to the survey starts from the short line of its bubble (spec 0075,
 * AC-062). Sent unchanged it stays the fixed form; changed, it is the person's own message.
 */
export function surveyEditedMessage(survey: AgentSurvey, message: string, edited: string): string {
  const line = surveyAnswerSummary(survey, message);
  return line !== undefined && edited.trim() === line ? message : edited;
}

/**
 * Security check G3: what of a message the person wrote herself. Of an answer to `survey` (its fixed
 * form) the questions and the chosen options are the model's words and go ("Was darf weg?" reads as
 * a wish to delete); her own text stays. Anything else is all hers.
 */
export function ownSurveyText(survey: AgentSurvey | undefined, message: string): string {
  if (!survey || !surveyAnswersOf(survey, message)) return message;
  const model = new Set(
    survey.questions.flatMap((question) => [
      question.text,
      ...question.options.map((option) => `- ${option}`),
    ]),
  );
  return message
    .trim()
    .split('\n')
    .filter((line) => !model.has(line))
    .join('\n');
}

const texts = (item: { content?: unknown }): string[] =>
  Array.isArray(item.content)
    ? (item.content as ({ text?: unknown } | null)[]).flatMap((part) =>
        typeof part?.text === 'string' ? [part.text] : [],
      )
    : [];

/**
 * The survey `message` may answer: the newest `show_survey` call of the conversation (items newest
 * first) after the person's previous message. The message itself may stand there already (asked
 * again).
 */
export function answeredSurvey(
  newestFirst: readonly unknown[],
  message: string,
): AgentSurvey | undefined {
  for (const raw of newestFirst) {
    const item = (raw ?? {}) as { type?: unknown; role?: unknown; content?: unknown };
    if (item.type === 'message' && item.role === 'user') {
      if (texts(item).includes(message)) continue;
      return undefined;
    }
    if (isSurveyCall(raw)) return surveyOfCall(raw);
  }
  return undefined;
}

/** A `show_survey` call among the conversation's items. */
export const isSurveyCall = (raw: unknown): boolean => {
  const item = (raw ?? {}) as { type?: unknown; name?: unknown };
  return item.type === 'function_call' && item.name === SURVEY_TOOL;
};

/** The survey a `show_survey` call of the conversation showed. */
export function surveyOfCall(raw: unknown): AgentSurvey | undefined {
  const item = (raw ?? {}) as { call_id?: unknown; arguments?: unknown };
  return isSurveyCall(raw) && typeof item.arguments === 'string' && typeof item.call_id === 'string'
    ? parseSurveyArgs(item.arguments, item.call_id)
    : undefined;
}
