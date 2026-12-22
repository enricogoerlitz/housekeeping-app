import {
  addStep,
  moveStep,
  parseStepTimer,
  RECIPE_LIMITS,
  removeStep,
  setStepTimer,
  stepsForVariants,
  stepTimerProblem,
  updateStepText,
  type Id,
  type Recipe,
  type RecipeStep,
  type StepsDraft,
} from '@housekeeping/core';
import {
  Button,
  Icon,
  Menu,
  Notice,
  openKeyboardNow,
  ReorderList,
  Row,
  Sheet,
  Stack,
  Text,
  TextField,
  useTheme,
  type ReorderListLabels,
} from '@housekeeping/ui';
import { useState } from 'react';
import { View } from 'react-native';

import { discardFirst } from '@/features/shell/confirm-dialog';

import { RecipeSection } from './common';
import type { PageEditor } from './use-page-editor';

type StepAction = 'text' | 'up' | 'down' | 'remove';

const STEP_LABELS: ReorderListLabels = {
  handle: (name) => `Schritt „${name}“ verschieben`,
  up: (name) => `Schritt „${name}“ nach oben`,
  down: (name) => `Schritt „${name}“ nach unten`,
  move: (name) => `Platz von Schritt „${name}“ ändern`,
  position: (name, index, total) => `${name}, Schritt ${index + 1} von ${total}`,
};

const stepLength = (text: string) => Array.from(text.trim()).length;

/** Zubereitung (REQ-007): Vorlauf and the steps of the chosen variant; edited as a whole (AC-027). */
export function StepsSection(props: {
  recipe: Recipe;
  variantId: Id | undefined;
  editor: PageEditor;
}) {
  const { recipe, editor } = props;
  const draft = editor.draft?.steps;
  const steps = stepsForVariants(recipe, props.variantId ? [props.variantId] : undefined);
  return (
    <RecipeSection title="Zubereitung" testID="recipe-steps">
      {draft ? (
        <StepsFields recipe={recipe} draft={draft} editor={editor} />
      ) : (
        <Stack gap={16}>
          {recipe.leadTime ? (
            <Notice
              icon="alarm-clock"
              text={`Vorlauf: ${recipe.leadTime.text}`}
              testID="recipe-lead-time"
            />
          ) : null}
          {steps.length === 0 ? (
            <Text color="muted">Noch keine Schritte.</Text>
          ) : (
            steps.map((step, index) => (
              <Row key={step.id} gap={12} align="flex-start">
                <StepNumber value={index + 1} />
                <Stack gap={4} style={{ flex: 1 }}>
                  <Text selectable testID={`recipe-step-${step.id}`}>
                    {step.text}
                  </Text>
                  {step.timerMinutes ? (
                    <Row gap={5}>
                      <Icon name="timer" size={15} color="muted" />
                      <Text variant="caption" color="muted">
                        {step.timerMinutes} Min
                      </Text>
                    </Row>
                  ) : null}
                </Stack>
              </Row>
            ))
          )}
        </Stack>
      )}
    </RecipeSection>
  );
}

