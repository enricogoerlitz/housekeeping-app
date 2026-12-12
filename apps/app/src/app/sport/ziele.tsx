import { Redirect } from 'expo-router';

/** Spec 0152, REQ-004: „Ziele“ is a tab of „Fortschritt“. */
export default function GoalsRedirect() {
  return <Redirect href="/sport/fortschritt?reiter=ziele" />;
}
