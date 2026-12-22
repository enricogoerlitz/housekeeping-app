import { usePageParams } from '@/lib/url-state';

import { BodyScreen } from './body-screen';
import { GoalsScreen } from './goals-screen';
import { ProgressPageContext } from './progress-frame';
import { ProgressScreen } from './progress-screen';

/**
 * „Fortschritt“ with its tabs „Übungen · Körper · Ziele“ (spec 0152, REQ-002, S-05): the tab in
 * the address (`?reiter=`), so the old pages „Körper“ and „Ziele“ are links to it (REQ-004).
 */
export function ProgressPage() {
  const tab = usePageParams('fortschritt').params.reiter ?? 'uebungen';
  return (
    <ProgressPageContext.Provider value={ProgressPage}>
      {tab === 'koerper' ? <BodyScreen /> : tab === 'ziele' ? <GoalsScreen /> : <ProgressScreen />}
    </ProgressPageContext.Provider>
  );
}
