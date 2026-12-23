import { usePhoto } from '@housekeeping/api';
import { listViewOf, opensQuickView, type ListView, type ListViewArea } from '@housekeeping/core';
import {
  IconButton,
  keyboardFocusRing,
  linkPress,
  MediaCard,
  Surface,
  useBreakpoint,
  useHover,
  useTheme,
  ViewSwitch,
  type IconName,
} from '@housekeeping/ui';
import type { ReactNode } from 'react';
import { Pressable } from 'react-native';

import { useSettings } from '@/lib/settings';

/** Tiles: at least this wide, two side by side on phones (as the recipe tiles, spec 0008). */
const TILE_GRID = { minColumnWidth: 260, minColumns: 2 };
/** In the column next to an open entry: two where there is room, one on tablets. */
const TILE_COLUMN_GRID = { minColumnWidth: 180, minColumns: 1 };
/** The list column next to an open entry on wide screens ("Liste und Detail"). */
const LIST_COLUMN_WIDTH = 380;
/** Tiles get more of it, for two side by side (spec 0076, REQ-005). */
const TILE_COLUMN_WIDTH = 480;

const VIEWS = [
  { value: 'tiles', label: 'Kacheln', icon: 'layout-grid' },
  { value: 'list', label: 'Liste', icon: 'list' },
] as const;

/**
 * The view of one area as chosen on this device (spec 0038, REQ-001), and whether an entry opens
 * beside the list (quick view) instead of on its own page. `addressed` is the entry the address
 * names: on wide screens it stands beside the list (`selectedId`), and then tiles open there too
 * (spec 0076, REQ-005). `tileOpensBeside`: tiles offer the window button.
 */
export function useListView(area: ListViewArea, addressed?: string) {
  const settings = useSettings();
  // Spec 0197, REQ-001: beside the list only from the split width; below it the page opens.
  const { split: isWide } = useBreakpoint();
  const view = listViewOf(settings.listViews, area);
  const selectedId = isWide ? addressed : undefined;
  const setView = (next: ListView) =>
    settings.update({ listViews: { ...settings.listViews, [area]: next } });
  return {
    view,
    selectedId,
    quick: opensQuickView(view, isWide, selectedId !== undefined),
    tileOpensBeside: isWide && view === 'tiles' && selectedId === undefined,
    tileGrid: selectedId === undefined ? TILE_GRID : TILE_COLUMN_GRID,
    columnWidth: view === 'tiles' ? TILE_COLUMN_WIDTH : LIST_COLUMN_WIDTH,
    setView,
  };
}

/** What the tiles of a list share when an entry can stand beside them (spec 0076, REQ-005). */
export interface BesideProps {
  /** This one stands beside the tiles; undefined while nothing does. */
  selected?: boolean;
  /** The window button opens the entry beside the tiles; undefined without the button. */
  onOpenBeside?: () => void;
  /** Instead of the window button, e.g. ⋯ of a card in the agent's chat (spec 0069, REQ-024). */
  action?: ReactNode;
}

/** The window button at the bottom right of a tile: opens the entry beside the tiles. */
export function OpenBesideButton(props: { name: string; onPress: () => void; testID: string }) {
  return (
    <IconButton
      icon="panel-right"
      label={`${props.name} rechts öffnen`}
      onPress={props.onPress}
      testID={props.testID}
    />
  );
}

/**
 * From the desktop width on rows are at least this tall with a photo this big (spec 0076, REQ-004):
 * a recipe with two lines of details fits, so the rows of all three lists are equally tall.
 */
const DESKTOP_ROW_HEIGHT = 120;
const DESKTOP_ROW_PHOTO = 80;

/** Side of the photo of a list entry; `small` is the list's own below the desktop width. */
export function useRowPhoto(small: number): number {
  return useBreakpoint().bp === 'desktop' ? DESKTOP_ROW_PHOTO : small;
}

/** The taller rows of the desktop have room for a name on two lines. */
export function useRowTitleLines(): number {
  return useBreakpoint().bp === 'desktop' ? 2 : 1;
}

