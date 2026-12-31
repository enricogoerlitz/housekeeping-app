import { Image, type ImageSource } from 'expo-image';
import { linkPress } from './link-press';
import { markPhotoShown, photoFadeMs } from './photo-fade';
import { Children, isValidElement, useEffect, useState, type ReactNode } from 'react';
import {
  AccessibilityInfo,
  Animated,
  Easing,
  Image as RNImage,
  Platform,
  Pressable,
  View,
  type LayoutChangeEvent,
  type StyleProp,
  type ViewStyle,
} from 'react-native';

import { collageInsets, collageLayout } from './collage-layout';
import { Button, Checkbox, keyboardFocusRing } from './controls';
import { useHover } from './pointer';
import type { IconName } from './icons';
import { useKeyboard } from './keyboard';
import { Icon, Surface, Text, TITLE_BREAK } from './primitives';
import { ToneContext, useTheme } from './theme-context';
import { useTooltip } from './tooltip';
import type { KindColor, Tone } from './themes';

const AVATAR_SIZES = { xs: 18, s: 26, m: 40, l: 56 } as const;
// Initials stay white on every member colour; member colours are chosen dark enough for that.
const ON_MEMBER_COLOR = '#FFFFFF';

export interface AvatarProps {
  name: string;
  /** The member's colour (from the data, not from the theme). */
  color: string;
  size?: keyof typeof AVATAR_SIZES;
  /** Beside the written name, e.g. in the profile entry: hidden from screen readers (spec 0194). */
  decorative?: boolean;
  testID?: string;
}

export function Avatar(props: AvatarProps) {
  const theme = useTheme();
  const size = AVATAR_SIZES[props.size ?? 's'];
  const face = theme.type.smallStrong;
  return (
    <View
      testID={props.testID}
      accessibilityRole={props.decorative ? undefined : 'image'}
      accessibilityLabel={props.decorative ? undefined : props.name}
      aria-hidden={props.decorative || undefined}
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: props.color,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <Text
        variant="smallStrong"
        style={{
          color: ON_MEMBER_COLOR,
          fontSize: Math.round(size * 0.44),
          lineHeight: size,
          fontFamily: face.fontFamily,
        }}
      >
        {props.name.charAt(0).toUpperCase()}
      </Text>
    </View>
  );
}

export function AvatarStack(props: {
  members: { id: string; name: string; color: string }[];
  size?: keyof typeof AVATAR_SIZES;
  /** Read instead of the names, as one image, e.g. "dran: Nadja" (text from the app). */
  accessibilityLabel?: string;
}) {
  const theme = useTheme();
  const labelled = props.accessibilityLabel !== undefined;
  return (
    <View
      style={{ flexDirection: 'row' }}
      accessible={labelled || undefined}
      accessibilityRole={labelled ? 'image' : undefined}
      accessibilityLabel={props.accessibilityLabel}
    >
      {props.members.map((member, index) => (
        <View
          key={member.id}
          style={{
            marginLeft: index === 0 ? 0 : -7,
            borderRadius: 999,
            borderWidth: index === 0 ? 0 : 2,
            borderColor: theme.colors.surface,
          }}
        >
          <Avatar name={member.name} color={member.color} size={props.size} />
        </View>
      ))}
    </View>
  );
}

export interface BadgeProps {
  label: string;
  /** neutral = grey; success = green; warn = orange; accent = theme accent; or an area colour. */
  tone?: 'neutral' | 'success' | 'warn' | 'accent' | Tone;
  icon?: IconName;
  testID?: string;
}

/** A small static tag, e.g. "vegan", "Vorrat", "neu". */
export function Badge(props: BadgeProps) {
  const theme = useTheme();
  const c = theme.colors;
  const tone = props.tone ?? 'neutral';
  const colors =
    tone === 'neutral'
      ? { bg: c.surfaceSunken, fg: c.text }
      : tone === 'success'
        ? c.tones.liste
        : tone === 'warn'
          ? { bg: c.warnBg, fg: c.warnText }
          : tone === 'accent'
            ? { bg: c.accentSoft, fg: c.accent === c.text ? c.text : c.accent }
            : c.tones[tone];
  return (
    <ToneContext.Provider value={{ fg: colors.fg }}>
      <View
        testID={props.testID}
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          gap: 4,
          alignSelf: 'flex-start',
          paddingHorizontal: 8,
          paddingVertical: 3,
          borderRadius: 8,
          backgroundColor: colors.bg,
        }}
      >
        {props.icon ? <Icon name={props.icon} size={13} /> : null}
        <Text
          variant="caption"
          style={{
            fontFamily: theme.type.smallStrong.fontFamily,
            fontWeight: theme.type.smallStrong.fontWeight,
          }}
        >
          {props.label}
        </Text>
      </View>
    </ToneContext.Provider>
  );
}