function StepsFields(props: { recipe: Recipe; draft: StepsDraft; editor: PageEditor }) {
  const { recipe, draft, editor } = props;
  // The step whose text is edited in the window; a new one joins the list with "Übernehmen".
  const [editing, setEditing] = useState<{ kind: 'new' } | { kind: 'step'; id: Id } | undefined>();
  const set = (changed: StepsDraft) => editor.change(changed);
  const variantName = (id: Id | undefined) =>
    id === undefined ? undefined : recipe.variants.find((variant) => variant.id === id)?.name;
  // The window's field has the cursor at once: the keyboard comes with the tap (iPhone).
  const edit = (next: { kind: 'new' } | { kind: 'step'; id: Id }) => {
    openKeyboardNow();
    setEditing(next);
  };
  const apply = (id: Id | undefined, text: string, minutes: number | undefined) => {
    setEditing(undefined);
    if (id !== undefined) {
      set(setStepTimer(updateStepText(draft, id, text), id, minutes));
    } else if (text.trim()) {
      const added = crypto.randomUUID();
      set(setStepTimer(addStep(draft, text, added), added, minutes));
    }
  };
  const stepProblems = draft.steps.flatMap((step, index) => {
    const message = editor.problem('step', step.id);
    return message ? [`Schritt ${index + 1}: ${message}`] : [];
  });
  const listProblem = editor.problem('steps');
  const editingStep =
    editing?.kind === 'step' ? draft.steps.find((step) => step.id === editing.id) : undefined;

  return (
    <Stack gap={16}>
      <Row gap={12} align="flex-start">
        <TextField
          label="Vorlauf"
          placeholder="z. B. Bohnen einweichen"
          value={draft.leadTimeText}
          onChangeText={(leadTimeText) => set({ ...draft, leadTimeText })}
          error={editor.problem('leadTimeText')}
          inputRef={editor.fieldRef('leadTimeText')}
          style={{ flex: 2 }}
          testID="recipe-steps-lead-text"
        />
        <TextField
          label="Stunden vorher"
          placeholder="12"
          value={draft.leadTimeHours}
          onChangeText={(leadTimeHours) => set({ ...draft, leadTimeHours })}
          error={editor.problem('leadTimeHours')}
          inputRef={editor.fieldRef('leadTimeHours')}
          keyboardType="number-pad"
          style={{ flex: 1 }}
          testID="recipe-steps-lead-hours"
        />
      </Row>

      {draft.steps.length > 0 ? (
        <ReorderList
          items={draft.steps.map((step) => ({
            key: step.id,
            name: step.text.trim() || '(leer)',
            subtitle:
              [
                variantName(step.variantId),
                step.timerMinutes ? `⏱ ${step.timerMinutes} Min` : undefined,
              ]
                .filter(Boolean)
                .join(' · ') || undefined,
            muted: !step.text.trim(),
          }))}
          onMove={(key, toIndex) => set(moveStep(draft, key, toIndex))}
          labels={STEP_LABELS}
          trailingMoves
          trailing={(item, index) => (
            <Menu<StepAction>
              trigger="icon"
              icon="ellipsis"
              label="Mehr"
              accessibilityLabel={`Mehr zu Schritt ${index + 1}`}
              onChange={(action) => {
                if (action === 'text') edit({ kind: 'step', id: item.key });
                else if (action === 'remove') set(removeStep(draft, item.key));
                else set(moveStep(draft, item.key, index + (action === 'up' ? -1 : 1)));
              }}
              options={[
                { value: 'text', label: 'Bearbeiten' },
                { value: 'up', label: 'Nach oben', disabled: index === 0 },
                { value: 'down', label: 'Nach unten', disabled: index === draft.steps.length - 1 },
                { value: 'remove', label: 'Entfernen' },
              ]}
              testID={`recipe-step-menu-${item.key}`}
            />
          )}
          testID="recipe-steps-order"
        />
      ) : null}
      {[...stepProblems, ...(listProblem ? [listProblem] : [])].map((message) => (
        <Text key={message} variant="small" color="warn">
          {message}
        </Text>
      ))}

      <Row>
        <Button
          label="Schritt"
          icon="plus"
          variant="link"
          onPress={() => edit({ kind: 'new' })}
          testID="recipe-steps-add"
        />
      </Row>

      {editing?.kind === 'new' || editingStep ? (
        <StepSheet
          step={editingStep}
          onApply={(text, minutes) => apply(editingStep?.id, text, minutes)}
          onClose={() => setEditing(undefined)}
        />
      ) : null}
    </Stack>
  );
}

/**
 * The window "Schritt" (spec 0023, REQ-005): "Text" and "Timer (Min)", whole minutes from 1 to
 * 600, empty = no timer. "Übernehmen" only changes the draft; "Fertig" of the section saves.
 */
function StepSheet(props: {
  /** Undefined: "Neuer Schritt". */
  step: RecipeStep | undefined;
  onApply: (text: string, minutes: number | undefined) => void;
  onClose: () => void;
}) {
  const [text, setText] = useState(props.step?.text ?? '');
  const savedTimer = props.step?.timerMinutes === undefined ? '' : String(props.step.timerMinutes);
  const [timer, setTimer] = useState(savedTimer);
  const dirty = text !== (props.step?.text ?? '') || timer !== savedTimer;
  const [textError, setTextError] = useState<string | undefined>();
  const [timerError, setTimerError] = useState<string | undefined>();
  const apply = () => {
    const tooLong =
      stepLength(text) > RECIPE_LIMITS.stepText
        ? `Höchstens ${RECIPE_LIMITS.stepText} Zeichen`
        : undefined;
    const timerProblem = stepTimerProblem(timer);
    setTextError(tooLong);
    setTimerError(timerProblem);
    if (tooLong || timerProblem) return;
    props.onApply(text, parseStepTimer(timer));
  };
  return (
    <Sheet
      visible
      size="s"
      title={props.step ? 'Schritt bearbeiten' : 'Schritt anlegen'}
      onClose={() => discardFirst(dirty, props.onClose)}
      testID="recipe-step-sheet"
      actions={{
        primary: {
          // "Übernehmen" is for proposals of the AI only (review 03.12., finding 14).
          label: props.step ? 'Speichern' : 'Anlegen',
          icon: 'check',
          onPress: apply,
          testID: 'recipe-step-sheet-apply',
        },
      }}
    >
      <Stack gap={16}>
        <TextField
          label="Text"
          value={text}
          onChangeText={(value) => {
            setText(value);
            setTextError(undefined);
          }}
          multiline
          error={textError}
          autoFocus
          testID="recipe-step-sheet-input"
        />
        <TextField
          label="Timer (Min)"
          placeholder="freiwillig, z. B. 35"
          value={timer}
          onChangeText={(value) => {
            setTimer(value);
            setTimerError(undefined);
          }}
          keyboardType="number-pad"
          onSubmitEditing={apply}
          error={timerError}
          testID="recipe-step-sheet-timer"
        />
      </Stack>
    </Sheet>
  );
}

function StepNumber(props: { value: number }) {
  const theme = useTheme();
  return (
    <View
      style={{
        width: 28,
        height: 28,
        borderRadius: 14,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: theme.colors.surfaceSunken,
      }}
    >
      <Text variant="smallStrong">{props.value}</Text>
    </View>
  );
}
