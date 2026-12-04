import type { RecipeKind } from '@housekeeping/core';
import { IconButton, Row, Stack, Text, TextField } from '@housekeeping/ui';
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
          <Row gap={4}>
            <IconButton
              icon="minus"
              label="Eine Portion weniger"
              disabled={servings.value <= 1}
              onPress={() => servings.onChange(Math.max(1, servings.value - 1))}
              testID="new-recipe-servings-minus"
            />
            <Text variant="bodyStrong" testID="new-recipe-servings">
              {servings.value}
            </Text>
            <IconButton
              icon="plus"
              label="Eine Portion mehr"
              onPress={() => servings.onChange(servings.value + 1)}
              testID="new-recipe-servings-plus"
            />
          </Row>
        </Stack>
      ) : null}
    </Stack>
  );
}
