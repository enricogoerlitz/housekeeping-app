import { ForwardWithParams } from '@/lib/url-state';

// Spec 0070, REQ-011: the old address of "Essen" forwards to /erleben with its parameters.
export default function OldRecipesRoute() {
  return <ForwardWithParams pathname="/erleben" />;
}
