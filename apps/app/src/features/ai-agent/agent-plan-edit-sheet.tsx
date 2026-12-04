import {
  matchMealSlot,
  planWeek,
  weekdayShort,
  weekDays,
  weekOffsetFor,
  type ISODate,
  type MealSlot,
} from '@housekeeping/core';
import {
  Chip,
  ChoiceChips,
  IconButton,
  Row,
  Sheet,
  Stack,
  SwipeArea,
  Text,
} from '@housekeeping/ui';
import { useState } from 'react';
import { View } from 'react-native';

import { FieldLabel } from '@/features/meal-plan/plan-fields';

// Spec 0069, AC-088: one plan line of the agent's card gets another day or Tageszeit before
// "n übernehmen". The same week chips, "Ohne Tag vormerken" and Tageszeit chips as "Einplanen"
// (plan-sheet.tsx); nothing is written here, the card applies the line through its usual path.

export interface PlanEdit {
  date: ISODate | null;
  slot: string;
}

export function AgentPlanEditSheet(props: {
  title: string;
  date: ISODate | null;
  /** The agent's name for it; preselected only when it means one of the household's. */
  slot: string | undefined;
  slots: readonly MealSlot[];
  today: ISODate;
  onDone: (edit: PlanEdit) => void;
  onClose: () => void;
}) {
  const slots = [...props.slots].sort((a, b) => a.sort - b.sort);
  const [date, setDate] = useState<ISODate | null>(props.date);
  const [slot, setSlot] = useState(
    () => (props.slot ? matchMealSlot(slots, props.slot)?.name : undefined) ?? '',
  );
  const [weekOffset, setWeekOffset] = useState(() =>
    props.date ? weekOffsetFor(props.today, props.date) : 0,
  );
  const week = planWeek(props.today, weekOffset);
  const days = weekDays(week.start);
  const page = (weeks: number) => setWeekOffset(weekOffset + weeks);
  const toggleLater = () => {
    if (date !== null) {
      setDate(null);
      return;
    }
    const day = days.find((candidate) => candidate.label === weekdayShort(props.today)) ?? days[0];
    if (day) setDate(day.date);
  };

  return (
    <Sheet
      visible
      onClose={props.onClose}
      title="Eintrag ändern"
      size="s"
      testID="agent-plan-edit-sheet"
      actions={{
        primary: {
          label: 'Fertig',
          icon: 'check',
          disabled: !slot,
          hint: slot ? undefined : 'Wähl eine Tageszeit.',
          onPress: () => {
            if (slot) props.onDone({ date, slot });
          },
          testID: 'agent-plan-edit-done',
        },
      }}
    >
      <Stack gap={18}>
        <Text variant="cardTitle" numberOfLines={2}>
          {props.title}
        </Text>
        <View style={{ gap: 10 }}>
          <SwipeArea onSwipe={page} style={{ gap: 10 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
              <IconButton
                icon="chevron-left"
                label="Woche davor"
                onPress={() => page(-1)}
                testID="agent-plan-edit-week-prev"
              />
              <Text variant="bodyStrong" align="center" style={{ flex: 1 }}>
                {week.label}
              </Text>
              <IconButton
                icon="chevron-right"
                label="Woche danach"
                onPress={() => page(1)}
                testID="agent-plan-edit-week-next"
              />
            </View>
            <ChoiceChips
              label="Tag"
              options={days.map((day) => ({
                value: day.date,
                label: day.label,
                detail: day.detail,
              }))}
              value={date ?? ''}
              onChange={setDate}
              fill
              testID="agent-plan-edit-day"
            />
          </SwipeArea>
          <Row gap={8} wrap>
            <Chip
              label="Ohne Tag vormerken"
              icon="bookmark"
              selected={date === null}
              onPress={toggleLater}
              testID="agent-plan-edit-later"
            />
          </Row>
        </View>
        <View>
          <FieldLabel>Tageszeit</FieldLabel>
          <ChoiceChips
            label="Tageszeit"
            options={slots.map((entry) => ({ value: entry.name, label: entry.name }))}
            value={slot}
            onChange={setSlot}
            testID="agent-plan-edit-slot"
          />
        </View>
      </Stack>
    </Sheet>
  );
}
