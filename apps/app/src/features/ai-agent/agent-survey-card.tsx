import {
  inlineSpans,
  markdownPlainText,
  surveyAnswersOf,
  surveyAnswerText,
  SURVEY_LIMITS,
  type AgentSurvey,
  type SurveyAnswer,
} from '@housekeeping/core';
import {
  Button,
  Icon,
  OptionList,
  Surface,
  Text,
  TextField,
  useTheme,
  type TextVariant,
} from '@housekeeping/ui';
import { useEffect, useEffectEvent, useState } from 'react';
import { Text as NativeText, View, type TextStyle } from 'react-native';

import { useOnlineOnly } from '@/features/shell/offline';

// Spec 0069, REQ-027: the agent asks back with a survey at its place in the chat. "Absenden" sends the
// answers as the person's next message; from then on the card only shows them, read from that
// message, so they are the same after a reload (AC-033).

export interface SurveyReply {
  /** The person's message after the survey, if there is one. */
  message?: string;
  /** Sends the answers; undefined while nothing can be sent. */
  onAnswer?: (message: string) => void;
  /** The cursor is in a field of the survey: the chat stays where it is for the keyboard. */
  onTyping: (typing: boolean) => void;
}

const NONE: SurveyAnswer = { selected: [], text: '' };
const given = (answer: SurveyAnswer) => [
  ...answer.selected,
  ...(answer.text.trim() ? [answer.text.trim()] : []),
];

/**
 * Spec 0193, REQ-011 (K11-04): the question's Markdown as the answer shows it – "**Mango-Curry**"
 * bold, never its marks. Inside a Text of the question's variant.
 */
function Marked(props: { text: string; strong: TextVariant }) {
  const theme = useTheme();
  return inlineSpans(props.text).map((span, at) => {
    const style: TextStyle[] = [];
    if (span.bold) style.push(theme.type[props.strong]);
    if (span.italic) style.push({ fontStyle: 'italic' });
    return style.length > 0 ? (
      <NativeText key={at} style={style}>
        {span.text}
      </NativeText>
    ) : (
      span.text
    );
  });
}

function Heading(props: { survey: AgentSurvey }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
      <Icon name="list-checks" size={18} color="accent" />
      <Text variant="bodyStrong" style={{ flex: 1 }}>
        {props.survey.title ? markdownPlainText(props.survey.title) : 'Kurze Rückfrage'}
      </Text>
    </View>
  );
}

/** After "Absenden", and in a chat from "Verlauf". */
function Answered(props: { survey: AgentSurvey; message: string; testID: string }) {
  const { survey, testID } = props;
  const answers = surveyAnswersOf(survey, props.message);
  return (
    <Surface testID={testID} style={{ gap: 10 }}>
      <Heading survey={survey} />
      {survey.questions.map((question, at) => {
        const lines = answers ? given(answers[at] ?? NONE) : [];
        return (
          <View key={question.text} style={{ gap: 2 }}>
            <Text variant="small" color="muted">
              <Marked text={question.text} strong="smallStrong" />
            </Text>
            {answers ? (
              <Text variant="bodyStrong" testID={`${testID}-answer-${at}`}>
                {lines.length > 0 ? lines.join(', ') : 'Keine Angabe'}
              </Text>
            ) : null}
          </View>
        );
      })}
      {answers ? null : (
        <Text variant="small" color="muted" testID={`${testID}-elsewhere`}>
          In deiner Nachricht beantwortet
        </Text>
      )}
    </Surface>
  );
}

function Form(props: { survey: AgentSurvey; reply: SurveyReply; testID: string }) {
  const { survey, testID } = props;
  const { onAnswer, onTyping } = props.reply;
  const online = useOnlineOnly();
  // A field that goes while it has the cursor (a new chat, the answers sent) may tell nobody.
  const gone = useEffectEvent(() => onTyping(false));
  useEffect(() => () => gone(), []);
  const [answers, setAnswers] = useState<readonly SurveyAnswer[]>(() =>
    survey.questions.map(() => NONE),
  );
  const change = (at: number, next: Partial<SurveyAnswer>) =>
    setAnswers((current) =>
      current.map((answer, index) => (index === at ? { ...answer, ...next } : answer)),
    );
  const empty = answers.every((answer) => given(answer).length === 0);
  return (
    <Surface testID={testID} style={{ gap: 16 }}>
      <Heading survey={survey} />
      {survey.questions.map((question, at) => (
        <View key={question.text} style={{ gap: 4 }}>
          <Text variant="rowTitle">
            <Marked text={question.text} strong="bodyStrong" />
            {question.multiple && question.options.length > 1 ? (
              <Text variant="small" color="muted">
                {'  Mehrere möglich'}
              </Text>
            ) : null}
          </Text>
          {question.options.length > 0 ? (
            <OptionList
              label={markdownPlainText(question.text)}
              options={question.options}
              multiple={question.multiple}
              value={answers[at]?.selected ?? []}
              onChange={(selected) => change(at, { selected })}
              testID={`${testID}-question-${at}`}
            />
          ) : null}
          {question.freeText ? (
            <TextField
              value={answers[at]?.text ?? ''}
              onChangeText={(text) => change(at, { text })}
              accessibilityLabel={`Eigene Angabe: ${markdownPlainText(question.text)}`}
              placeholder={question.options.length > 0 ? 'Eigene Angabe' : 'Deine Antwort'}
              maxLength={SURVEY_LIMITS.freeText}
              onFocus={() => onTyping(true)}
              onBlur={() => onTyping(false)}
              testID={`${testID}-text-${at}`}
            />
          ) : null}
        </View>
      ))}
      <View style={{ flexDirection: 'row' }}>
        <Button
          label="Absenden"
          icon="send"
          disabled={empty || !onAnswer}
          hint={online.hint ?? (empty ? 'Wähl oder schreib zuerst eine Antwort' : undefined)}
          onPress={() => onAnswer?.(surveyAnswerText(survey, answers))}
          testID={`${testID}-send`}
        />
      </View>
    </Surface>
  );
}

export function AgentSurveyCard(props: {
  survey: AgentSurvey;
  reply: SurveyReply;
  testID: string;
}) {
  const { message } = props.reply;
  return message === undefined ? <Form {...props} /> : <Answered {...props} message={message} />;
}
