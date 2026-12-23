// Spec 0232, REQ-008: „Auch für Nadja“ at a shared Strecke, through the offline queue.
import { describe, expect, it } from 'vitest';

import { withBackend } from './backend-test-helpers';
import { addTrainingPartner } from './commands-together';
import { shareTrackWith, trackTakers } from './commands-track';
import { changeTraining, planTraining } from './commands-training';
import { getData } from './store';

const fx = withBackend();
const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const SPORT = uuid(1);
const ENRICO = uuid(21);
const NADJA = uuid(22);
const visible = (id: string) => getData().workouts.find((workout) => workout.id === id);

async function hike() {
  fx.server.addProfile({ id: ENRICO, name: 'Enrico', email: 'enrico@sport.example' });
  fx.server.addProfile({ id: NADJA, name: 'Nadja', email: 'nadja@sport.example' });
  fx.server.addHousehold({ id: SPORT, name: 'Sport' }, [ENRICO, NADJA]);
  await fx.startAs(ENRICO);
  const mine = planTraining({
    sportKey: 'hiking',
    name: 'F0232 Wandern',
    date: '2026-11-19',
    memberId: ENRICO,
  });
  const hers = addTrainingPartner(mine.id, NADJA, { withExercises: false });
  changeTraining(mine.id, (workout) => ({
    ...workout,
    durationS: 11_400,
    track: { distanceM: 12_400, elevationM: 540, avgHr: 120 },
  }));
  await fx.settle();
  return { mine: mine.id, hers: hers.id };
}

describe('shareTrackWith (0232, REQ-008)', () => {
  it('AC-023, AC-025: offline her training gets the way, „Rückgängig“ takes it back', async () => {
    const { mine, hers } = await hike();
    expect(visible(hers)).toMatchObject({ status: 'planned', durationS: null });
    fx.environment.setOnline(false);
    expect(trackTakers(mine).map((workout) => workout.id)).toEqual([hers]);
    const undo = shareTrackWith(mine, [hers]);
    expect(trackTakers(mine)).toEqual([]);
    expect(trackTakers(uuid(998))).toEqual([]);
    expect(visible(hers)).toMatchObject({
      status: 'done',
      durationS: 11_400,
      track: { distanceM: 12_400, elevationM: 540 },
    });
    fx.environment.setOnline(true);
    await fx.settle();
    expect(visible(hers)?.track?.avgHr).toBeUndefined();
    undo();
    await fx.settle();
    expect(visible(hers)).toMatchObject({ status: 'planned', durationS: null, track: null });
    expect(visible(mine)?.track?.distanceM).toBe(12_400);
  });

  it('AC-024: values Nadja entered meanwhile are not replaced', async () => {
    const { mine, hers } = await hike();
    changeTraining(hers, (workout) => ({ ...workout, track: { distanceM: 9000 } }));
    shareTrackWith(mine, [hers])();
    expect(visible(hers)).toMatchObject({ durationS: null, track: { distanceM: 9000 } });
  });

  it('AC-027: an unknown or former member’s training stops nothing', async () => {
    const { mine, hers } = await hike();
    expect(() => shareTrackWith(mine, [uuid(999), hers])).not.toThrow();
    expect(visible(hers)?.durationS).toBe(11_400);
    expect(() => shareTrackWith(uuid(998), [hers])()).not.toThrow();
  });
});
