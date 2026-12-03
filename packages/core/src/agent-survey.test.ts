import { describe, expect, it } from 'vitest';

import {
  parseSurveyArgs,
  surveyAnswerText,
  surveyAnswersOf,
  surveyText,
  SURVEY_LIMITS,
  type AgentSurvey,
} from './agent-survey';
import { appendStreamBlock, messagesFromItems } from './ai-agent';

// Spec 0069, REQ-027: the agent's survey — parsed from the model's call, answered as a message,
// read back from that message after a reload, shown as text to an app that does not know it.

const args = JSON.stringify({
  title: 'Abendessen am Freitag',
  questions: [
    { question: 'Wie viele?', multiple: false, options: ['2', '4', '6'], free_text: true },
    {
      question: 'Ernährung?',
      multiple: true,
      options: ['vegetarisch', 'vegan', 'ohne Nüsse'],
      free_text: false,
    },
  ],
});
const survey: AgentSurvey = {
  id: 'call_s',
  title: 'Abendessen am Freitag',
  questions: [
    { text: 'Wie viele?', multiple: false, options: ['2', '4', '6'], freeText: true },
    {
      text: 'Ernährung?',
      multiple: true,
      options: ['vegetarisch', 'vegan', 'ohne Nüsse'],
      freeText: false,
    },
  ],
};

describe('show_survey arguments', () => {
  it('AC-032: one question with a choice and free text, one with several answers', () => {
    expect(parseSurveyArgs(args, 'call_s')).toEqual(survey);
  });

  it('AC-074: at most five questions with eight options, texts cut, one line, each once', () => {
    const parsed = parseSurveyArgs(
      JSON.stringify({
        title: 'T'.repeat(200),
        questions: Array.from({ length: 9 }, (_, at) => ({
          question: at === 1 ? 'Frage 0\n' : `Frage ${at}`,
          multiple: true,
          options: [
            ' a\nb ',
            'a b',
            '',
            7,
            'x'.repeat(500),
            ...Array.from({ length: 20 }, (_, n) => `o${n}`),
          ],
          free_text: false,
        })),
      }),
      'call_s',
    );
    expect(parsed?.title).toHaveLength(SURVEY_LIMITS.title);
    expect(parsed?.questions.map((question) => question.text)).toEqual([
      'Frage 0',
      'Frage 2',
      'Frage 3',
      'Frage 4',
      'Frage 5',
    ]);
    expect(parsed?.questions[0]?.options).toHaveLength(8);
    expect(parsed?.questions[0]?.options[0]).toBe('a b');
    expect(parsed?.questions[0]?.options[1]).toHaveLength(SURVEY_LIMITS.option);
  });

  it('a question without options takes free text; broken arguments are no survey', () => {
    expect(
      parseSurveyArgs('{"questions":[{"question":"Wann?","options":null}]}', 'c')?.questions,
    ).toEqual([{ text: 'Wann?', multiple: false, options: [], freeText: true }]);
    expect(parseSurveyArgs('{"questions":[{"question":"  "}]}', 'c')).toBeUndefined();
    expect(parseSurveyArgs('{"questions":"x"}', 'c')).toBeUndefined();
    expect(parseSurveyArgs('{', 'c')).toBeUndefined();
  });
});

describe('the answers as a message', () => {
  const answers = [
    { selected: ['4'], text: '' },
    { selected: ['vegetarisch', 'ohne Nüsse'], text: '' },
  ];

  it('AC-032: a readable message names each question with its answers', () => {
    expect(surveyAnswerText(survey, answers)).toBe(
      'Wie viele?\n- 4\nErnährung?\n- vegetarisch\n- ohne Nüsse',
    );
  });

  it('AC-033: the answers come back from the message', () => {
    expect(surveyAnswersOf(survey, surveyAnswerText(survey, answers))).toEqual(answers);
  });

  it('AC-033: free text and a question left open too', () => {
    const open = [
      { selected: ['2'], text: 'vielleicht - kommt\nnoch wer' },
      { selected: [], text: '' },
    ];
    const text = surveyAnswerText(survey, open);
    expect(text).toContain('- vielleicht - kommt noch wer');
    expect(surveyAnswersOf(survey, text)).toEqual([
      { selected: ['2'], text: 'vielleicht - kommt noch wer' },
      { selected: [], text: '' },
    ]);
  });

  it('any other message is no answer to the survey', () => {
    expect(surveyAnswersOf(survey, 'Vier, alle vegetarisch')).toBeUndefined();
    expect(surveyAnswersOf(survey, 'Wie viele?\n- 4')).toBeUndefined();
    expect(surveyAnswersOf(survey, 'Wie viele?\n- 4\nErnährung?\n- Fleisch')).toBeUndefined();
    expect(surveyAnswersOf(survey, undefined)).toBeUndefined();
  });

  it('AC-074: free text is cut', () => {
    const text = surveyAnswerText(survey, [
      { selected: [], text: 'y'.repeat(2000) },
      { selected: [], text: '' },
    ]);
    expect(text.length).toBeLessThan(SURVEY_LIMITS.freeText + 100);
  });
});

describe('a survey in the conversation', () => {
  const items = [
    {
      type: 'message',
      role: 'user',
      content: [{ type: 'input_text', text: 'plan mir ein Abendessen für Freitag' }],
    },
    {
      type: 'message',
      role: 'assistant',
      content: [{ type: 'output_text', text: 'Gern, zwei Fragen:' }],
    },
    { type: 'function_call', name: 'show_survey', call_id: 'call_s', arguments: args },
    { type: 'function_call_output', call_id: 'call_s', output: '{"shown":true}' },
  ];

  it('AC-033: stands in its place for an app that knows it', () => {
    const [, answer] = messagesFromItems(items, { blocks: true, surveys: true });
    expect(answer?.extras).toEqual([{ kind: 'survey', survey }]);
    expect(answer?.blocks).toEqual([
      { type: 'text', text: 'Gern, zwei Fragen:' },
      { type: 'extra', index: 0 },
    ]);
  });

  it('AC-075: an older app gets the questions as text', () => {
    const [, answer] = messagesFromItems(items, { blocks: true });
    expect(answer?.extras).toEqual([]);
    expect(answer?.text).toBe(`Gern, zwei Fragen:\n\n${surveyText(survey)}`);
    expect(answer?.blocks).toEqual([
      { type: 'text', text: 'Gern, zwei Fragen:' },
      { type: 'text', text: surveyText(survey) },
    ]);
    expect(surveyText(survey)).toBe(
      [
        '**Abendessen am Freitag**',
        '**Wie viele?**\n- 2\n- 4\n- 6\n- oder eigene Angabe',
        '**Ernährung?** (mehrere möglich)\n- vegetarisch\n- vegan\n- ohne Nüsse',
      ].join('\n\n'),
    );
  });

  it('streams as an extra in its place', () => {
    const event = { type: 'extra', extra: { kind: 'survey', survey } } as const;
    expect(appendStreamBlock([{ type: 'text', text: 'Gern:' }], event, 0)).toEqual([
      { type: 'text', text: 'Gern:' },
      { type: 'extra', index: 0 },
    ]);
  });
});