export interface PhotoProps {
  /** Bundled image (require) or undefined for the placeholder. */
  source?: ImageSource | number;
  /** Shown as placeholder when there is no image. */
  placeholderIcon?: IconName;
  /**
   * The photo is on its way: a calm surface of the final size instead of the symbol, so nothing
   * pops or shifts when it fades in (spec 0034, AC-010).
   */
  loading?: boolean;
  /**
   * With `loading`: the surface breathes like a generating photo and is read as a progress
   * indicator with this label (the recipe page, spec 0071, AC-013); lists keep the calm surface.
   */
  loadingLabel?: string;
  /**
   * The photo is being generated (spec 0045, REQ-005): the surface pulses softly around a sparkle
   * and is read as a progress indicator with this label; still when the system reduces motion.
   */
  generating?: string;
  width?: number | `${number}%`;
  height?: number;
  aspectRatio?: number;
  radius?: number;
  /** Describes the picture; omit for decorative images. */
  alt?: string;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

export function Photo(props: PhotoProps) {
  const theme = useTheme();
  const radius = props.radius ?? theme.shape.radius.photo;
  const box: ViewStyle = {
    width: props.width ?? '100%',
    height: props.height,
    aspectRatio: props.aspectRatio,
    borderRadius: radius,
    overflow: 'hidden',
    backgroundColor: theme.colors.surfaceSunken,
  };
  if (props.generating !== undefined) {
    return (
      <GeneratingPhoto
        label={props.generating}
        box={box}
        style={props.style}
        testID={props.testID}
      />
    );
  }
  if (props.source === undefined && props.loading && props.loadingLabel !== undefined) {
    return (
      <LoadingPhoto
        label={props.loadingLabel}
        box={box}
        style={props.style}
        testID={props.testID}
      />
    );
  }
  if (props.source === undefined) {
    return (
      <View
        testID={props.testID}
        style={[box, { alignItems: 'center', justifyContent: 'center' }, props.style]}
      >
        {props.loading ? null : (
          <ToneContext.Provider value={undefined}>
            <Icon name={props.placeholderIcon ?? 'utensils'} size={26} color="muted" />
          </ToneContext.Provider>
        )}
      </View>
    );
  }
  return (
    <View testID={props.testID} style={[box, props.style]}>
      {/* Spec 0194, REQ-008 (Y11-09): a photo without a name is decoration (alt=""). */}
      <ListImage
        source={props.source}
        accessibilityLabel={props.alt ?? ''}
        accessible={!!props.alt}
      />
    </View>
  );
}

/**
 * A photo filling its frame. It fades in only the first time this session (spec 0070, AC-041), so
 * a list that mounts again after a tab swipe shows its photos at once instead of flashing; never
 * with reduced motion (spec 0082, AC-002).
 */
function ListImage(props: {
  source: ImageSource | number;
  accessibilityLabel?: string;
  accessible: boolean;
}) {
  const [fade] = useState(() => photoFadeMs(props.source));
  // People who asked for less motion get the photo without the fade (spec 0082, AC-002).
  const reduceMotion = useReduceMotion();
  const uri = typeof props.source === 'number' ? undefined : props.source.uri;
  // On the web expo-image hides a new image until its load event, a blank frame even for a photo
  // the browser has; the image of react-native-web shows a known one in the first frame.
  if (Platform.OS === 'web' && fade === 0 && uri) {
    return (
      <RNImage
        source={{ uri }}
        resizeMode="cover"
        accessibilityLabel={props.accessibilityLabel}
        accessible={props.accessible}
        style={{ width: '100%', height: '100%' }}
      />
    );
  }
  return (
    <Image
      source={props.source}
      contentFit="cover"
      accessibilityLabel={props.accessibilityLabel}
      accessible={props.accessible}
      style={{ width: '100%', height: '100%' }}
      transition={reduceMotion ? 0 : fade}
      onLoad={() => {
        markPhotoShown(props.source);
        // Lets react-native-web know it, for the first frame above.
        if (Platform.OS === 'web' && uri) RNImage.prefetch(uri).catch(() => undefined);
      }}
    />
  );
}

/** Static until the system answers, so nothing moves for people who asked for less motion. */
function useReduceMotion(): boolean {
  const [reduceMotion, setReduceMotion] = useState(true);
  useEffect(() => {
    let cancelled = false;
    AccessibilityInfo.isReduceMotionEnabled()
      .then((reduced) => {
        if (!cancelled) setReduceMotion(reduced);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);
  return reduceMotion;
}

const PULSE_MS = 900;

/** 0 → 1 → 0 in a loop while motion is allowed; 0 for good with reduced motion. */
function usePulse(): Animated.Value {
  const reduceMotion = useReduceMotion();
  const [glow] = useState(() => new Animated.Value(0));
  useEffect(() => {
    if (reduceMotion) return;
    const timing = (toValue: number) =>
      Animated.timing(glow, {
        toValue,
        duration: PULSE_MS,
        easing: Easing.inOut(Easing.ease),
        useNativeDriver: Platform.OS !== 'web',
      });
    const loop = Animated.loop(Animated.sequence([timing(1), timing(0)]));
    loop.start();
    return () => {
      loop.stop();
      glow.setValue(0);
    };
  }, [glow, reduceMotion]);
  return glow;
}

function GeneratingPhoto(props: {
  label: string;
  box: ViewStyle;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}) {
  // The pulsing surface with the sparkle steady on top.
  return (
    <LoadingPhoto {...props}>
      <ToneContext.Provider value={undefined}>
        <Icon name="sparkles" size={26} color="muted" />
      </ToneContext.Provider>
    </LoadingPhoto>
  );
}

function LoadingPhoto(props: {
  label: string;
  box: ViewStyle;
  style?: StyleProp<ViewStyle>;
  testID?: string;
  children?: ReactNode;
}) {
  const theme = useTheme();
  // A lighter layer over the sunken surface fades in and out: the tile seems to breathe.
  const glow = usePulse();
  return (
    <View
      testID={props.testID}
      accessibilityRole="progressbar"
      accessibilityLabel={props.label}
      style={[props.box, { alignItems: 'center', justifyContent: 'center' }, props.style]}
    >
      <Animated.View
        style={{
          position: 'absolute',
          top: 0,
          right: 0,
          bottom: 0,
          left: 0,
          backgroundColor: theme.colors.surface,
          opacity: glow,
        }}
      />
      {props.children}
    </View>
  );
}

const LINE_WIDTHS = ['92%', '64%', '80%', '48%', '72%', '56%'] as const;

/**
 * Something is being read or made (spec 0055, REQ-003): the status line above a few placeholder
 * lines that breathe like a generating photo; one progress indicator with the status as its
 * name. Still when the system reduces motion.
 */
export function LoadingLines(props: { label: string; lines?: number; testID?: string }) {
  const theme = useTheme();
  const glow = usePulse();
  const count = props.lines ?? 3;
  return (
    <View
      testID={props.testID}
      accessibilityRole="progressbar"
      accessibilityLabel={props.label}
      style={{ gap: 10 }}
    >
      <Text variant="small" color="muted">
        {props.label}
      </Text>
      {Array.from({ length: count }, (_, index) => (
        <View
          key={index}
          testID={props.testID ? `${props.testID}-line-${index}` : undefined}
          style={{
            width: LINE_WIDTHS[index % LINE_WIDTHS.length],
            height: 12,
            borderRadius: 6,
            overflow: 'hidden',
            backgroundColor: theme.colors.surfaceSunken,
          }}
        >
          <Animated.View
            style={{
              position: 'absolute',
              top: 0,
              right: 0,
              bottom: 0,
              left: 0,
              backgroundColor: theme.colors.surface,
              opacity: glow,
            }}
          />
        </View>
      ))}
    </View>
  );
}

// Hairline between the photos of a collage, in the colour of the card around it.
const COLLAGE_GAP = 2;

export interface PhotoCollageProps extends Omit<PhotoProps, 'source'> {
  /**
   * The photos in their order, e.g. of the first recipes of a collection that have one (core
   * `coverPhotos`). Only the first four are shown; none shows the placeholder.
   */
  sources: readonly (ImageSource | number)[];
}

/**
 * One picture from up to four photos (spec 0009, E14): 1 whole, 2 side by side, 3 as the first in
 * the left column with two stacked on the right, 4 in a 2 × 2 grid. Without a photo the placeholder
 * shows the stack symbol of a collection unless `placeholderIcon` says otherwise. Sizes like Photo;
 * `alt` describes the collage as a whole, the single photos are decorative.
 */
export function PhotoCollage(props: PhotoCollageProps) {
  const theme = useTheme();
  const { sources, ...frame } = props;
  const placeholderIcon = props.placeholderIcon ?? KIND_ICONS.collection;
  const tiles = collageLayout(sources.length);
  if (tiles.length < 2) {
    return <Photo {...frame} source={sources[0]} placeholderIcon={placeholderIcon} />;
  }
  const radius = props.radius ?? theme.shape.radius.photo;
  return (
    <View
      testID={props.testID}
      accessible={!!props.alt}
      accessibilityRole={props.alt ? 'image' : undefined}
      accessibilityLabel={props.alt}
      style={[
        {
          width: props.width ?? '100%',
          height: props.height,
          aspectRatio: props.aspectRatio,
          borderRadius: radius,
          overflow: 'hidden',
          backgroundColor: theme.colors.surface,
        },
        props.style,
      ]}
    >
      {tiles.map((tile) => {
        const inset = collageInsets(tile, COLLAGE_GAP);
        return (
          <View
            key={tile.index}
            testID={props.testID ? `${props.testID}-tile-${tile.index}` : undefined}
            style={{
              position: 'absolute',
              left: `${tile.x * 100}%`,
              top: `${tile.y * 100}%`,
              width: `${tile.width * 100}%`,
              height: `${tile.height * 100}%`,
              paddingLeft: inset.left,
              paddingRight: inset.right,
              paddingTop: inset.top,
              paddingBottom: inset.bottom,
            }}
          >
            {sources[tile.index] === undefined ? null : (
              <ListImage
                source={sources[tile.index] as ImageSource | number}
                accessibilityLabel=""
                accessible={false}
              />
            )}
          </View>
        );
      })}
    </View>
  );
}

export interface MediaCardProps {
  title: string;
  /** Small line above the title, e.g. "Abend · 60 Min". */
  kicker?: string;
  /** Line(s) below the title: a string or custom content such as an avatar with text. */
  meta?: ReactNode;
  image?: ImageSource | number;
  /**
   * Several photos shown as a collage (PhotoCollage), e.g. a collection without a photo of its
   * own; takes the place of `image`. An empty list shows the placeholder.
   */
  images?: readonly (ImageSource | number)[];
  placeholderIcon?: IconName;
  onPress?: () => void;
  size?: 'm' | 'l';
  /** auto follows the theme; force a layout only where the design needs it. */
  layout?: 'auto' | 'photoTop' | 'thumbRow';
  /**
   * Photo on top: width / height of the photo instead of the fixed height, so it grows with the
   * card, e.g. 4 / 3 for the recipe tiles (spec 0008, AC-014).
   */
  photoAspectRatio?: number;
  /** Small element in the top right corner, e.g. a favourite heart or a "Route" button. */
  corner?: ReactNode;
  /**
   * What kind of thing the card shows, e.g. "Rezept" or "Aktivität": a neutral badge next to the
   * kicker, or over the photo's bottom left corner when the photo is on top.
   */
  badge?: { label: string; icon?: IconName; tone?: BadgeProps['tone']; testID?: string };
  /**
   * A button at the bottom right of a card with the photo on top, beside its press area like
   * `corner`, e.g. "Rechts öffnen" (spec 0076, REQ-005).
   */
  action?: ReactNode;
  /**
   * A small button over the bottom right of the photo on top, beside the press area like `corner`,
   * e.g. "Bild mit KI erzeugen" on a recipe without a photo (spec 0075, REQ-031).
   */
  photoAction?: ReactNode;
  /** The photo is being generated: it pulses like `Photo` `generating`, read with this label. */
  generating?: string;
  /** The card shown in the column next to the tiles, marked like a row of the list. */
  selected?: boolean;
  /** The page it opens: on the web the card is a real link (new tab with Cmd, spec 0074). */
  href?: string;
  testID?: string;
}

/** Room for a MediaCard's `action`, less the card's padding. */
const ACTION_ROOM: ViewStyle = { minHeight: 34, paddingRight: 36 };

/** A card with a picture: recipe tiles, today's meals. */
export function MediaCard(props: MediaCardProps) {
  const theme = useTheme();
  const hover = useHover();
  const layout = !props.layout || props.layout === 'auto' ? theme.shape.media : props.layout;
  const large = props.size === 'l';
  const cover = (size: Pick<PhotoProps, 'width' | 'height' | 'aspectRatio' | 'radius'>) =>
    props.images ? (
      <PhotoCollage
        {...size}
        sources={props.images}
        alt={props.title}
        placeholderIcon={props.placeholderIcon}
      />
    ) : (
      <Photo
        {...size}
        source={props.image}
        // Spec 0194, REQ-008 (Y11-09): the photo of a card says what it shows, its title.
        alt={props.title}
        placeholderIcon={props.placeholderIcon}
        generating={props.generating}
      />
    );
  const photoHeight = props.photoAspectRatio ? undefined : large ? 190 : 122;
  const badge = props.badge ? (
    <Badge
      label={props.badge.label}
      icon={props.badge.icon}
      tone={props.badge.tone}
      testID={props.badge.testID}
    />
  ) : null;
  const kicker = props.kicker ? (
    <Text variant="caption" color="muted" numberOfLines={1} style={{ flexShrink: 1 }}>
      {props.kicker}
    </Text>
  ) : null;
  const text = (
    <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
      {badge && layout !== 'photoTop' ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 2 }}>
          {badge}
          {kicker}
        </View>
      ) : (
        kicker
      )}
      <Text
        variant="cardTitle"
        numberOfLines={2}
        // Narrow cards in a grid: never "Halloumi-Pfan-|ne" (spec 0057, REQ-004).
        wholeWords
        style={
          large
            ? {
                fontSize: theme.type.cardTitle.fontSize + 3,
                lineHeight: theme.type.cardTitle.lineHeight + 4,
              }
            : undefined
        }
      >
        {props.title}
      </Text>
      {typeof props.meta === 'string' ? (
        <Text variant="caption" color="muted" numberOfLines={2} style={{ marginTop: 2 }}>
          {props.meta}
        </Text>
      ) : props.meta || props.action ? (
        // The button at the bottom right stands beside the details, never on the title.
        <View style={[{ marginTop: 3 }, props.action ? ACTION_ROOM : null]}>{props.meta}</View>
      ) : null}
    </View>
  );
  const selectedFrame = props.selected
    ? { borderWidth: 1.5, borderColor: theme.colors.accent }
    : null;
  // The corner (e.g. a "Route" button or a heart) is never placed inside the pressable card:
  // a button inside a button is invalid on the web and unreachable for screen readers.
  // With a mouse the card's surface sinks while the pointer is on it (spec 0019, AC-007).
  const card = (content: (hovered: boolean) => ReactNode) =>
    props.onPress ? (
      <Pressable
        testID={props.testID}
        accessibilityRole="button"
        accessibilityLabel={props.badge ? `${props.title}, ${props.badge.label}` : props.title}
        // Spec 0194, REQ-007 (Y11-07): the entry open beside the list is the current one.
        aria-current={props.selected ? 'true' : undefined}
        {...(props.href ? linkPress(props.href, props.onPress) : { onPress: props.onPress })}
        style={(state) => [
          { flex: 1, opacity: state.pressed ? 0.75 : 1, borderRadius: theme.shape.radius.card },
          keyboardFocusRing(theme, (state as { focused?: boolean }).focused),
        ]}
      >
        {(state) => content(hover((state as { hovered?: boolean }).hovered))}
      </Pressable>
    ) : (
      <View testID={props.testID} style={{ flex: 1 }}>
        {content(false)}
      </View>
    );
  if (layout === 'photoTop')
    return (
      <View style={{ flex: 1 }}>
        {card((hovered) => (
          <Surface
            padding={0}
            sunken={hovered && !props.selected}
            style={[{ overflow: 'hidden', flex: 1 }, selectedFrame]}
          >
            <View>
              {cover({
                height: photoHeight,
                aspectRatio: props.photoAspectRatio,
                radius: 0,
              })}
              {/* Bottom left, so it never meets the corner on a narrow card. */}
              {badge ? (
                <View style={{ position: 'absolute', bottom: 8, left: 8 }}>{badge}</View>
              ) : null}
            </View>
            <View style={{ padding: 12, paddingTop: 10 }}>{text}</View>
          </Surface>
        ))}
        {props.corner ? (
          <View style={{ position: 'absolute', top: 8, right: 8 }}>{props.corner}</View>
        ) : null}
        {props.action ? (
          <View style={{ position: 'absolute', bottom: 4, right: 4 }}>{props.action}</View>
        ) : null}
        {props.photoAction ? (
          // The photo's frame laid over the card, so the button meets its corner at any width.
          <View
            pointerEvents="box-none"
            style={{
              position: 'absolute',
              top: 0,
              left: 0,
              right: 0,
              height: photoHeight,
              aspectRatio: props.photoAspectRatio,
            }}
          >
            <View style={{ position: 'absolute', bottom: 6, right: 6 }}>{props.photoAction}</View>
          </View>
        ) : null}
      </View>
    );
  const thumb = cover({
    width: large ? 104 : 68,
    height: large ? 104 : 68,
    radius: theme.shape.radius.photo,
  });
  const rowStyle = { flexDirection: 'row', alignItems: 'center', gap: 12, flex: 1 } as const;
  if (!props.corner)
    return card((hovered) => (
      <Surface padding={large ? 12 : 9} sunken={hovered} style={rowStyle}>
        {thumb}
        {text}
      </Surface>
    ));
  return (
    <Surface padding={large ? 12 : 9} style={rowStyle}>
      {card((hovered) => (
        <View
          style={[
            rowStyle,
            hovered
              ? {
                  backgroundColor: theme.colors.surfaceSunken,
                  borderRadius: theme.shape.radius.control,
                }
              : null,
          ]}
        >
          {thumb}
          {text}
        </View>
      ))}
      {props.corner}
    </Surface>
  );
}

/** Progress of a list or a step sequence; value 0…1. */
export function ProgressBar(props: { value: number; label: string; testID?: string }) {
  const theme = useTheme();
  const value = Math.max(0, Math.min(1, props.value));
  return (
    <View
      testID={props.testID}
      accessibilityRole="progressbar"
      accessibilityLabel={props.label}
      accessibilityValue={{ min: 0, max: 100, now: Math.round(value * 100) }}
      // react-native-web drops accessibilityValue.
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(value * 100)}
      style={{
        height: 8,
        borderRadius: 4,
        backgroundColor: theme.colors.surfaceSunken,
        overflow: 'hidden',
        flex: 1,
      }}
    >
      <View
        style={{
          width: `${value * 100}%`,
          height: '100%',
          borderRadius: 4,
          backgroundColor: theme.colors.success,
        }}
      />
    </View>
  );
}

