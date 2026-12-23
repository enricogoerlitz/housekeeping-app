import { Children, createContext, isValidElement, useContext, useRef, type ReactNode } from 'react';
import { Platform, Pressable, View, type TextStyle, type ViewStyle } from 'react-native';

import { Checkbox, CheckboxMark, IconButton, KEEPS_FIELD, keyboardFocusRing } from './controls';
import { useHover } from './pointer';
import { Surface, Text } from './primitives';
import { ToneContext, useTheme } from './theme-context';
import { ariaRef, mergeRefs } from './hint';

export interface SectionProps {
  title?: string;
  /** Short text on the right of the title, e.g. "ca. 4 Punkte". */
  meta?: string;
  /** Element on the right of the title instead of `meta`, e.g. a small button. */
  action?: ReactNode;
  children?: ReactNode;
  testID?: string;
}

/** A titled block of a screen. Framing differs per theme; content is the same. */
export function Section(props: SectionProps) {
  const theme = useTheme();
  const { section } = theme.shape;

  const header =
    props.title || props.meta || props.action ? (
      <View
        style={{
          flexDirection: 'row',
          // A text beside the title shares its baseline; a button (taller for the finger) sits on
          // the title's middle, else it hangs below the line (spec 0156, REQ-004, R-23).
          alignItems: props.action ? 'center' : 'baseline',
          justifyContent: 'space-between',
          // Spec 0197, REQ-002: at 360 px with a large font "– 4 + Portionen" goes below "Zutaten"
          // instead of running off the screen.
          flexWrap: 'wrap',
          gap: 12,
          marginBottom: section === 'grouped' ? 7 : 10,
          paddingHorizontal: section === 'grouped' ? 14 : 0,
        }}
      >
        {props.title ? (
          <Text
            heading
            variant={section === 'grouped' ? 'sectionLabel' : 'heading'}
            color={section === 'grouped' ? 'muted' : 'text'}
            style={{ flexShrink: 1 }}
          >
            {props.title}
          </Text>
        ) : (
          <View />
        )}
        {props.action ??
          (props.meta ? (
            <Text variant="small" color="muted">
              {props.meta}
            </Text>
          ) : null)}
      </View>
    ) : null;

  return (
    <View testID={props.testID} style={{ marginBottom: 22 }}>
      {header}
      {props.children}
    </View>
  );
}

/** A small heading inside a list screen, e.g. a supermarket area. */
export function GroupLabel(props: { children: string; testID?: string }) {
  const theme = useTheme();
  const grouped = theme.shape.list === 'grouped';
  return (
    <Text
      heading
      testID={props.testID}
      variant="groupLabel"
      color={grouped ? 'muted' : 'text'}
      style={{ marginTop: 16, marginBottom: grouped ? 6 : 4, paddingHorizontal: grouped ? 14 : 0 }}
    >
      {props.children}
    </Text>
  );
}

const RowIndexContext = createContext(0);

// react-native-web passes `onKeyDown` through to the DOM; native has no such prop and ignores it.
type KeyEvent = { key: string; repeat?: boolean; preventDefault: () => void };

export interface ListProps {
  children?: ReactNode;
  testID?: string;
}

/** Container for ListRow, CheckRow and GhostRow. Separates rows the way the theme asks for. */
export function List(props: ListProps) {
  const theme = useTheme();
  const rows = Children.toArray(props.children).map((child, index) => (
    // The child's own key keeps a row's identity when rows before it leave (RowTransition).
    <RowIndexContext.Provider key={isValidElement(child) ? child.key : index} value={index}>
      {child}
    </RowIndexContext.Provider>
  ));
  if (rows.length === 0) return null;
  if (theme.shape.list === 'grouped') {
    return (
      <Surface testID={props.testID} padding={0} style={{ overflow: 'hidden' }}>
        {rows}
      </Surface>
    );
  }
  return (
    <View testID={props.testID} style={{ gap: theme.shape.list === 'tile' ? 8 : 0 }}>
      {rows}
    </View>
  );
}

