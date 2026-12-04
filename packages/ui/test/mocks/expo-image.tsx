// expo-image in the component tests: the image of react-native-web, with the same source; the
// fade (`transition`, in ms) shows as `data-transition`.
import { Image as RNImage, type ImageProps } from 'react-native';

export type ImageSource = { uri?: string } | number;

export function Image(
  props: Omit<ImageProps, 'source'> & { source?: ImageSource | null; transition?: number },
) {
  const { source, transition, ...rest } = props;
  // dataSet is react-native-web's way to data attributes.
  const data = { dataSet: { transition } } as object;
  return <RNImage {...rest} {...data} source={source ?? undefined} />;
}
