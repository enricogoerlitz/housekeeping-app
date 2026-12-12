import { Redirect } from 'expo-router';

/** Spec 0152, REQ-004: „Geräte“ is a tab of „Übungen“. */
export default function EquipmentRedirect() {
  return <Redirect href="/sport/uebungen?reiter=geraete" />;
}