/** How much of a flexible chore's interval has passed; value 0…1 and above when overdue. */
export function DueBar(props: { value: number; label: string }) {
  const theme = useTheme();
  const value = Math.max(0.04, Math.min(1, props.value));
  return (
    <View
      accessibilityRole="progressbar"
      accessibilityLabel={props.label}
      accessibilityValue={{ min: 0, max: 100, now: Math.round(value * 100) }}
      // react-native-web drops accessibilityValue.
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(value * 100)}
      style={{
        height: 6,
        width: 128,
        borderRadius: 3,
        backgroundColor: theme.colors.surfaceSunken,
        overflow: 'hidden',
        marginTop: 7,
      }}
    >
      <View
        style={{
          width: `${value * 100}%`,
          height: '100%',
          borderRadius: 3,
          backgroundColor: theme.colors.due,
        }}
      />
    </View>
  );
}

export interface EmptyStateProps {
  icon: IconName;
  title: string;
  text?: string;
  /** First steps: usually one to three buttons. */
  children?: ReactNode;
  testID?: string;
}

/** The cursor is in a field of a window (web only). */
function typingInWindow(): boolean {
  if (typeof document === 'undefined') return false;
  return document.activeElement?.closest('[aria-modal="true"]') != null;
}

export function EmptyState(props: EmptyStateProps) {
  const theme = useTheme();
  // Spec 0183, REQ-010 (S9-18): with the keyboard open for the page (a search without hits) the
  // picture and the room around it go and the buttons stand side by side, so "Alle zeigen" and
  // "Im Web suchen" stay above the keyboard. A window's keyboard leaves the page behind it as it is.
  const keyboard = useKeyboard();
  const compact = keyboard.open && !keyboard.leaving && !typingInWindow();
  return (
    <View
      testID={props.testID}
      style={{
        alignItems: 'center',
        paddingVertical: compact ? 16 : 40,
        paddingHorizontal: 16,
        gap: 10,
      }}
    >
      {compact ? null : (
        <View
          testID={props.testID ? `${props.testID}-icon` : undefined}
          style={{
            width: 64,
            height: 64,
            borderRadius: 32,
            backgroundColor: theme.colors.surfaceSunken,
            alignItems: 'center',
            justifyContent: 'center',
            marginBottom: 4,
          }}
        >
          <ToneContext.Provider value={undefined}>
            <Icon name={props.icon} size={28} color="muted" />
          </ToneContext.Provider>
        </View>
      )}
      <Text variant="heading" align="center" heading>
        {props.title}
      </Text>
      {props.text ? (
        <Text color="muted" align="center" style={{ maxWidth: 360 }}>
          {props.text}
        </Text>
      ) : null}
      {props.children ? (
        <View
          testID={props.testID ? `${props.testID}-steps` : undefined}
          style={{
            gap: 10,
            marginTop: 10,
            alignItems: 'center',
            // Side by side while the keyboard is open, so they stay above it (S9-18).
            ...(compact
              ? {
                  flexDirection: 'row' as const,
                  flexWrap: 'wrap' as const,
                  justifyContent: 'center' as const,
                }
              : null),
          }}
        >
          {/* A button keeps to the start of its box; each one gets a box of its own width, and
              the box is centred (spec 0031, AC-085). */}
          {Children.toArray(props.children).map((child, index) => (
            <View key={isValidElement(child) && child.key !== null ? child.key : index}>
              {child}
            </View>
          ))}
        </View>
      ) : null}
    </View>
  );
}

