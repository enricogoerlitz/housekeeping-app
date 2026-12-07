import {
  changeList,
  changePair,
  checkChangeValue,
  dayOfInput,
  germanDay,
  monthPickerStart,
  type ChangeEntity,
  type EditableField,
  type ISODate,
} from '@housekeeping/core';
import { Button, Chip, Row, Sheet, Stack, Text, TextField, Unfold } from '@housekeeping/ui';
import { useState } from 'react';
import { View } from 'react-native';

import { PlanDateCalendar } from '@/lib/plan-date-calendar';

// Spec 0103, REQ-001: "Angaben korrigieren" – the fields of one line of the agent's card, each with
// the reason it does not fit, chips where the household has fixed values and "Weglassen". "Fertig"
// checks the format (core checkChangeValue) and then the household's data (`check`, the card's
// resolveAction) and closes only when everything fits. Nothing is written here. Days are typed and
// shown German ("20.12.2026", "20.12."), with the month calendar of "Anderes Datum …" beside them.

export interface ChangeEditValue {
  field: string;
  value: string;
}

interface EditRow extends EditableField {
  key: number;
  /** Of a pair: the ingredient on the left of "=". */
  name: string;
}

const rowOf = (field: EditableField, key: number): EditRow => {
  const pair = field.pair ? changePair(field.value) : undefined;
  return {
    ...field,
    key,
    name: pair?.name ?? '',
    value: field.pair ? (pair?.value ?? field.value) : field.value,
  };
};

const valueOf = (row: EditRow) =>
  row.pair ? `${row.name.trim()} = ${row.value.trim()}` : row.value;

export function AgentChangeEditSheet(props: {
  title: string;
  entity: ChangeEntity;
  fields: readonly EditableField[];
  today: ISODate;
  /** The problems the household's data finds, one per value (undefined = fits). */
  check: (values: ChangeEditValue[]) => (string | undefined)[];
  onDone: (values: ChangeEditValue[]) => void;
  onClose: () => void;
}) {
  const [rows, setRows] = useState<EditRow[]>(() => props.fields.map(rowOf));
  const [calendar, setCalendar] = useState<number | undefined>();
  const update = (key: number, change: Partial<EditRow>) =>
    setRows((current) =>
      current.map((row) => (row.key === key ? { ...row, ...change, problem: undefined } : row)),
    );
  const pick = (row: EditRow, choice: string) => {
    if (row.pair) return update(row.key, { name: choice });
    if (!row.multi) return update(row.key, { value: choice });
    const chosen = changeList(row.value);
    const next = chosen.includes(choice)
      ? chosen.filter((name) => name !== choice)
      : [...chosen, choice];
    update(row.key, { value: next.join(', ') });
  };
  const done = () => {
    const typed = rows.map((row) => ({ field: row.field, value: valueOf(row) }));
    const checked = typed.map(({ field, value }) =>
      checkChangeValue(props.entity, field, value, props.today),
    );
    // The card gets each value as the field keeps it ("20.12." becomes 2026-12-20).
    const values = typed.map((entry, at) => {
      const own = checked[at]!;
      return 'value' in own ? { ...entry, value: own.value } : entry;
    });
    const format = rows.map((row, at) => {
      if (row.pair && !row.name.trim()) return 'Wähl eine Zutat';
      if (row.required && typed[at]!.value.trim() === '') return 'Fehlt';
      const own = checked[at]!;
      return 'problem' in own ? own.problem : undefined;
    });
    const found = format.some(Boolean) ? format : props.check(values);
    if (found.some(Boolean)) {
      setRows((current) => current.map((row, at) => ({ ...row, problem: found[at] })));
      return;
    }
    props.onDone(values);
  };

  return (
    <Sheet
      visible
      onClose={props.onClose}
      title="Angaben korrigieren"
      size="m"
      testID="agent-change-edit-sheet"
      actions={{
        primary: {
          label: 'Fertig',
          icon: 'check',
          onPress: done,
          testID: 'agent-change-edit-done',
        },
      }}
    >
      <Stack gap={18}>
        <Text variant="cardTitle" numberOfLines={2}>
          {props.title}
        </Text>
        {rows.length === 0 ? (
          <Text color="muted">Nichts mehr zu ändern.</Text>
        ) : (
          rows.map((row, at) => {
            const id = `agent-change-edit-${at}`;
            const chosen = row.pair ? [row.name] : row.multi ? changeList(row.value) : [row.value];
            return (
              <View key={row.key} style={{ gap: 8 }} testID={id}>
                {row.pair ? (
                  <>
                    <TextField
                      label={`${row.label}: Zutat`}
                      value={row.name}
                      onChangeText={(name) => update(row.key, { name })}
                      error={row.problem}
                      testID={`${id}-name`}
                    />
                    {row.choices.length > 0 ? (
                      <Choices row={row} chosen={chosen} onPick={pick} testID={id} />
                    ) : null}
                    <TextField
                      label={row.field === 'ingredient_group' ? 'Gruppe' : 'Menge'}
                      value={row.value}
                      onChangeText={(value) => update(row.key, { value })}
                      placeholder={row.field === 'ingredient_group' ? 'Beilage' : '450 g'}
                      testID={`${id}-value`}
                    />
                  </>
                ) : (
                  <>
                    <TextField
                      label={row.label}
                      value={row.value}
                      onChangeText={(value) => update(row.key, { value })}
                      placeholder={row.placeholder}
                      multiline={row.long}
                      error={row.problem}
                      testID={`${id}-value`}
                    />
                    {row.choices.length > 0 ? (
                      <Choices row={row} chosen={chosen} onPick={pick} testID={id} />
                    ) : null}
                    {row.date ? (
                      <>
                        <Row>
                          <Chip
                            label="Kalender"
                            icon="calendar-days"
                            selected={calendar === row.key}
                            onPress={() => setCalendar(calendar === row.key ? undefined : row.key)}
                            testID={`${id}-calendar`}
                          />
                        </Row>
                        <Unfold open={calendar === row.key}>
                          <PlanDateCalendar
                            month={monthPickerStart(
                              dayOfInput(row.value, props.today) ?? null,
                              props.today,
                            )}
                            today={props.today}
                            marked={dayOfInput(row.value, props.today) ?? null}
                            onSelect={(date) => {
                              update(row.key, { value: germanDay(date) });
                              setCalendar(undefined);
                            }}
                            testID={`${id}-month`}
                          />
                        </Unfold>
                      </>
                    ) : null}
                  </>
                )}
                {row.required ? null : (
                  <Row>
                    <Button
                      label="Weglassen"
                      icon="x"
                      variant="link"
                      size="sm"
                      accessibilityLabel={`${row.label} weglassen`}
                      onPress={() =>
                        setRows((current) => current.filter((other) => other.key !== row.key))
                      }
                      testID={`${id}-drop`}
                    />
                  </Row>
                )}
              </View>
            );
          })
        )}
      </Stack>
    </Sheet>
  );
}

function Choices(props: {
  row: EditRow;
  chosen: readonly string[];
  onPick: (row: EditRow, choice: string) => void;
  testID: string;
}) {
  return (
    <Row gap={8} wrap>
      {props.row.choices.map((choice, at) => (
        <Chip
          key={choice}
          label={choice}
          selected={props.chosen.some((value) => value.toLowerCase() === choice.toLowerCase())}
          onPress={() => props.onPick(props.row, choice)}
          testID={`${props.testID}-choice-${at}`}
        />
      ))}
    </Row>
  );
}
