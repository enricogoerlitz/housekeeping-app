import { Redirect } from 'expo-router';

/** Spec 0152, REQ-004: „Körper“ is a tab of „Fortschritt“. */
export default function BodyRedirect() {
  return <Redirect href="/sport/fortschritt?reiter=koerper" />;
}