/** The calm offline hint: orange, never red. */
export function OfflineBanner(props: { text: string; testID?: string }) {
  const theme = useTheme();
  return (
    <ToneContext.Provider value={{ fg: theme.colors.warnText }}>
      <View
        testID={props.testID ?? 'offline-banner'}
        accessibilityRole="alert"
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          gap: 9,
          paddingHorizontal: 12,
          paddingVertical: 9,
          borderRadius: theme.shape.radius.control,
          backgroundColor: theme.colors.warnBg,
        }}
      >
        <Icon name="wifi-off" size={17} />
        <Text variant="smallStrong" style={{ flex: 1 }}>
          {props.text}
        </Text>
      </View>
    </ToneContext.Provider>
  );
}

/**
 * A lasting hint at the top of the app with an optional action, announced politely by screen
 * readers (e.g. a new app version). Orange like the offline hint, never red.
 */
export function StatusBanner(props: {
  text: string;
  icon: IconName;
  action?: ReactNode;
  testID?: string;
}) {
  const theme = useTheme();
  return (
    <ToneContext.Provider value={{ fg: theme.colors.warnText }}>
      <View
        testID={props.testID}
        role="status"
        aria-live="polite"
        style={{
          flexDirection: 'row',
          flexWrap: 'wrap',
          alignItems: 'center',
          columnGap: 9,
          rowGap: 6,
          paddingLeft: 12,
          paddingRight: props.action ? 6 : 12,
          paddingVertical: props.action ? 4 : 9,
          borderRadius: theme.shape.radius.control,
          backgroundColor: theme.colors.warnBg,
        }}
      >
        <Icon name={props.icon} size={17} />
        <Text variant="smallStrong" style={{ flexGrow: 1, flexShrink: 1, flexBasis: 160 }}>
          {props.text}
        </Text>
        {props.action}
      </View>
    </ToneContext.Provider>
  );
}

