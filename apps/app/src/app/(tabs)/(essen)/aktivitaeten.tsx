import { ForwardWithParams } from '@/lib/url-state';

// Spec 0070, REQ-011: the activities are the view "Aktivitäten" of /erleben.
export default function OldActivitiesRoute() {
  return <ForwardWithParams pathname="/erleben" extra={{ ansicht: 'aktivitaeten' }} />;
}
