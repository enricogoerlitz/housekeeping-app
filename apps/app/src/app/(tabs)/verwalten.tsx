import { ManageScreen } from '@/features/manage/manage-screen';
import { useOpening } from '@/lib/url-state';

export default function ManageRoute() {
  // Spec 0187, REQ-005 (B10-04): opened anew from another tab, with its label and at the top.
  return <ManageScreen key={useOpening()} />;
}