/** A quiet hint box, e.g. "Passt nicht für Nadja" or "Curry geändert". */
export function Notice(props: {
  text: string;
  icon?: IconName;
  action?: ReactNode;
  testID?: string;
}) {
  const theme = useTheme();
  return (
    <ToneContext.Provider value={{ fg: theme.colors.warnText }}>
      <View
        testID={props.testID}
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          gap: 8,
          paddingHorizontal: 10,
          paddingVertical: 6,
          borderRadius: theme.shape.radius.control,
          backgroundColor: theme.colors.warnBg,
          alignSelf: 'flex-start',
        }}
      >
        <Icon name={props.icon ?? 'circle-alert'} size={15} />
        <Text variant="small" style={{ flexShrink: 1 }}>
          {props.text}
        </Text>
        {props.action}
      </View>
    </ToneContext.Provider>
  );
}

export interface ProposalPartView {
  id: string;
  label: string;
  /** Previous value, shown struck through. */
  before?: string;
  /** New value. */
  after?: string;
  checked: boolean;
}

export interface ProposalCardProps {
  title: string;
  /** Marks simulated answers, e.g. "Beispielantwort – KI ist noch nicht angeschlossen". */
  note?: string;
  parts: ProposalPartView[];
  onTogglePart: (id: string) => void;
  onAccept: () => void;
  onEdit?: () => void;
  onDiscard: () => void;
  /** After acceptance the card shows a confirmation instead of the buttons. */
  status?: 'open' | 'accepted' | 'discarded';
  testID?: string;
}

