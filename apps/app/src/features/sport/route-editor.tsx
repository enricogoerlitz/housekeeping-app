import {
  gradeChoices,
  normalizeGrade,
  ROUTE_ATTEMPTS_MAX,
  ROUTE_COLORS,
  ROUTE_NAME_MAX,
  ROUTE_RESULTS,
  routeResultLabel,
  WorkoutRouteSchema,
  withRouteAttempts,
  withRouteResult,
  type Id,
  type RouteResult,
  type RouteValues,
} from '@housekeeping/core';
import {
  Button,
  Chip,
  ChoiceChips,
  IconButton,
  Row,
  Sheet,
  Stack,
  Text,
  TextField,
} from '@housekeeping/ui';
import { useState } from 'react';
import { ScrollView } from 'react-native';

import { discardFirst } from '@/features/shell/confirm-dialog';

import { useTypedValues } from './typed-values';

/** What „Route bearbeiten“ shows: a route of the training, or a new one (`routeId` undefined). */
export interface RouteEditorRequest {
  sportKey: string;
  routeId?: string;
  values?: RouteValues;
}

const OPEN = 'open';
type ResultChoice = RouteResult | typeof OPEN;

/**
 * „Route bearbeiten“ / „Route hinzufügen“ (spec 0144, REQ-003, REQ-005): grade (typed or as a
 * chip), colour, name, attempts with `−`/`+` and the result; „Flash“ is one attempt, more attempts
 * make it a Top (Entscheidung 5). A result of a newer version stays unless another one is chosen.
 */
export function RouteEditor(props: {
  visible: boolean;
  request: RouteEditorRequest;
  workoutId: Id;
  onClose: () => void;
  onSave: (values: RouteValues) => void;
  onDelete: () => void;
}) {
  const { request } = props;
  const [values, setValues] = useState<RouteValues>(() => request.values ?? { attempts: 0 });
  const [gradeText, setGradeText] = useState(request.values?.grade ?? '');
  const isNew = request.routeId === undefined;
  const typed = gradeText.trim();
  const grade = typed === '' ? undefined : normalizeGrade(typed, request.sportKey);
  const gradeError = typed !== '' && grade === undefined ? 'Grad wie 6A+, 6a+ oder 7-' : undefined;
  const name = values.name?.trim() ? values.name.trim() : undefined;
  const candidate: RouteValues = {
    ...values,
    ...(grade !== undefined ? { grade } : { grade: undefined }),
    name,
  };
  const valid =
    gradeError === undefined &&
    WorkoutRouteSchema.safeParse({ id: crypto.randomUUID(), ...clean(candidate) }).success;
  const known = routeResultLabel(values.result) !== undefined;
  const result: ResultChoice = known ? (values.result as RouteResult) : OPEN;

  const save = () => {
    if (valid) props.onSave(clean(candidate));
  };

  // Spec 0200, REQ-003 (SC11-03): a changed grade, name or result is not lost without asking.
  const dirty =
    gradeText !== (request.values?.grade ?? '') ||
    JSON.stringify(values) !== JSON.stringify(request.values ?? { attempts: 0 });
  useTypedValues(
    props.visible
      ? {
          workoutId: props.workoutId,
          text:
            dirty && valid ? `Route ${[grade, name].filter(Boolean).join(' ')}`.trim() : undefined,
          save,
          close: props.onClose,
        }
      : undefined,
  );

  return (
    <Sheet
      visible={props.visible}
      onClose={() => discardFirst(dirty, props.onClose, 'route-discard')}
      title={isNew ? 'Route hinzufügen' : 'Route bearbeiten'}
      size="m"
      testID="route-editor"
      actions={{
        primary: {
          label: isNew ? 'Hinzufügen' : 'Speichern',
          onPress: save,
          disabled: !valid,
          hint: valid ? undefined : 'Bitte die Eingabe prüfen',
          testID: 'route-save',
        },
      }}
    >
      <Stack gap={18}>
        <Stack gap={8}>
          <TextField
            label="Grad (optional)"
            placeholder={request.sportKey === 'bouldering' ? 'z. B. 6A+' : 'z. B. 7- oder 6a+'}
            value={gradeText}
            onChangeText={setGradeText}
            maxLength={4}
            error={gradeError}
            testID="route-grade"
          />
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={{ gap: 8, paddingVertical: 2 }}
            keyboardShouldPersistTaps="handled"
          >
            {gradeChoices(request.sportKey, grade).map((choice) => (
              <Chip
                key={choice}
                label={choice}
                selected={choice === grade}
                onPress={() => setGradeText(choice === grade ? '' : choice)}
                testID={`route-grade-${choice}`}
              />
            ))}
          </ScrollView>
        </Stack>
        <Stack gap={8}>
          <Text variant="small" color="muted">
            Farbe (optional)
          </Text>
          <Row gap={8} wrap>
            {ROUTE_COLORS.map((color) => (
              <Chip
                key={color.key}
                label={color.label}
                hold={color.key}
                selected={values.color === color.key}
                onPress={() =>
                  setValues((before) => ({
                    ...before,
                    color: before.color === color.key ? undefined : color.key,
                  }))
                }
                testID={`route-color-${color.key}`}
              />
            ))}
          </Row>
        </Stack>
        <TextField
          label="Name (optional)"
          placeholder="z. B. Die Kante"
          value={values.name ?? ''}
          onChangeText={(text) => setValues((before) => ({ ...before, name: text }))}
          maxLength={ROUTE_NAME_MAX}
          testID="route-name"
        />
        <Row gap={12} align="center">
          <Text style={{ flex: 1 }}>Versuche</Text>
          <IconButton
            icon="minus"
            label="Ein Versuch weniger"
            variant="soft"
            disabled={values.attempts <= 0}
            onPress={() => setValues((before) => withRouteAttempts(before, before.attempts - 1))}
            testID="route-attempts-less"
          />
          <Text
            variant="title"
            style={{ minWidth: 40, textAlign: 'center', fontVariant: ['tabular-nums'] }}
            testID="route-attempts"
          >
            {String(values.attempts)}
          </Text>
          <IconButton
            icon="plus"
            label="Ein Versuch mehr"
            variant="soft"
            disabled={values.attempts >= ROUTE_ATTEMPTS_MAX}
            onPress={() => setValues((before) => withRouteAttempts(before, before.attempts + 1))}
            testID="route-attempts-more"
          />
        </Row>
        <Stack gap={8}>
          <Text variant="small" color="muted">
            Ergebnis
          </Text>
          <ChoiceChips<ResultChoice>
            label="Ergebnis"
            value={result}
            options={[
              { value: OPEN, label: 'Offen' },
              ...ROUTE_RESULTS.map((item) => ({ value: item.key, label: item.label })),
            ]}
            onChange={(choice) =>
              setValues((before) => withRouteResult(before, choice === OPEN ? undefined : choice))
            }
            testID="route-result"
          />
        </Stack>
        {isNew ? null : (
          <Button
            label="Route löschen"
            icon="trash"
            variant="ghost"
            onPress={props.onDelete}
            testID="route-delete"
          />
        )}
      </Stack>
    </Sheet>
  );
}

/** Without empty values, as the document stores a route. */
function clean(values: RouteValues): RouteValues {
  const out: RouteValues = { attempts: values.attempts };
  if (values.grade) out.grade = values.grade;
  if (values.color) out.color = values.color;
  if (values.name) out.name = values.name;
  if (values.result) out.result = values.result;
  return out;
}
