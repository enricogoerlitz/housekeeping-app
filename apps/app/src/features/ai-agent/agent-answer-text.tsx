import { useAgentProposalData } from '@housekeeping/api';
import { answerBlocks, namedEntity, type AnswerBlock, type AnswerSpan } from '@housekeeping/core';
import {
  CODE_TEXT,
  CodeBlock,
  READING_WIDTH,
  space,
  Text,
  TextDetails,
  TextTable,
  useTextZoom,
  useTheme,
  type TextVariant,
} from '@housekeeping/ui';
import { useDeferredValue, type ReactNode } from 'react';
import { Text as NativeText, View, type TextStyle } from 'react-native';

import { openLink } from '@/lib/open-link';

import { useAgentOpen } from './agent-open-context';

// Spec 0075, REQ-020: the Markdown of an answer in the app's own type and colours. The parsing is
// `answerBlocks` in packages/core; nothing here ever renders HTML or loads a foreign picture.

/** Spec 0069, AC-021: a long link breaks inside its line instead of widening the chat. */
const BREAK_ANYWHERE = { overflowWrap: 'anywhere', wordBreak: 'break-word' } as object;

/** Up to this many characters a table's cell stays on one line ("Mo, 07.12.", "ca. 45 Min."). */
const SHORT_CELL = 14;

type Entity = NonNullable<ReturnType<typeof namedEntity>>;

/** The spans of one paragraph, heading or cell; nested texts take the size of the one around. */
function Spans(props: {
  spans: readonly AnswerSpan[];
  strong: TextStyle;
  /** The household's entry with this name; undefined while the answer is written. */
  entityOf: (name: string) => Entity | undefined;
  onOpen: (entity: Entity) => void;
  /** A heading's text is a name as a bold one is. */
  named?: boolean;
  testID: string;
}): ReactNode {
  const theme = useTheme();
  return props.spans.map((span, at) => {
    const style: TextStyle[] = [];
    if (span.bold) style.push(props.strong);
    if (span.italic) style.push({ fontStyle: 'italic' });
    if (span.strike || span.underline)
      style.push({
        textDecorationLine:
          span.strike && span.underline
            ? 'underline line-through'
            : span.strike
              ? 'line-through'
              : 'underline',
      });
    if (span.code) style.push(CODE_TEXT, { backgroundColor: theme.colors.surfaceSunken });
    // REQ-025: a footnote's number, quieter than the text it stands in.
    if (span.note) style.push({ color: theme.colors.textMuted });
    const url = span.url;
    if (url)
      return (
        <NativeText
          key={at}
          accessibilityRole="link"
          onPress={() => openLink(url)}
          style={[...style, { color: theme.colors.accent, textDecorationLine: 'underline' }]}
        >
          {span.text}
        </NativeText>
      );
    const target = span.bold || props.named ? props.entityOf(span.text) : undefined;
    if (target)
      return (
        <NativeText
          key={at}
          accessibilityRole="link"
          accessibilityHint={`Öffnet ${target.title}`}
          onPress={() => props.onOpen(target)}
          testID={`${props.testID}-entity-${at}`}
          style={[...style, { color: theme.colors.accent }]}
        >
          {span.text}
        </NativeText>
      );
    return style.length > 0 ? (
      <NativeText key={at} style={style}>
        {span.text}
      </NativeText>
    ) : (
      span.text
    );
  });
}

const headingVariant = (level: number): TextVariant =>
  level <= 2 ? 'heading' : level === 3 ? 'cardTitle' : 'answerStrong';

/** The room above a block: a heading stands apart from what it ends and close to its own text. */
function roomAbove(block: AnswerBlock, before: AnswerBlock | undefined, tight: boolean): number {
  if (!before) return 0;
  if (before.kind === 'heading') return block.kind === 'table' ? space.m : space.s;
  if (block.kind === 'heading' || block.kind === 'notes') return space.xxl;
  // The head of a folding part has its own room (44 pt to tap).
  if (block.kind === 'details' || before.kind === 'details') return space.xs;
  return tight ? space.s : space.l;
}

/**
 * Spec 0067 (preview feedback 28.11.): a bold name that is one of the household's recipes,
 * restaurants or activities opens it in the app; an https link opens the app's way — on the
 * iPhone's installed app iOS shows it in its in-app browser over the app.
 */
