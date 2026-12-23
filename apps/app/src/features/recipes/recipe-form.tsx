import type { RecipeKind } from '@housekeeping/core';
import { Stack, Stepper, Text, TextField } from '@housekeeping/ui';
import type { ComponentRef, ReactNode, Ref } from 'react';
import type { TextInput } from 'react-native';

/** Servings a new recipe starts with (createRecipe's default). */
export const DEFAULT_SERVINGS = 2;

/**
 * The minimum of a new recipe: its title (required, "Titel fehlt") and, where asked for, the
 * servings. Used by the window "Neu" and by the plan's add sheet (spec 0004, AC-022).
 */
export function NewRecipeFields(props: {
  title: string;
  onChangeTitle: (title: string) => void;
  error?: string;
  onSubmit: () => void;
  /** Right in "Titel": the magnifier "Im Web suchen" (spec 0076, REQ-013). */
  titleAction?: ReactNode;
  /** Return in "Titel" searches like the magnifier instead of saving. */
  onTitleSearch?: () => void;
  autoFocus?: boolean;
  /** For a tap that shows the fields and puts the cursor into "Titel" (`focusAfterChange`). */
  inputRef?: Ref<ComponentRef<typeof TextInput>>;
  servings?: { value: number; onChange: (servings: number) => void };
  /** A collection gets an example of its own as placeholder (spec 0009). */
  kind?: RecipeKind;
}) {
  const { servings } = props;
  return (
    <Stack gap={16}>
      <TextField
        label="Titel"
        placeholder={props.kind === 'collection' ? 'z. B. Grillabend' : 'z. B. Linsen-Dal'}
        value={props.title}
        onChangeText={props.onChangeTitle}
        onSubmitEditing={props.onTitleSearch ?? props.onSubmit}
        returnKeyType={props.onTitleSearch ? 'search' : 'done'}
        submitsWindow={props.onTitleSearch ? false : undefined}
        right={props.titleAction}
        autoFocus={props.autoFocus}
        inputRef={props.inputRef}
        error={props.error}
        testID="new-recipe-title"
      />
      {servings ? (
        <Stack gap={6}>
          <Text variant="smallStrong">Portionen</Text>
          {/* Spec 0212, REQ-003 (T14-02): a counter is a Stepper, so "+" and "−" leave the
              cursor and the keyboard in "Titel" (skill mobile-sheets-keyboard, rule 8). */}
          <Stepper
            variant="soft"
            less={{
              label: 'Eine Portion weniger',
              disabled: servings.value <= 1,
              onPress: () => servings.onChange(Math.max(1, servings.value - 1)),
            }}
            more={{
              label: 'Eine Portion mehr',
              onPress: () => servings.onChange(servings.value + 1),
            }}
            // Spec 0218, REQ-009 (Y15-03): the new value is said, the buttons keep their names.
            valueText={servings.value === 1 ? '1 Portion' : `${servings.value} Portionen`}
            testID="new-recipe-servings"
          >
            <Text
              variant="bodyStrong"
              align="center"
              style={{ minWidth: 28 }}
              testID="new-recipe-servings-value"
            >
              {servings.value}
            </Text>
          </Stepper>
        </Stack>
      ) : null}
    </Stack>
  );
}
