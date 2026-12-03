import {
  Icon,
  IconButton,
  openExternalLink,
  Photo,
  PhotoViewer,
  Text,
  useTheme,
} from '@housekeeping/ui';
import { useEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import { Pressable, View } from 'react-native';

import type { AttachmentPreview } from './agent-attachments';

// Spec 0067 (preview feedback 28.11.): a photo or PDF of a message, from its local copy. A tap on
// a photo shows it on the whole screen (the app's photo viewer), a PDF opens in the browser's own
// viewer (on the iPhone its in-app view over the app).

export function useAttachmentPreview(): {
  open: (preview: AttachmentPreview) => void;
  viewer: ReactNode;
} {
  const [shown, setShown] = useState<AttachmentPreview | undefined>();
  const open = (preview: AttachmentPreview) => {
    if (preview.kind === 'pdf') openExternalLink(preview.uri);
    else setShown(preview);
  };
  return {
    open,
    viewer: shown ? (
      <PhotoViewer
        sources={[{ uri: shown.uri }]}
        alt={shown.name}
        closeLabel="Schließen"
        onClose={() => setShown(undefined)}
        testID="agent-attachment-viewer"
      />
    ) : null,
  };
}

/**
 * Frees the local copies (object URLs) the page no longer shows: an attachment removed, a message
 * gone, the page left or the person signed out. `uris` are all in use now; the result is true once
 * the page is left, for one still being prepared.
 */
export function useLocalCopies(uris: readonly string[]): RefObject<boolean> {
  const held = useRef<ReadonlySet<string>>(new Set());
  const left = useRef(false);
  const key = uris.join('\n');
  useEffect(() => {
    const now = new Set(key === '' ? [] : key.split('\n'));
    for (const uri of held.current) if (!now.has(uri)) URL.revokeObjectURL(uri);
    held.current = now;
  }, [key]);
  useEffect(() => {
    left.current = false;
    return () => {
      left.current = true;
      for (const uri of held.current) URL.revokeObjectURL(uri);
      held.current = new Set();
    };
  }, []);
  return left;
}

/** Large enough that the 44 pt of ✕ on its corner leave the middle to open it. */
const THUMB = 72;

/** A file in the input: the photo itself, a PDF as its symbol and name; ✕ removes it (REQ-015). */
export function AttachmentTile(props: {
  preview: AttachmentPreview;
  onOpen: () => void;
  onRemove: () => void;
  disabled: boolean;
  testID: string;
}) {
  const theme = useTheme();
  const { preview } = props;
  return (
    <View testID={props.testID} style={{ flexDirection: 'row' }}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${preview.name} ansehen`}
        disabled={props.disabled}
        onPress={props.onOpen}
        testID={`${props.testID}-open`}
        style={({ pressed }) => ({ opacity: pressed ? 0.75 : 1 })}
      >
        <AttachmentFace preview={preview} />
      </Pressable>
      <View
        style={{
          position: 'absolute',
          top: -2,
          right: -2,
          borderRadius: 12,
          backgroundColor: theme.colors.surface,
        }}
      >
        <IconButton
          icon="x"
          label={`${preview.name} entfernen`}
          size={24}
          touchFrame
          color="text"
          disabled={props.disabled}
          onPress={props.onRemove}
          testID={`${props.testID}-remove`}
        />
      </View>
    </View>
  );
}

function AttachmentFace(props: { preview: AttachmentPreview }) {
  const theme = useTheme();
  const { preview } = props;
  return preview.kind === 'image' ? (
    <Photo
      source={{ uri: preview.uri }}
      width={THUMB}
      height={THUMB}
      radius={theme.shape.radius.control}
      alt={preview.name}
    />
  ) : (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
        height: THUMB,
        maxWidth: 220,
        paddingLeft: 12,
        paddingRight: 34,
        borderRadius: theme.shape.radius.control,
        backgroundColor: theme.colors.surfaceSunken,
      }}
    >
      <Icon name="file-text" color="muted" />
      <Text variant="small" numberOfLines={2} style={{ flexShrink: 1 }}>
        {preview.name}
      </Text>
    </View>
  );
}

/** The files above the person's sent message: photo thumbnails, a PDF as its icon and name. */
export function SentAttachments(props: {
  previews: readonly AttachmentPreview[];
  onOpen: (preview: AttachmentPreview) => void;
  testID: string;
}) {
  return (
    <View
      style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'flex-end', gap: 6 }}
      testID={props.testID}
    >
      {props.previews.map((preview, index) => (
        <Pressable
          key={preview.uri}
          accessibilityRole="button"
          accessibilityLabel={`${preview.name} ansehen`}
          onPress={() => props.onOpen(preview)}
          testID={`${props.testID}-${index}`}
          style={({ pressed }) => ({ opacity: pressed ? 0.75 : 1 })}
        >
          <AttachmentFace preview={preview} />
        </Pressable>
      ))}
    </View>
  );
}