export interface ListRowProps {
  title: ReactNode;
  /** "Zusatz": shown muted in parentheses behind the title. */
  note?: string;
  subtitle?: ReactNode;
  leading?: ReactNode;
  trailing?: ReactNode;
  /**
   * Buttons of their own at the right end, e.g. "− 2× +" (spec 0006). They sit outside the row's
   * press area, so a tap on them never opens the row and buttons do not nest. The row's own
   * press area then gets `${testID}-open`.
   */
  controls?: ReactNode;
  /**
   * A control of its own at the left end, e.g. CheckRow's checkbox when the row opens details
   * (spec 0194, REQ-007, Y11-08): beside the row's press area, not inside it.
   */
  beside?: ReactNode;
  onPress?: () => void;
  disabled?: boolean;
  strike?: boolean;
  /** The row shown in the detail column next to the list ("Liste und Detail"), in `accentSoft`. */
  selected?: boolean;
  /**
   * Makes the whole row one checkbox of a multi-select (SelectRow, the pantry check): read as
   * checkbox with its state, and on the web the space bar toggles it like Enter. Needs `onPress`;
   * with `controls` the row's press area is the checkbox and the controls stay buttons of their
   * own beside it.
   */
  checked?: boolean;
  /** Read by screen readers after the name, e.g. why the row cannot be chosen. */
  hint?: string;
  /** Accessible name when the title is not a plain string. */
  accessibilityLabel?: string;
  /**
   * Its text can be marked and copied with the mouse, e.g. an ingredient (spec 0197, REQ-011): on
   * the web the press area is no `<button>` element (Safari marks nothing in one), and a press that
   * leaves a selection in the row opens nothing.
   */
  selectable?: boolean;
  testID?: string;
}

/**
 * Spec 0197, REQ-002 (A11-03): a name beside buttons is at least as wide as its longest word, at
 * most the whole row, so it never breaks inside a word; a row that wraps (`flexWrap`) moves its
 * buttons to a second line instead. `minWidth: 'auto'` restores the browser's flex minimum (the
 * longest word), which `maxWidth` caps at the row — CSS clamps that minimum by the maximum, and
 * `min(min-content, 100%)` is no valid value. Native apps break words themselves.
 */
export const NAME_MIN_WIDTH: ViewStyle =
  Platform.OS === 'web'
    ? ({ minWidth: 'auto', maxWidth: '100%' } as unknown as ViewStyle)
    : { minWidth: 0 };

/**
 * Spec 0202, REQ-002 (A12-02, L12-02): a one-line text cut with "…" would otherwise be the
 * column's minimum (`NAME_MIN_WIDTH` is its widest unbreakable part), and amount and buttons went
 * to a second line for a long origin. Width 0 leaves it out of that minimum; min-width fills the
 * column.
 */
const ONE_LINE_FILL: TextStyle =
  Platform.OS === 'web' ? ({ width: 0, minWidth: '100%' } as TextStyle) : {};

/** One muted line under a row's name ("für Lasagne (Di) · …"), cut with "…" at the column. */
export function RowLine(props: { children: string; testID?: string }) {
  return (
    <Text
      variant="small"
      color="muted"
      numberOfLines={1}
      style={ONE_LINE_FILL}
      testID={props.testID}
    >
      {props.children}
    </Text>
  );
}

/** Buttons beside a name that wrap to a second line stand at its right end. */
const WRAPPED_CONTROLS: ViewStyle = { marginLeft: 'auto' };

/** A text selection inside `node`, made by marking with the mouse. */
function selectionInside(node: unknown): boolean {
  if (typeof window === 'undefined' || !(node instanceof Node)) return false;
  const selection = window.getSelection();
  if (!selection || selection.isCollapsed || selection.toString().trim() === '') return false;
  return node.contains(selection.anchorNode) || node.contains(selection.focusNode);
}

/**
 * Spec 0194, REQ-009 (Y11-10): a row's name holds the text it shows (WCAG 2.5.3), so voice control
 * can say it and a screen reader hears the subtitle: a title and subtitle missing from the given
 * name are added after it.
 */