/** An assistant proposal as a diff the user accepts fully, partly, or discards. */
export function ProposalCard(props: ProposalCardProps) {
  const theme = useTheme();
  const status = props.status ?? 'open';
  return (
    <Surface testID={props.testID} style={{ gap: 10 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <Icon name="sparkles" size={18} color="accent" />
        <Text variant="bodyStrong" style={{ flex: 1 }}>
          {props.title}
        </Text>
      </View>
      {props.note ? (
        <Text
          variant="caption"
          color="muted"
          testID={props.testID ? `${props.testID}-note` : undefined}
        >
          {props.note}
        </Text>
      ) : null}
      <View>
        {props.parts.map((part, index) => (
          <View
            key={part.id}
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: 10,
              minHeight: 48,
              paddingVertical: 6,
              borderTopWidth: index === 0 ? 0 : 1,
              borderTopColor: theme.colors.border,
            }}
          >
            <View style={{ flex: 1 }}>
              <Text variant="small" color="muted">
                {part.label}
              </Text>
              <Text variant="rowTitle">
                {part.before ? (
                  <Text variant="rowTitle" color="muted" strike>
                    {part.before}
                  </Text>
                ) : null}
                {part.before && part.after ? ' → ' : ''}
                {part.after}
              </Text>
            </View>
            <Checkbox
              label={`${part.label} übernehmen`}
              checked={part.checked}
              disabled={status !== 'open'}
              onChange={() => props.onTogglePart(part.id)}
              testID={props.testID ? `${props.testID}-part-${part.id}` : undefined}
            />
          </View>
        ))}
      </View>
      {status === 'open' ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 10 }}>
          <Button
            label="Übernehmen"
            icon="check"
            onPress={props.onAccept}
            size="sm"
            testID={props.testID ? `${props.testID}-accept` : undefined}
          />
          {props.onEdit ? (
            <Button label="Ändern …" variant="ghost" size="sm" onPress={props.onEdit} />
          ) : null}
          <Button
            label="Verwerfen"
            variant="link"
            size="sm"
            onPress={props.onDiscard}
            testID={props.testID ? `${props.testID}-discard` : undefined}
          />
        </View>
      ) : (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <Icon
            name={status === 'accepted' ? 'circle-check' : 'x'}
            size={17}
            color={status === 'accepted' ? 'success' : 'muted'}
          />
          <Text variant="smallStrong" color={status === 'accepted' ? 'success' : 'muted'}>
            {status === 'accepted' ? 'Übernommen' : 'Verworfen'}
          </Text>
        </View>
      )}
    </Surface>
  );
}

