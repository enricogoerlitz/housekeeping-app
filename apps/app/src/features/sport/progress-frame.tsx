import type { PageParams } from '@housekeeping/core';
import { Row, Screen, ScreenHeader, useBreakpoint, ViewTabs } from '@housekeeping/ui';
import type { ReactNode } from 'react';

import { usePageParams } from '@/lib/url-state';

import { SportHeaderActions } from './sport-header-actions';

export type ProgressTab = NonNullable<PageParams<'fortschritt'>['reiter']>;

const TABS: { value: ProgressTab; label: string }[] = [
  { value: 'uebungen', label: 'Übungen' },
  { value: 'koerper', label: 'Körper' },
  { value: 'ziele', label: 'Ziele' },
];

/** Shows a tab of „Fortschritt“, e.g. „Körper“ from the card on „Übungen“. */
export function useProgressTab(): (tab: ProgressTab) => void {
  const address = usePageParams('fortschritt');
  return (tab) => address.replace({ reiter: tab === 'uebungen' ? undefined : tab });
}

/**
 * The frame of each tab: the title „Fortschritt“, the tab's one create action in the head (REQ-002:
 * „Gewicht eintragen“, „Ziel setzen“; never again in the page, S-13), the person filter where the
 * tab has one, and the tabs below. On phones the filter opens the page, as the person chips do on
 * „Körper“, so the title does not jump when the tab changes.
 */
export function ProgressFrame(props: {
  testID: string;
  action?: ReactNode;
  filter?: ReactNode;
  children: ReactNode;
}) {
  const { isPhone } = useBreakpoint();
  const tab = usePageParams('fortschritt').params.reiter ?? 'uebungen';
  const show = useProgressTab();
  return (
    <Screen
      testID={props.testID}
      header={
        <ScreenHeader
          title="Fortschritt"
          right={
            isPhone ? (
              <>
                {props.action}
                <SportHeaderActions />
              </>
            ) : (
              <Row gap={16} align="center">
                {props.filter}
                {props.action}
              </Row>
            )
          }
          testID="sport-progress-header"
        />
      }
      tabs={
        <ViewTabs<ProgressTab>
          label="Fortschritt"
          value={tab}
          onChange={show}
          options={TABS}
          testID="sport-progress-tab"
        />
      }
    >
      {isPhone ? props.filter : null}
      {props.children}
    </Screen>
  );
}