function rowName(props: ListRowProps): string | undefined {
  const title =
    typeof props.title === 'string'
      ? props.note
        ? `${props.title} (${props.note})`
        : props.title
      : undefined;
  const parts = [props.accessibilityLabel ?? title];
  for (const shown of [title, typeof props.subtitle === 'string' ? props.subtitle : undefined]) {
    if (shown && !parts.some((part) => part?.includes(shown))) parts.push(shown);
  }
  const name = parts.filter((part): part is string => !!part);
  return name.length > 0 ? name.join(', ') : undefined;
}

export function ListRow(props: ListRowProps) {
  const pressArea = useRef<unknown>(null);
  // Spec 0197, REQ-011: a role the browser reads, on an element that is no `<button>`.
  const copyable = props.selectable === true && Platform.OS === 'web';
  const pressUnlessMarked = (onPress: () => void) =>
    copyable
      ? () => {
          if (!selectionInside(pressArea.current)) onPress();
        }
      : onPress;
  const keepNode = (node: unknown) => {
    pressArea.current = node;
  };
  const hover = useHover();
  const theme = useTheme();
  const index = useContext(RowIndexContext);
  const insideTone = useContext(ToneContext) !== undefined;
  const { list } = theme.shape;
  const c = theme.colors;

  const content = (
    <>
      {props.leading}
      <View style={{ flex: 1, minWidth: 0 }}>
        {typeof props.title === 'string' ? (
          <Text variant="rowTitle" color={props.strike ? 'muted' : 'text'} strike={props.strike}>
            {props.title}
            {props.note ? (
              <Text variant="body" color="muted">
                {' '}
                ({props.note})
              </Text>
            ) : null}
          </Text>
        ) : (
          props.title
        )}
        {typeof props.subtitle === 'string' ? (
          <Text variant="small" color="muted" style={{ marginTop: 1 }}>
            {props.subtitle}
          </Text>
        ) : (
          props.subtitle
        )}
      </View>
      {props.trailing}
    </>
  );

  const layout: ViewStyle = {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: 56,
    paddingVertical: 8,
    paddingHorizontal: list === 'hairline' ? 0 : 14,
  };
  const frame: ViewStyle =
    list === 'tile'
      ? {
          backgroundColor: c.surface,
          borderRadius: theme.shape.radius.card - 4,
          // On the plain page background a white tile needs an edge; on a tone tile it does not.
          borderWidth: insideTone ? 0 : 1,
          borderColor: c.border,
        }
      : index > 0
        ? { borderTopWidth: 1, borderTopColor: c.border }
        : {};
  // Hairline rows have no side padding; the highlight gets some without moving the text.
  const highlight: ViewStyle | null = props.selected
    ? {
        backgroundColor: c.accentSoft,
        ...(list === 'hairline'
          ? {
              paddingHorizontal: 10,
              marginHorizontal: -10,
              borderRadius: theme.shape.radius.control,
            }
          : {}),
      }
    : null;

  // A tile is a surface of its own: text on it must not inherit the tone colour.
  const wrap = (node: ReactNode) =>
    list === 'tile' ? <ToneContext.Provider value={undefined}>{node}</ToneContext.Provider> : node;

  const checkable = props.checked !== undefined;
  // react-native-web presses only role="button" with the space bar; a checkbox row does it here.
  const checkboxKeys = (onPress: () => void) =>
    checkable
      ? ({
          onKeyDown: (event: KeyEvent) => {
            if (event.key !== ' ' && event.key !== 'Spacebar') return;
            event.preventDefault();
            if (!event.repeat && !props.disabled) onPress();
          },
        } as object)
      : null;

  if (props.onPress && (props.controls || props.beside)) {
    const { paddingVertical, paddingHorizontal, ...outer } = layout;
    // Only a control beside it: the press area keeps the row's testID (a click on the row opens).
    const ownID = props.controls ? props.testID : undefined;
    const pressID = props.controls
      ? props.testID
        ? `${props.testID}-open`
        : undefined
      : props.testID;
    return wrap(
      <View
        testID={ownID}
        style={[
          outer,
          frame,
          // `stretch`: a wrapping row otherwise packs its line at the top, and the press area ends early.
          { paddingRight: paddingHorizontal, flexWrap: 'wrap', alignContent: 'stretch' },
          props.disabled ? { opacity: 0.45 } : null,
        ]}
      >
        {props.beside ? (
          <View style={{ paddingLeft: paddingHorizontal, alignSelf: 'center' }}>
            {props.beside}
          </View>
        ) : null}
        <Pressable
          testID={pressID}
          {...(checkable ? KEEPS_FIELD : null)}
          accessibilityRole={checkable ? 'checkbox' : copyable ? undefined : 'button'}
          accessibilityLabel={rowName(props)}
          accessibilityHint={props.hint}
          accessibilityState={
            checkable
              ? { disabled: !!props.disabled, checked: props.checked }
              : { disabled: !!props.disabled }
          }
          ref={mergeRefs(
            ariaRef({
              'aria-description': props.hint,
              ...(copyable && !checkable ? { role: 'button' } : {}),
            }),
            keepNode,
          )}
          aria-checked={checkable ? props.checked : undefined}
          disabled={props.disabled}
          onPress={pressUnlessMarked(props.onPress)}
          {...checkboxKeys(props.onPress)}
          style={(state) => [
            {
              flex: 1,
              ...NAME_MIN_WIDTH,
              alignSelf: 'stretch',
              flexDirection: 'row',
              alignItems: 'center',
              gap: layout.gap,
              paddingVertical,
              paddingLeft: props.beside ? 0 : paddingHorizontal,
            },
            { opacity: state.pressed ? 0.6 : 1 },
            hover((state as { hovered?: boolean }).hovered)
              ? { backgroundColor: theme.colors.surfaceSunken }
              : null,
            keyboardFocusRing(theme, (state as { focused?: boolean }).focused),
          ]}
        >
          {content}
        </Pressable>
        {props.controls ? <View style={WRAPPED_CONTROLS}>{props.controls}</View> : null}
      </View>,
    );
  }
  if (props.onPress) {
    const onPress = props.onPress;
    return wrap(
      <Pressable
        testID={props.testID}
        // Ticking is a value: the cursor stays in the field (spec 0173, REQ-002).
        {...(checkable ? KEEPS_FIELD : null)}
        accessibilityRole={checkable ? 'checkbox' : 'button'}
        accessibilityLabel={rowName(props)}
        accessibilityHint={props.hint}
        accessibilityState={
          checkable
            ? { disabled: !!props.disabled, checked: props.checked }
            : { disabled: !!props.disabled, selected: !!props.selected }
        }
        // react-native-web drops accessibilityHint and accessibilityState.
        ref={ariaRef({ 'aria-description': props.hint })}
        // Spec 0194, REQ-007 (Y11-07): the row open beside the list is the current one; a button
        // has no aria-selected.
        aria-current={!checkable && props.selected ? 'true' : undefined}
        aria-checked={checkable ? props.checked : undefined}
        disabled={props.disabled}
        onPress={onPress}
        {...checkboxKeys(onPress)}
        style={(state) => [
          layout,
          frame,
          highlight,
          { opacity: props.disabled ? 0.45 : state.pressed ? 0.6 : 1 },
          // A selected row keeps its highlight under the mouse (D-06, review 0004).
          hover((state as { hovered?: boolean }).hovered) && !props.disabled && !props.selected
            ? { backgroundColor: theme.colors.surfaceSunken }
            : null,
          keyboardFocusRing(theme, (state as { focused?: boolean }).focused),
        ]}
      >
        {content}
      </Pressable>,
    );
  }
  return wrap(
    <View testID={props.testID} style={[layout, frame, props.disabled ? { opacity: 0.45 } : null]}>
      {content}
      {props.controls}
    </View>,
  );
}