const TYPING_DOT = 7;

/**
 * "Is writing …": three softly pulsing dots in a bubble, e.g. while the assistant thinks. Static
 * when the system asks for reduced motion. `label` is read by screen readers.
 */
export function TypingIndicator(props: { label: string; testID?: string }) {
  const theme = useTheme();
  const reduceMotion = useReduceMotion();
  const [phase] = useState(() => new Animated.Value(0));

  useEffect(() => {
    if (reduceMotion) return;
    const loop = Animated.loop(
      Animated.timing(phase, {
        toValue: 3,
        duration: 1200,
        useNativeDriver: Platform.OS !== 'web',
      }),
    );
    loop.start();
    return () => loop.stop();
  }, [phase, reduceMotion]);

  return (
    <View
      testID={props.testID}
      accessibilityRole="progressbar"
      accessibilityLabel={props.label}
      style={{
        flexDirection: 'row',
        gap: 5,
        alignSelf: 'flex-start',
        paddingHorizontal: 14,
        paddingVertical: 12,
        borderRadius: theme.shape.radius.card,
        backgroundColor: theme.colors.surface,
        borderWidth: 1,
        borderColor: theme.colors.border,
      }}
    >
      {[0, 1, 2].map((index) => (
        <Animated.View
          key={index}
          style={{
            width: TYPING_DOT,
            height: TYPING_DOT,
            borderRadius: TYPING_DOT / 2,
            backgroundColor: theme.colors.textMuted,
            opacity: reduceMotion
              ? 0.6
              : phase.interpolate({
                  inputRange: [0, index, index + 0.5, index + 1, 3],
                  outputRange: [0.3, 0.3, 1, 0.3, 0.3],
                  extrapolate: 'clamp',
                }),
          }}
        />
      ))}
    </View>
  );
}

/** Symbol of each kind of calendar entry (spec 0010, D19): Kochmütze, Stapel, Besteck, Berg, Haken. */
export const KIND_ICONS: Record<KindColor, IconName> = {
  recipe: 'chef-hat',
  collection: 'layers',
  restaurant: 'utensils',
  activity: 'mountain',
  chore: 'check',
};

/** A line narrower than this (a week column below about 1250 px) takes the smaller text. */
const NARROW_LINE = 100;

export interface KindLineProps {
  kind: KindColor;
  title: string;
  /** Small text before the symbol, e.g. the Tageszeit in a day list. */
  prefix?: string;
  /** Replaces the kind's symbol inside the line, e.g. a plain icon. */
  leading?: ReactNode;
  /**
   * A control in place of the symbol that is no part of the line's button, e.g. the check box of
   * a chore that is due today: a check box nested in a button is lost to screen readers and the
   * keyboard (spec 0194, REQ-007).
   */
  beside?: ReactNode;
  trailing?: ReactNode;
  /** A second line under the title, e.g. the bell of a reminder (spec 0017). */
  detail?: ReactNode;
  onPress?: () => void;
  /** Flexible chores: dashed edge (spec 0010, REQ-006). */
  dashed?: boolean;
  /** A chore checked in the running window: struck through. */
  struck?: boolean;
  /** compact = one line in the desktop month; row = a full row. */
  size?: 'row' | 'compact';
  /** Muted text, e.g. the quiet household row. */
  quiet?: boolean;
  accessibilityLabel?: string;
  /**
   * A custom screen-reader action on the line, e.g. "Verschieben" as the way without dragging
   * (spec 0016); it needs `onPress`.
   */
  accessibilityAction?: { label: string; onAction: () => void };
  /**
   * The whole text for a tooltip when the title is cut off, e.g. "Aktivität: Bouldern (Power vs.
   * Balance) · 18:00" (spec 0035, REQ-005); only with a mouse or a trackpad.
   */
  tooltip?: string;
  /**
   * The entry's Notiz (spec 0071, REQ-011): a note symbol after the text, and on hover the Notiz
   * under the tooltip's text, also when nothing is cut off.
   */
  note?: string;
  /**
   * The Notiz as the app renders it (Markdown, spec 0096, REQ-003): under "Notiz" in the tooltip
   * instead of its plain text.
   */
  noteView?: ReactNode;
  /** More to say on hover under the tooltip's text, also when nothing is cut off (spec 0080). */
  hoverText?: string;
  /** The entry has PDFs (spec 0238, REQ-004): a paperclip after the text. */
  files?: boolean;
  testID?: string;
}

/**
 * One calendar entry: symbol plus text, with its kind's colour only as a 3 px edge, never as a
 * fill (spec 0010, D19, AC-009).
 */
