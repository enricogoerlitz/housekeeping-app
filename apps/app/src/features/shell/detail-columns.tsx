import { Row, useBreakpoint } from '@housekeeping/ui';
import type { ReactNode } from 'react';
import { View } from 'react-native';

/**
 * A restaurant or an activity on its own page (spec 0205, REQ-009, D12-03): from the desktop
 * breakpoint photo and facts on the left, note, visits and comments on the right, as on a recipe;
 * narrower, and beside a list, one column.
 */
export function DetailColumns(props: { ownPage: boolean; main: ReactNode; side: ReactNode }) {
  const { bp } = useBreakpoint();
  if (bp !== 'desktop' || !props.ownPage) {
    return (
      <>
        {props.main}
        {props.side}
      </>
    );
  }
  return (
    <Row gap={32} align="flex-start">
      <View style={{ flex: 1, minWidth: 0 }}>{props.main}</View>
      <View style={{ flex: 1, minWidth: 0 }} testID="detail-side">
        {props.side}
      </View>
    </Row>
  );
}