export interface CheckRowProps {
  title: string;
  note?: string;
  subtitle?: ReactNode;
  checked: boolean;
  onToggle?: () => void;
  trailing?: ReactNode;
  /** Buttons of their own outside the press area, e.g. ⋯ (see ListRow `controls`). */
  controls?: ReactNode;
  /** The checkbox cannot be pressed; with `onPress` the row still opens its details. */
  disabled?: boolean;
  /** Opens details; the checkbox still toggles on its own. */
  onPress?: () => void;
  /** The checkbox's name, e.g. "Bad putzen erledigt"; the title by default. */
  checkLabel?: string;
  /**
   * The row's own name when the subtitle is no plain text, e.g. "Bad, wöchentlich Mi, heute, dran:
   * Enrico (1 von 2), Details" (spec 0213, REQ-008, Y14-01); see ListRow `accessibilityLabel`.
   */
  accessibilityLabel?: string;
  testID?: string;
}

/** A row with a checkbox: shopping items, chores, selectable options. */
export function CheckRow(props: CheckRowProps) {
  const box = (
    <Checkbox
      testID={props.testID ? `${props.testID}-check` : undefined}
      label={props.checkLabel ?? props.title}
      checked={props.checked}
      disabled={props.disabled}
      onChange={props.onToggle ? () => props.onToggle?.() : undefined}
    />
  );
  return (
    <ListRow
      testID={props.testID}
      title={props.title}
      note={props.note}
      subtitle={props.subtitle}
      accessibilityLabel={props.accessibilityLabel}
      strike={props.checked}
      // The details open even when checking is not possible, e.g. offline (spec 0095, REQ-002).
      disabled={props.onPress ? undefined : props.disabled}
      onPress={props.onPress}
      trailing={props.trailing}
      controls={props.controls}
      // Spec 0194, REQ-007 (Y11-08): a row that opens details has its checkbox beside its button.
      beside={props.onPress ? box : undefined}
      leading={props.onPress ? undefined : box}
    />
  );
}