/**
 * The card of one list entry ("Liste") of recipes, restaurants and activities: a real link to its
 * page (spec 0074), its surface sinks under the mouse like a tile's (spec 0076, REQ-003), and
 * `selected` marks the entry shown beside the list.
 */
/** The padding of a `flat` ListEntry, e.g. to lay a button over its photo from outside. */
export const FLAT_ROW_PADDING = 8;

export function ListEntry(props: {
  label: string;
  /** Its page; without one (a Gerät opens its sheet, spec 0145) the entry is a button. */
  href?: string;
  selected: boolean;
  onPress: () => void;
  /** A row of a table-like list, whose frame marks the selected one (spec 0069, REQ-024). */
  flat?: boolean;
  children: ReactNode;
  testID: string;
}) {
  const theme = useTheme();
  const hover = useHover();
  const { bp } = useBreakpoint();
  return (
    <Pressable
      testID={props.testID}
      accessibilityRole="button"
      accessibilityLabel={props.label}
      aria-current={props.selected ? 'true' : undefined}
      {...(props.href ? linkPress(props.href, props.onPress) : { onPress: props.onPress })}
      style={(state) => [
        {
          opacity: state.pressed ? 0.75 : 1,
          borderRadius: theme.shape.radius.card,
          // Entries of one grid row share its height.
          flexGrow: 1,
        },
        keyboardFocusRing(theme, (state as { focused?: boolean }).focused),
      ]}
    >
      {(state) => (
        <Surface
          padding={props.flat ? FLAT_ROW_PADDING : 12}
          style={[
            {
              flexGrow: 1,
              flexDirection: 'row',
              alignItems: 'center',
              gap: 12,
              minHeight: bp === 'desktop' && !props.flat ? DESKTOP_ROW_HEIGHT : undefined,
            },
            props.flat ? { borderWidth: 0, backgroundColor: 'transparent' } : null,
            props.selected && !props.flat
              ? { borderWidth: 1.5, borderColor: theme.colors.accent }
              : hover((state as { hovered?: boolean }).hovered) && !props.selected
                ? { backgroundColor: theme.colors.surfaceSunken }
                : null,
          ]}
        >
          {props.children}
        </Surface>
      )}
    </Pressable>
  );
}

/** The two symbols "Kacheln" and "Liste" at the end of the filter row (spec 0038, decision 1). */
export function ListViewSwitch(props: {
  value: ListView;
  onChange: (view: ListView) => void;
  testID: string;
}) {
  return (
    <ViewSwitch
      options={VIEWS}
      value={props.value}
      onChange={props.onChange}
      label="Ansicht"
      testID={props.testID}
    />
  );
}

/**
 * A restaurant or an activity as a tile (spec 0038, AC-006): its own photo big in 4:3, else its
 * symbol; the meta line below the name.
 */
export function PlaceTile(
  props: BesideProps & {
    name: string;
    photoPath: string | undefined;
    placeholderIcon: IconName;
    meta?: ReactNode;
    /** Top right, outside the pressable card (the toggles of spec 0041, AC-017). */
    corner?: ReactNode;
    onPress: () => void;
    /** Its page, for a new tab (spec 0074, AC-007). */
    href?: string;
    testID: string;
  },
) {
  const { isPhone } = useBreakpoint();
  const photo = usePhoto(props.photoPath, 'thumb');
  return (
    <MediaCard
      testID={props.testID}
      title={props.name}
      image={photo.uri ? { uri: photo.uri } : undefined}
      placeholderIcon={props.placeholderIcon}
      layout="photoTop"
      photoAspectRatio={4 / 3}
      size={isPhone || props.selected !== undefined ? 'm' : 'l'}
      meta={props.meta}
      corner={props.corner}
      action={
        props.action ??
        (props.onOpenBeside ? (
          <OpenBesideButton
            name={props.name}
            onPress={props.onOpenBeside}
            testID={`${props.testID}-beside`}
          />
        ) : undefined)
      }
      selected={props.selected}
      onPress={props.onPress}
      href={props.href}
    />
  );
}
