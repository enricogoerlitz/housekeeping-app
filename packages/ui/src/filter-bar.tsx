import { useEffect, useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { Platform, ScrollView, useWindowDimensions, View } from 'react-native';

import { Button, Chip, FOCUS_RING_ROOM, IconButton } from './controls';
import { Row, Surface, Text } from './primitives';
import { Sheet } from './overlay';
import { ScrollRow } from './scroll-row';
import { useBreakpoint, useTheme } from './theme-context';
import { Unfold } from './unfold';

export interface FilterBarProps {
  /** First row: the search field. */
  search?: ReactNode;
  /** Text of the filter button, with the count once filters are on: "Filter (1)". */
  filterLabel: string;
  /** Number of active filters; the button is highlighted while any is on. */
  activeCount: number;
  /** The sort menu (`Menu`), next to the filter button. */
  sort?: ReactNode;
  /** Quick chips and the chips of active filters (`Chip removable`); they scroll sideways. */
  chips?: ReactNode;
  /**
   * Names of the arrows a mouse gets where chips are cut off at an edge (spec 0205, REQ-011,
   * D12-05): a normal mouse wheel does not scroll the row sideways.
   */
  chipArrows?: { previous: string; next: string };
  /** At the end of the row, outside the chips that scroll, e.g. the view switch (spec 0038). */
  trailing?: ReactNode;
  /** All filter fields. Phones: a medium window; wider screens: unfolds below the row. */
  panel: ReactNode;
  /** Title of the window on phones. */
  panelTitle: string;
  /**
   * How the filter words of the search are written (spec 0070, AC-048): "ⓘ" at the top of the
   * panel shows it.
   */
  help?: ReactNode;
  resetLabel: string;
  onReset: () => void;
  /** What the window's main button does, with the live count: "8 Rezepte zeigen". */
  applyLabel: string;
  /** Wide screens: folds the panel away again ("Einklappen"). */
  collapseLabel: string;
  /** Parts get `${testID}-filter`, `-panel`, `-reset`, `-apply`, `-collapse`. */
  testID?: string;
}

/**
 * The controls above a filtered list (spec 0005, REQ-007): at most two rows, the search field and
 * one row with filter button, sort menu and quick chips. Filters apply at once; on phones the panel
 * is a medium window whose button only closes it.
 */
/** Room below the unfolded fields for "Zurücksetzen", "Einklappen" and a margin. */
const PANEL_FOOTER_ROOM = 72;
const PANEL_MIN_HEIGHT = 160;

/**
 * The height the fields of the unfolded panel may take (spec 0070, AC-006): down to the window's
 * bottom edge minus its buttons, so a long panel scrolls inside itself instead of running out.
 */
export function unfoldedPanelMaxHeight(windowHeight: number, top: number): number {
  return Math.max(PANEL_MIN_HEIGHT, windowHeight - top - PANEL_FOOTER_ROOM);
}

export function FilterBar(props: FilterBarProps) {
  const { isPhone, bp } = useBreakpoint();
  // Below desktop width the chips need the whole row: the view switch goes beside the search, so
  // no cut chip peeks out under it (review 03.12., finding 36).
  const besideSearch = bp !== 'desktop' && props.trailing !== undefined;
  const c = useTheme().colors;
  const [open, setOpen] = useState(false);
  const unfolded = open && !isPhone;
  const { height: windowHeight } = useWindowDimensions();
  const fields = useRef<ComponentRef<typeof ScrollView>>(null);
  const [fieldsTop, setFieldsTop] = useState(0);
  const [helpOpen, setHelpOpen] = useState(false);
  const id = (part: string) => (props.testID ? `${props.testID}-${part}` : undefined);
  const panel = (
    <>
      {props.help ? (
        <View style={{ gap: 6, marginBottom: 12 }}>
          <Row gap={4}>
            <Text variant="smallStrong">Filterwörter in der Suche</Text>
            <IconButton
              icon="info"
              size={32}
              label={helpOpen ? 'Filterwörter ausblenden' : 'Filterwörter zeigen'}
              onPress={() => setHelpOpen(!helpOpen)}
              testID={id('help')}
            />
          </Row>
          {/* Glides open and closed (spec 0090, U-31). */}
          <Unfold open={helpOpen}>{props.help}</Unfold>
        </View>
      ) : null}
      {props.panel}
    </>
  );
  useEffect(() => {
    // The unfolded panel is no modal: Escape closes it here on the web (spec 0008, platforms).
    if (!unfolded || Platform.OS !== 'web' || typeof document === 'undefined') return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [unfolded]);
  const reset = (
    <Button
      label={props.resetLabel}
      variant="link"
      size="sm"
      onPress={props.onReset}
      testID={id('reset')}
    />
  );

  return (
    <View testID={props.testID} style={{ gap: 10 }}>
      {besideSearch ? (
        <View
          testID={id('search-row')}
          // Above the chip row after it: the suggestions under the field float over it (Enrico,
          // 08.12.: "Schlagwort:" showed behind the chips on the phone).
          style={{ flexDirection: 'row', alignItems: 'center', gap: 8, zIndex: 1 }}
        >
          <View style={{ flex: 1, minWidth: 0 }}>{props.search}</View>
          {props.trailing}
        </View>
      ) : (
        props.search
      )}
      <View testID={id('row')} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        {/* The chips end at the hairline, faded, never under what stays (review 03.12., 36). */}
        <View
          style={{
            flex: 1,
            minWidth: 0,
            overflow: 'hidden',
            // Room for the focus ring of a chip, inside the clip.
            marginVertical: -FOCUS_RING_ROOM,
            paddingVertical: FOCUS_RING_ROOM,
            marginLeft: -FOCUS_RING_ROOM,
            paddingLeft: FOCUS_RING_ROOM,
          }}
        >
          <ScrollRow arrows={props.chipArrows}>
            <Chip
              label={props.filterLabel}
              icon="list-filter"
              selected={props.activeCount > 0}
              opensWindow
              onPress={() => setOpen(!open)}
              testID={id('filter')}
            />
            {props.sort}
            {props.chips}
          </ScrollRow>
        </View>
        {props.trailing && !besideSearch ? (
          <>
            {/* A hairline keeps the chips that scroll apart from what stays (review 0003). */}
            <View
              aria-hidden
              style={{
                width: 1,
                alignSelf: 'stretch',
                marginVertical: 6,
                backgroundColor: c.border,
              }}
            />
            {props.trailing}
          </>
        ) : null}
      </View>
      {isPhone ? (
        <Sheet
          visible={open}
          onClose={() => setOpen(false)}
          title={props.panelTitle}
          size="m"
          testID={id('panel')}
          // The live count ("24 Rezepte · 2 Sammlungen zeigen") gets the whole width, so it stays
          // on one line at 390 px; "Zurücksetzen" below it (review 0003).
          footer={
            <View style={{ gap: 2, alignItems: 'center' }}>
              <View style={{ alignSelf: 'stretch' }}>
                <Button
                  label={props.applyLabel}
                  full
                  onPress={() => setOpen(false)}
                  testID={id('apply')}
                />
              </View>
              {/* A Button aligns itself to the start; the wrapper centres it. */}
              <View>{reset}</View>
            </View>
          }
        >
          {panel}
        </Sheet>
      ) : (
        <Unfold open={open}>
          <Surface testID={id('panel')} style={{ gap: 12 }}>
            <ScrollView
              ref={fields}
              onLayout={() =>
                fields.current?.measureInWindow((_x, y) => setFieldsTop(Math.max(0, y)))
              }
              style={{ maxHeight: unfoldedPanelMaxHeight(windowHeight, fieldsTop) }}
              testID={id('fields')}
            >
              {panel}
            </ScrollView>
            <View
              style={{
                flexDirection: 'row',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: 12,
              }}
            >
              {reset}
              <Button
                label={props.collapseLabel}
                icon="chevron-up"
                variant="secondary"
                size="sm"
                onPress={() => setOpen(false)}
                testID={id('collapse')}
              />
            </View>
          </Surface>
        </Unfold>
      )}
    </View>
  );
}

/**
 * One field of a filter panel: its title and the chips below it. Never wider than the panel, so
 * a long run of chips (13 cuisines) wraps inside it instead of running out (spec 0036, AC-005).
 */
export function FilterSection(props: {
  title: string;
  children: ReactNode;
  /** Below the chips, outside their row, e.g. "Mehr anzeigen (5)" (spec 0095, REQ-005). */
  footer?: ReactNode;
  testID?: string;
}) {
  return (
    // maxWidth keeps it inside the panel; it never shrinks, or the sheet of a phone (a column)
    // squeezes it to its title (spec 0037).
    <View style={{ gap: 8, flexShrink: 0, maxWidth: '100%' }} testID={props.testID}>
      <Text variant="smallStrong">{props.title}</Text>
      <Row wrap gap={8}>
        {props.children}
      </Row>
      {props.footer}
    </View>
  );
}
