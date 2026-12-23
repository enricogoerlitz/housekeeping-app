import type { WorkoutListItem } from '@housekeeping/api';
import { Text } from '@housekeeping/ui';
import { useEffect, useState } from 'react';

/** Below it nobody needs to know: the note would only flicker with every tap. */
const SHOWN_AFTER_MS = 2000;

/**
 * „Wird gesendet“ of a training once the sending takes long (offline, a slow server), or „Nicht
 * gespeichert“ (spec 0232, REQ-001). It comes and goes by itself, so its place never moves
 * anything: on the training's page a layer of its own, in a row the end of the line.
 */
export function SyncNote(props: { sync: WorkoutListItem['sync']; testID?: string }) {
  if (props.sync === 'saved') return null;
  if (props.sync === 'pending') return <Sending testID={props.testID} />;
  return (
    <Text variant="small" color="warn" testID={props.testID}>
      Nicht gespeichert
    </Text>
  );
}

function Sending(props: { testID?: string }) {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setSlow(true), SHOWN_AFTER_MS);
    return () => clearTimeout(timer);
  }, []);
  if (!slow) return null;
  return (
    <Text variant="small" color="muted" numberOfLines={1} testID={props.testID}>
      Wird gesendet
    </Text>
  );
}
