import type { TextStyle } from 'react-native';

/** Native apps scale every text themselves (Dynamic Type, Android's font size). */
export function useTextZoom(): TextStyle | null {
  return null;
}