export function AnswerText(props: {
  text: string;
  streaming: boolean;
  testID: string;
  /**
   * Spec 0096, REQ-003: the Notiz of a calendar entry reads the same way, its single line breaks
   * kept and its bold words never taken for the household's names.
   */
  note?: boolean;
  /** In the small type of a tooltip (the Notiz on hover in the calendar, spec 0096). */
  small?: boolean;
}) {
  // A long answer grows many times a second: on a slow phone the text may lag, never the touch.
  const text = useDeferredValue(props.text);
  const streaming = useDeferredValue(props.streaming);
  const blocks = answerBlocks(text, streaming, { breaks: props.note });
  const body: TextVariant = props.small ? 'small' : 'answer';
  const strong: TextVariant = props.small ? 'smallStrong' : 'answerStrong';
  const theme = useTheme();
  const zoom = useTextZoom();
  const data = useAgentProposalData();
  const openEntry = useAgentOpen();
  const spansOf = (spans: readonly AnswerSpan[], strong: TextVariant, named = false) => (
    <Spans
      spans={spans}
      strong={theme.type[strong]}
      named={named}
      entityOf={(name) =>
        data && !streaming && !props.note ? namedEntity(name.trim(), data) : undefined
      }
      onOpen={(target) => openEntry({ kind: target.kind, id: target.id })}
      testID={props.testID}
    />
  );

  const render = (block: AnswerBlock, id: string): ReactNode => {
    switch (block.kind) {
      case 'paragraph':
        return (
          <Text variant={body} selectable style={BREAK_ANYWHERE}>
            {spansOf(block.spans, strong)}
          </Text>
        );
      case 'heading': {
        const variant = props.small ? strong : headingVariant(block.level);
        return (
          <Text variant={variant} heading selectable style={BREAK_ANYWHERE}>
            {spansOf(block.spans, variant, true)}
          </Text>
        );
      }
      case 'list':
        return (
          <View style={{ gap: space.s }}>
            {block.items.map((item, at) => (
              <View key={at} style={{ flexDirection: 'row', gap: space.s }}>
                <Text
                  variant={body}
                  color={item.marker ? 'muted' : 'text'}
                  align={item.marker ? 'right' : 'center'}
                  style={{ minWidth: space.xl, fontVariant: ['tabular-nums'] }}
                >
                  {item.marker ?? '•'}
                </Text>
                <View style={{ flex: 1 }}>{renderAll(item.blocks, `${id}-${at}`, true)}</View>
              </View>
            ))}
          </View>
        );
      case 'quote':
        return (
          <View
            style={{
              borderLeftWidth: 3,
              borderLeftColor: theme.colors.border,
              paddingLeft: space.m,
            }}
          >
            {renderAll(block.blocks, id, true)}
          </View>
        );
      case 'code':
        return <CodeBlock text={block.text} testID={`${id}-code`} />;
      case 'rule':
        return (
          <View
            testID={`${id}-rule`}
            style={{ height: 1, marginVertical: space.s, backgroundColor: theme.colors.border }}
          />
        );
      case 'table':
        return (
          <TextTable
            columns={block.head.map((head, column) => ({
              head: spansOf(head, 'bodyStrong'),
              align: block.align[column] ?? 'left',
              short: [head, ...block.rows.map((row) => row[column] ?? [])].every(
                (cell) => cell.reduce((sum, span) => sum + span.text.length, 0) <= SHORT_CELL,
              ),
            }))}
            rows={block.rows.map((row) => row.map((cell) => spansOf(cell, 'bodyStrong')))}
            testID={`${id}-table`}
          />
        );
      case 'details':
        return (
          <TextDetails
            summary={
              <Text variant="answerStrong" style={BREAK_ANYWHERE}>
                {spansOf(block.summary, 'answerStrong')}
              </Text>
            }
            label={block.summary.map((span) => span.text).join('')}
            expandedLabel="aufgeklappt"
            collapsedLabel="zugeklappt"
            testID={`${id}-details`}
          >
            {renderAll(block.blocks, id, true)}
          </TextDetails>
        );
      case 'notes':
        return (
          <View
            testID={`${id}-notes`}
            style={{
              gap: space.xs,
              paddingTop: space.m,
              borderTopWidth: 1,
              borderTopColor: theme.colors.border,
            }}
          >
            {block.notes.map((note) => (
              <View key={note.number} style={{ flexDirection: 'row', gap: space.s }}>
                <Text
                  variant="small"
                  color="muted"
                  align="right"
                  style={{ minWidth: space.l, fontVariant: ['tabular-nums'] }}
                >
                  {`${note.number}.`}
                </Text>
                <Text
                  variant="small"
                  color="muted"
                  selectable
                  style={[{ flex: 1 }, BREAK_ANYWHERE]}
                >
                  {spansOf(note.spans, 'smallStrong')}
                </Text>
              </View>
            ))}
          </View>
        );
    }
  };

  const renderAll = (list: readonly AnswerBlock[], id: string, tight = false): ReactNode =>
    list.map((block, at) => (
      <View
        key={at}
        style={{
          marginTop: roomAbove(block, list[at - 1], tight),
          // Lines of 60 to 80 characters on wide screens; a table may use the whole chat.
          maxWidth: block.kind === 'table' ? '100%' : READING_WIDTH,
        }}
      >
        {render(block, `${id}-${at}`)}
      </View>
    ));

  return (
    <View testID={props.testID} style={zoom}>
      {renderAll(blocks, props.testID)}
    </View>
  );
}
