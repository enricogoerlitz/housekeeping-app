// Spec 0134, REQ-007: the cases of "Gerät per Foto". Each photo (512 px, made with FLUX.2-pro,
// no people) goes to the local ai-equipment with the household's Startkatalog; the case names what
// must come back: a device of the catalogue among the suggestions, a suggestion for a new device,
// or "no training device".
export type Expectation = { device: string } | { suggestion: string } | { none: true };

export interface EquipmentCase {
  id: string;
  title: string;
  photo: string;
  expect: Expectation;
}

export const EQUIPMENT_CASES: readonly EquipmentCase[] = [
  {
    id: 'G1',
    title: 'Beinpresse 45°',
    photo: 'beinpresse-45.jpg',
    expect: { device: 'Beinpresse 45°' },
  },
  {
    id: 'G2',
    title: 'Beinpresse horizontal',
    photo: 'beinpresse-horizontal.jpg',
    expect: { device: 'Beinpresse horizontal' },
  },
  { id: 'G3', title: 'Latzug', photo: 'latzug.jpg', expect: { device: 'Latzug' } },
  { id: 'G4', title: 'Laufband', photo: 'laufband.jpg', expect: { device: 'Laufband' } },
  { id: 'G5', title: 'Kurzhanteln', photo: 'kurzhanteln.jpg', expect: { device: 'Kurzhanteln' } },
  {
    id: 'G6',
    title: 'Vibrationsplatte (nicht im Katalog)',
    photo: 'vibrationsplatte.jpg',
    expect: { suggestion: 'vibration' },
  },
  { id: 'G7', title: 'Katze (kein Gerät)', photo: 'katze.jpg', expect: { none: true } },
];