export interface SelectRowProps {
  title: string;
  subtitle?: string;
  selected: boolean;
  onToggle: () => void;
  /** Cannot be ticked, e.g. a recipe the collection already contains; `hint` says why. */
  disabled?: boolean;
  /** Shown under the title and read after the name, e.g. "schon enthalten" (text from the app). */
  hint?: string;
  testID?: string;
}

/**
 * A row of a multi-select in a window, e.g. "Rezepte zu „Grillabend“" (spec 0009, E16): the whole
 * row is one checkbox, a tap or the space bar toggles it. Unlike CheckRow a ticked row is not
 * struck through, because ticking means "take it", not "done".
 */
export function SelectRow(props: SelectRowProps) {
  const lines = [props.subtitle, props.hint].filter((line): line is string => !!line);
  return (
    <ListRow
      testID={props.testID}
      title={props.title}
      // The name holds the shown line, the hint in it (spec 0194, REQ-009); not read twice.
      subtitle={lines.length > 0 ? lines.join(' · ') : undefined}
      checked={props.selected}
      disabled={props.disabled}
      onPress={props.onToggle}
      leading={<CheckboxMark checked={props.selected} />}
    />
  );
}

export interface GhostRowProps {
  title: string;
  note?: string;
  /** Short text on the right, e.g. "6×". */
  meta?: string;
  onAccept: () => void;
  onDiscard: () => void;
  testID?: string;
}

/** A proposal shown in place ("Vorschlagszeile"): dashed, with accept and discard. */
export function GhostRow(props: GhostRowProps) {
  const theme = useTheme();
  return (
    <ToneContext.Provider value={undefined}>
      <View
        testID={props.testID}
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          gap: 8,
          minHeight: 56,
          paddingLeft: 14,
          paddingRight: 6,
          marginVertical: 3,
          borderWidth: 1.5,
          borderStyle: 'dashed',
          borderColor: theme.colors.textMuted,
          borderRadius: theme.shape.radius.control,
        }}
      >
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text variant="rowTitle">
            {props.title}
            {props.note ? (
              <Text variant="body" color="muted">
                {' '}
                ({props.note})
              </Text>
            ) : null}
          </Text>
        </View>
        {props.meta ? (
          <Text variant="body" color="muted">
            {props.meta}
          </Text>
        ) : null}
        <IconButton
          icon="x"
          label={`${props.title} verwerfen`}
          onPress={props.onDiscard}
          testID={props.testID ? `${props.testID}-discard` : undefined}
        />
        <IconButton
          icon="check"
          variant="filled"
          label={`${props.title} übernehmen`}
          onPress={props.onAccept}
          testID={props.testID ? `${props.testID}-accept` : undefined}
        />
      </View>
    </ToneContext.Provider>
  );
}