export function KindLine(props: KindLineProps) {
  const hover = useHover();
  const theme = useTheme();
  const rendered = props.note && props.noteView ? props.noteView : undefined;
  const more = [
    props.hoverText,
    props.note && !rendered ? `Notiz: ${props.note}` : undefined,
  ].filter(Boolean);
  const always = more.length > 0 || rendered !== undefined;
  const tooltipText = always ? [props.tooltip ?? props.title, ...more].join('\n') : props.tooltip;
  const { onTarget, hoverProps, tooltip } = useTooltip(
    tooltipText,
    props.testID,
    always,
    rendered ? (
      <View style={{ marginTop: 4, gap: 2 }}>
        <Text variant="smallStrong">Notiz</Text>
        {rendered}
      </View>
    ) : undefined,
  );
  const compact = props.size === 'compact';
  // Seven columns at 1100 px: the smaller text and symbol leave room for whole words.
  const [width, setWidth] = useState(0);
  const narrow = !compact && width > 0 && width < NARROW_LINE;
  const title = (
    <Text
      ref={onTarget}
      variant={compact || narrow ? 'caption' : props.quiet ? 'small' : 'body'}
      color={props.quiet || props.struck ? 'muted' : 'text'}
      numberOfLines={compact ? 1 : 4}
      // Narrow week columns: "Kichererbsen-|Eintopf", never "Kichererbsen|-Eintopf" (N-18).
      wholeWords={!compact}
      hangingHyphens
      style={[
        props.detail ? { minWidth: 0 } : { flex: 1, minWidth: 0 },
        // A calendar entry is a title too, also in `small` and `body` (spec 0057, REQ-004).
        TITLE_BREAK,
        props.struck ? { textDecorationLine: 'line-through' } : null,
      ]}
    >
      {props.title}
    </Text>
  );
  const row = {
    flexDirection: 'row',
    alignItems: 'center',
    gap: compact || narrow ? 5 : 8,
    // Spec 0194, REQ-005 (Y11-13): at least 24 px to hit with a mouse (WCAG 2.5.8).
    minHeight: compact ? 24 : 36,
  } as const;
  const edge = {
    paddingLeft: compact || narrow ? 5 : 8,
    borderLeftWidth: 3,
    borderLeftColor: theme.colors.kinds[props.kind],
    borderStyle: props.dashed ? 'dashed' : 'solid',
  } as const;
  const measure = compact
    ? undefined
    : (event: LayoutChangeEvent) => setWidth(event.nativeEvent.layout.width);
  const start = (
    <>
      {props.prefix ? (
        <Text variant="caption" color="muted" style={{ minWidth: 68 }}>
          {props.prefix}
        </Text>
      ) : null}
      {props.beside ?? props.leading ?? (
        <Icon name={KIND_ICONS[props.kind]} size={compact || narrow ? 13 : 15} color="muted" />
      )}
    </>
  );
  const besideButton = props.beside !== undefined && props.onPress !== undefined;
  const content = (
    <>
      {props.detail ? (
        <View style={{ flex: 1, minWidth: 0, paddingVertical: compact ? 1 : 3 }}>
          {title}
          {props.detail}
        </View>
      ) : (
        title
      )}
      {props.note ? (
        <View testID={props.testID === undefined ? undefined : `${props.testID}-note`}>
          <Icon name="sticky-note" size={compact ? 12 : 14} color="muted" />
        </View>
      ) : null}
      {props.files ? (
        <View testID={props.testID === undefined ? undefined : `${props.testID}-files`}>
          <Icon name="paperclip" size={compact ? 12 : 14} color="muted" />
        </View>
      ) : null}
      {props.trailing}
    </>
  );
  const body = (
    <View onLayout={measure} style={[row, edge, { paddingRight: 4 }]}>
      {start}
      {content}
    </View>
  );
  const action = props.accessibilityAction;
  if (!props.onPress) {
    return (
      <View testID={props.testID} accessibilityLabel={props.accessibilityLabel} {...hoverProps}>
        {body}
        {tooltip}
      </View>
    );
  }
  const button = (
    <Pressable
      {...hoverProps}
      testID={props.testID}
      accessibilityRole="button"
      accessibilityLabel={props.accessibilityLabel ?? props.title}
      accessibilityActions={action ? [{ name: 'move', label: action.label }] : undefined}
      onAccessibilityAction={
        action
          ? (event) => {
              if (event.nativeEvent.actionName === 'move') action.onAction();
            }
          : undefined
      }
      onPress={props.onPress}
      style={(state) => {
        const { pressed, hovered, focused } = state as {
          pressed: boolean;
          hovered?: boolean;
          focused?: boolean;
        };
        return [
          besideButton ? [row, { flex: 1, minWidth: 0, paddingRight: 4 }] : null,
          {
            borderRadius: 4,
            backgroundColor: hover(hovered) ? theme.colors.surfaceSunken : 'transparent',
            opacity: pressed ? 0.7 : 1,
          },
          keyboardFocusRing(theme, focused),
        ];
      }}
    >
      {besideButton ? content : body}
      {tooltip}
    </Pressable>
  );
  if (!besideButton) return button;
  return (
    <View onLayout={measure} style={[row, edge]}>
      {start}
      {button}
    </View>
  );
}

/** The dot of a kind under a day in the month and the year (spec 0010, D19, D20). */
export function KindDot(props: { kind: KindColor; size?: number }) {
  const theme = useTheme();
  const size = props.size ?? 6;
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: theme.colors.kinds[props.kind],
      }}
    />
  );
}
