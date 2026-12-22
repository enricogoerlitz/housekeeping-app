import type { PageParams } from '@housekeeping/core';
import {
  Row,
  Screen,
  ScreenHeader,
  Stack,
  tabSwipe,
  useBreakpoint,
  ViewTabs,
} from '@housekeeping/ui';
import { createContext, useContext, type ComponentType, type ReactNode } from 'react';

import { PagePreview, usePageParams } from '@/lib/url-state';

import { SportHeaderActions } from './sport-header-actions';

export type ProgressTab = NonNullable<PageParams<'fortschritt'>['reiter']>;

const TABS: { value: ProgressTab; label: string }[] = [
  { value: 'uebungen', label: 'Übungen' },
  { value: 'koerper', label: 'Körper' },
  { value: 'ziele', label: 'Ziele' },
];

/**
 * The whole page „Fortschritt“ that draws a tab, for the neighbour beside a swipe. `ProgressPage`
 * provides itself: imported here, the page and its tabs (which use this frame) required each other.
 */
export const ProgressPageContext = createContext<ComponentType | undefined>(undefined);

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
  const { params } = usePageParams('fortschritt');
  const tab = params.reiter ?? 'uebungen';
  const show = useProgressTab();
  const ProgressPage = useContext(ProgressPageContext);
  // Spec 0170, AC-019 (F-06): a sideways swipe changes the tab, as everywhere else (spec 0029,
  // REQ-003), with the neighbour tab beside the content (spec 0034, REQ-007). Each tab is a page of
  // its own, so it `replaces` this one as the recipes' views do.
  const swipe = {
    replaces: true,
    ...tabSwipe(TABS, tab, show, (next) => (
      <PagePreview
        page="fortschritt"
        params={{ ...params, reiter: next === 'uebungen' ? undefined : next }}
      >
        {ProgressPage ? <ProgressPage /> : null}
      </PagePreview>
    )),
  };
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
      tabSwipe={swipe}
    >
      {/* Spec 0170, REQ-014 (SP-21): „Alle ▾“ apart from the chips and „AKTIV“ below it. */}
      {isPhone && props.filter ? (
        <Stack gap={16}>
          {props.filter}
          {props.children}
        </Stack>
      ) : (
        props.children
      )}
    </Screen>
  );
}
