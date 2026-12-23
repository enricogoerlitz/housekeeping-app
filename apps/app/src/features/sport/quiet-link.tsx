import { Icon, Row, Text, type IconName } from '@housekeeping/ui';
import { useRouter, type Href } from 'expo-router';
import { Pressable } from 'react-native';

/** Spec 0230: one quiet line that says how things stand and opens the other training. */
export function QuietLink(props: {
  icon: IconName;
  text: string;
  action: string;
  href: Href;
  testID: string;
}) {
  const router = useRouter();
  return (
    <Pressable
      accessibilityRole="link"
      accessibilityLabel={`${props.text}, ${props.action}`}
      onPress={() => router.push(props.href)}
      style={({ pressed }) => ({
        minHeight: 44,
        justifyContent: 'center',
        opacity: pressed ? 0.6 : 1,
      })}
      testID={props.testID}
    >
      <Row gap={8}>
        <Icon name={props.icon} size={18} color="muted" />
        <Text variant="small" color="muted" style={{ flex: 1 }}>
          {props.text} ·{' '}
          <Text variant="smallStrong" color="accent">
            {props.action}
          </Text>
        </Text>
      </Row>
    </Pressable>
  );
}
