import { Platform, View } from 'react-native';

const MARK = { dataSet: { hitArea: 'true' } } as object;

/**
 * An invisible area around a small control that takes the finger too, so it reaches 44 pt without
 * looking bigger (review 03.12., finding 43): a child of the Pressable, so its press is the
 * control's. Natively `hitSlop` does this; react-native-web ignores it.
 */
export function HitArea(props: { x?: number; y?: number }) {
  if (Platform.OS !== 'web') return null;
  const x = props.x ?? 0;
  const y = props.y ?? 0;
  return (
    <View
      {...MARK}
      aria-hidden
      style={{ position: 'absolute', top: -y, bottom: -y, left: -x, right: -x }}
    />
  );
}
