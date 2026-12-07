import {
  createActivity,
  createAndPlanActivity,
  createAndPlanRecipe,
  createAndPlanRecipePage,
  createAndPlanRestaurant,
  createAndRepeat,
  createRecipe,
  createRecipeFromPage,
  createRestaurant,
  defaultEaterIds,
  setRecipePhoto,
  useActivitiesById,
  useRecipesById,
  useRestaurantsById,
  type PlanSlotInput,
} from '@housekeeping/api';
import {
  addEntryDate,
  draftImageContext,
  fillPageDraft,
  newRecipe,
  pageDraft,
  repeatRule,
  type AddEntryAction,
  type AddEntryChoice,
  type AddEntryState,
  type Id,
  type ISODate,
  type RecipeKind,
  type RepeatDraft,
  type SeriesRule,
} from '@housekeeping/core';
import {
  Button,
  focusAfterChange,
  Notice,
  Stack,
  Text,
  toast,
  type IconName,
  type SheetAction,
} from '@housekeeping/ui';
import { useRef, useState, type ComponentRef, type Dispatch } from 'react';
import { TextInput, View } from 'react-native';

import {
  ActivityFormFields,
  savePhotoChoice as saveActivityPhoto,
  useActivityForm,
} from '@/features/activities/activity-form';
import { startPhotoSuggestions } from '@/features/recipes/ai-draft';
import { useDraftInput } from '@/features/recipes/ai-fill';
import { NewRecipeFields } from '@/features/recipes/recipe-form';
import {
  RestaurantFormFields,
  saveRestaurantPhoto,
  useRestaurantForm,
} from '@/features/restaurants/restaurant-form';
import { RepeatFields } from '@/features/activities/series-fields';
import { errorMessage, FAILED_MESSAGE } from '@/features/shell/error-message';
import { createUnlessKnown } from '@/features/shell/known-entries';
import { PhotoChoiceField, savePhotoChoice, usePhotoChoice } from '@/features/shell/own-photo';
import { usePlaceWebFill } from '@/features/web-search/place-web-fill';
import { useRecipeWebFill } from '@/features/web-search/recipe-web-fill';
import type { WebTake } from '@/features/web-search/web-search-panel';

import { ZusatzField } from './add-entry-details';

// "Neu" while planning (spec 0004, AC-021 to AC-023; spec 0009, AC-021; spec 0024, REQ-001): a
// recipe, a collection, a restaurant or an activity, created and planned in one change.

type Online = { disabled: boolean; hint: string | undefined };

/**
 * The forms of "Neu" and their saving. `onCreated` closes the window with "„Paella“ angelegt und
 * eingeplant". What may exist already is asked first (spec 0076, REQ-008) and chosen instead.
 */
export function useAddEntryCreate(options: {
  state: AddEntryState;
  dispatch: Dispatch<AddEntryAction>;
  online: Online;
  /** With a rule, "Anlegen und einplanen" plans a series (spec 0097, REQ-003). */
  onCreated: (title: string, planned: ISODate | null, rule?: SeriesRule) => void;
  onChoose: (choice: AddEntryChoice) => void;
  /** "Rhythmus" of the window, shared with the second step. */
  repeat: { value: RepeatDraft; onChange: (next: RepeatDraft) => void; today: ISODate };
}) {
  const { state, dispatch, online, onCreated, onChoose, repeat } = options;
  const recipesById = useRecipesById();
  const restaurantsById = useRestaurantsById();
  const activitiesById = useActivitiesById();
  const restaurantForm = useRestaurantForm();
  const activityForm = useActivityForm();
  // The photo of a new recipe or collection, saved with "Anlegen und einplanen" like in "Neu".
  const recipePhoto = usePhotoChoice(undefined);
  const date = addEntryDate(state);
  const draftInput = useDraftInput();
  // Spec 0076, REQ-013: the recipe found on the web, saved with "Anlegen und einplanen".
  const [webRecipe, setWebRecipe] = useState<WebTake>();
  const takeWebRecipe = (taken: WebTake | undefined) => {
    setWebRecipe(taken);
    if (taken?.recipe) dispatch({ type: 'setNewTitle', title: taken.recipe.draft.title });
  };

  /** Where and for whom something new is planned: everyone at home that day. */
  const planSlot = (): PlanSlotInput => ({
    date,
    slotId: state.slotId,
    eaterIds: defaultEaterIds(),
  });
  // Spec 0097, REQ-003: a rhythm only with a day, as in the second step.
  const rule = date ? repeatRule(repeat.value) : undefined;
  /** The series of what is created now, from the window's day. */
  const seriesOf = (note?: string) => ({
    rule: rule ?? { type: 'yearly' as const },
    startsOn: date ?? repeat.today,
    endsOn: repeat.value.until,
    slotId: state.slotId,
    eaterIds: defaultEaterIds(),
    guests: 0,
    ...(note?.trim() ? { note } : {}),
  });

  const saveRecipePhoto = (recipeId: Id) =>
    savePhotoChoice(
      recipePhoto.photo,
      (photo) => setRecipePhoto(recipeId, photo),
      () => Promise.resolve(),
    );

  /** A new recipe or, with `kind` "collection", a new empty collection (spec 0009, AC-021). */
  const saveNewRecipe = (kind: RecipeKind) => {
    if (online.disabled) return;
    const title = state.newTitle.trim();
    if (!title) {
      dispatch({ type: 'newTitleFailed', error: 'Titel fehlt' });
      return;
    }
    const create = () => {
      try {
        if (kind === 'recipe' && webRecipe?.recipe) saveWebRecipe(webRecipe, title);
        else if (rule && kind === 'recipe') {
          const input = { title, servings: state.newServings, kind };
          saveRecipePhoto(
            createAndRepeat(() => ({ recipeId: createRecipe(input) }), seriesOf()).target.recipeId,
          );
        } else {
          saveRecipePhoto(
            createAndPlanRecipe({ title, servings: state.newServings, kind }, planSlot()).recipeId,
          );
        }
      } catch (caught) {
        dispatch({ type: 'newTitleFailed', error: errorMessage(caught, FAILED_MESSAGE) });
        return;
      }
      onCreated(title, date, kind === 'recipe' ? rule : undefined);
    };
    if (kind === 'collection') {
      create();
      return;
    }
    createUnlessKnown({
      kind,
      name: title,
      onCreate: create,
      onOpen: (id) => {
        const recipe = recipesById[id];
        if (recipe) onChoose({ kind: 'recipe', recipe });
      },
      openLabel: 'Auswählen',
    });
  };

  /** The whole recipe of the page, with its photo like "Übernehmen" in the window "Neu". */
  const saveWebRecipe = (taken: WebTake, title: string) => {
    const reply = taken.recipe;
    if (!reply) return;
    const recipe = newRecipe({
      id: crypto.randomUUID(),
      kind: 'recipe',
      title,
      servings: reply.draft.servings,
      createdAt: new Date().toISOString(),
    });
    const page = fillPageDraft(pageDraft(recipe, []), { ...draftInput(reply), title }, () =>
      crypto.randomUUID(),
    );
    if (rule) {
      createAndRepeat(() => {
        createRecipeFromPage(page);
        return { recipeId: page.recipeId };
      }, seriesOf());
    } else createAndPlanRecipePage(page, planSlot());
    if (taken.photoChoice === 'source' && taken.photo) {
      void setRecipePhoto(recipe.id, taken.photo).catch((caught: unknown) =>
        toast.show({ message: errorMessage(caught, FAILED_MESSAGE) }),
      );
    } else if (taken.photoChoice === 'ai') {
      startPhotoSuggestions(recipe.id, {
        prompt: taken.imageWish ?? title,
        context: draftImageContext(reply.draft),
      });
    } else {
      saveRecipePhoto(recipe.id);
    }
  };

  const saveNewRestaurant = async () => {
    if (online.disabled) return;
    // A short link is resolved first, so creating and planning stay one change.
    const draft = await restaurantForm.submit();
    if (!draft) return;
    const create = () => {
      try {
        const restaurantId = rule
          ? createAndRepeat(() => ({ restaurantId: createRestaurant(draft) }), seriesOf()).target
              .restaurantId
          : createAndPlanRestaurant(draft, planSlot()).restaurantId;
        // Spec 0024, REQ-001: the same fields as "Restaurant hinzufügen", the photo included.
        saveRestaurantPhoto(restaurantId, restaurantForm.photo);
      } catch (caught) {
        restaurantForm.fail(caught);
        return;
      }
      onCreated(draft.name.trim(), date, rule);
    };
    createUnlessKnown({
      kind: 'restaurant',
      name: draft.name,
      websiteUrl: draft.websiteUrl,
      onCreate: create,
      onOpen: (id) => {
        const restaurant = restaurantsById[id];
        if (restaurant) onChoose({ kind: 'restaurant', restaurant });
      },
      openLabel: 'Auswählen',
    });
  };

  const saveNewActivity = async () => {
    if (online.disabled) return;
    const values = await activityForm.submit();
    if (!values) return;
    const create = () => {
      let created: Id;
      try {
        created = rule
          ? createAndRepeat(
              () => ({ activityId: createActivity(values.draft) }),
              seriesOf(state.note),
            ).target.activityId
          : createAndPlanActivity(values.draft, {
              ...planSlot(),
              note: state.note,
            }).activityId;
      } catch (caught) {
        activityForm.fail(caught);
        return;
      }
      saveActivityPhoto(created, values.photo);
      onCreated(values.draft.name, date, rule);
    };
    createUnlessKnown({
      kind: 'activity',
      name: values.draft.name,
      websiteUrl: values.draft.websiteUrl,
      onCreate: create,
      onOpen: (id) => {
        const activity = activitiesById[id];
        if (activity) onChoose({ kind: 'activity', activity });
      },
      openLabel: 'Auswählen',
    });
  };

  // The name field of the form "Neu" shows: it takes the cursor within the tap, so the keyboard
  // comes on the iPhone (code review 03.12.; spec 0055, REQ-001).
  const nameField = useRef<ComponentRef<typeof TextInput>>(null);

  /** "Neu": what was searched for is usually the name of the new thing. */
  const start = (kind: AddEntryState['creating'] & string) => {
    const name = state.query.trim();
    focusAfterChange(
      () => {
        if (kind === 'restaurant' && !restaurantForm.name) restaurantForm.setName(name);
        if (kind === 'activity' && !activityForm.name) activityForm.setName(name);
        dispatch({ type: 'startCreating', kind });
      },
      () => nameField.current,
    );
  };

  return {
    repeat: date ? { ...repeat, startsOn: date } : undefined,
    restaurantForm,
    activityForm,
    recipePhoto,
    webRecipe,
    takeWebRecipe,
    saveNewRecipe,
    saveNewRestaurant,
    saveNewActivity,
    start,
    nameField,
  };
}

export type AddEntryCreate = ReturnType<typeof useAddEntryCreate>;

/** "Rhythmus" of something new, only with a day (spec 0097, REQ-003). */
function CreateRepeat(props: { create: AddEntryCreate }) {
  const repeat = props.create.repeat;
  if (!repeat) return null;
  return (
    <View testID="add-entry-new-repeat">
      <RepeatFields
        value={repeat.value}
        onChange={repeat.onChange}
        startsOn={repeat.startsOn}
        today={repeat.today}
      />
    </View>
  );
}

/** Title row of a "Neu anlegen" form, with the way back to the search. */
function NewHeading(props: { title: string; onBack: () => void }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
      <Text variant="cardTitle" style={{ flex: 1 }}>
        {props.title}
      </Text>
      <Button
        label="Zur Suche"
        variant="link"
        size="sm"
        testID="add-entry-new-back"
        onPress={props.onBack}
      />
    </View>
  );
}

interface CreateBodyProps {
  state: AddEntryState;
  dispatch: Dispatch<AddEntryAction>;
  create: AddEntryCreate;
  onChoose: (choice: AddEntryChoice) => void;
}

/** The form of the kind being created; each searches the web from its name (spec 0076, REQ-013). */
export function AddEntryCreateBody(props: CreateBodyProps) {
  const { creating } = props.state;
  if (creating === 'recipe') return <NewRecipe {...props} />;
  if (creating === 'collection') return <NewCollection {...props} />;
  if (creating === 'restaurant') return <NewRestaurant {...props} />;
  if (creating === 'activity') return <NewActivity {...props} />;
  return null;
}

/** "Foto (optional)", as for a new restaurant or activity. */
function RecipePhotoField(props: Pick<CreateBodyProps, 'state' | 'create'> & { icon: IconName }) {
  const title = props.state.newTitle.trim();
  return (
    <PhotoChoiceField
      state={props.create.recipePhoto}
      placeholderIcon={props.icon}
      name={title}
      aiContext={draftImageContext({ title })}
      testPrefix="add-entry-recipe"
    />
  );
}

function NewCollection({ state, dispatch, create }: CreateBodyProps) {
  return (
    <Stack gap={12}>
      <NewHeading title="Sammlung anlegen" onBack={() => dispatch({ type: 'stopCreating' })} />
      <NewRecipeFields
        title={state.newTitle}
        onChangeTitle={(title) => dispatch({ type: 'setNewTitle', title })}
        error={state.newTitleError}
        onSubmit={() => create.saveNewRecipe('collection')}
        autoFocus
        inputRef={create.nameField}
        servings={{
          value: state.newServings,
          onChange: (servings) => dispatch({ type: 'setNewServings', servings }),
        }}
        kind="collection"
      />
      <RecipePhotoField state={state} create={create} icon="layers" />
    </Stack>
  );
}

function NewRecipe({ state, dispatch, create }: CreateBodyProps) {
  const web = useRecipeWebFill({
    title: state.newTitle,
    onTake: create.takeWebRecipe,
    testID: 'add-entry-recipe-web',
  });
  const { webRecipe } = create;
  return (
    <Stack gap={12}>
      <NewHeading title="Rezept anlegen" onBack={() => dispatch({ type: 'stopCreating' })} />
      <NewRecipeFields
        title={state.newTitle}
        onChangeTitle={(title) => dispatch({ type: 'setNewTitle', title })}
        error={state.newTitleError}
        onSubmit={() => create.saveNewRecipe('recipe')}
        titleAction={web.titleButton}
        onTitleSearch={web.searchTitle}
        autoFocus
        inputRef={create.nameField}
        // The amounts of the page belong to its own portions.
        servings={
          webRecipe
            ? undefined
            : {
                value: state.newServings,
                onChange: (servings) => dispatch({ type: 'setNewServings', servings }),
              }
        }
        kind="recipe"
      />
      {webRecipe ? (
        <Notice
          icon="circle-check"
          text={`Mit Zutaten und Schritten von ${webRecipe.card.source}`}
          action={
            <Button
              label="Entfernen"
              variant="link"
              size="sm"
              onPress={() => create.takeWebRecipe(undefined)}
              testID="add-entry-recipe-web-remove"
            />
          }
          testID="add-entry-recipe-web-taken"
        />
      ) : (
        // A recipe from the web brings the photo chosen in its preview.
        <RecipePhotoField state={state} create={create} icon="chef-hat" />
      )}
      <CreateRepeat create={create} />
      {web.window}
    </Stack>
  );
}

function NewRestaurant({ dispatch, create, onChoose }: CreateBodyProps) {
  const form = create.restaurantForm;
  const web = usePlaceWebFill({
    kind: 'restaurant',
    name: form.name,
    hasPhoto: false,
    onApply: form.applyWeb,
    onLink: form.changeLink,
    testID: 'restaurant-web',
  });
  return (
    <Stack gap={12}>
      <NewHeading title="Restaurant anlegen" onBack={() => dispatch({ type: 'stopCreating' })} />
      <RestaurantFormFields
        form={form}
        focus="name"
        nameRef={create.nameField}
        nameAction={web.nameButton}
        onNameSearch={web.searchName}
        openLabel="Auswählen"
        onOpenExisting={(chosen) => onChoose({ kind: 'restaurant', restaurant: chosen })}
      />
      <CreateRepeat create={create} />
      {web.windows}
    </Stack>
  );
}

function NewActivity({ state, dispatch, create, onChoose }: CreateBodyProps) {
  const form = create.activityForm;
  const web = usePlaceWebFill({
    kind: 'activity',
    name: form.name,
    hasPhoto: false,
    onApply: form.applyWeb,
    onLink: form.changeLink,
    testID: 'activity-web',
  });
  return (
    <Stack gap={12}>
      <NewHeading title="Aktivität anlegen" onBack={() => dispatch({ type: 'stopCreating' })} />
      <ActivityFormFields
        form={form}
        autoFocus
        nameRef={create.nameField}
        nameAction={web.nameButton}
        onNameSearch={web.searchName}
        openLabel="Auswählen"
        onOpenExisting={(chosen) => onChoose({ kind: 'activity', activity: chosen })}
      />
      <ZusatzField state={state} dispatch={dispatch} />
      <CreateRepeat create={create} />
      {web.windows}
    </Stack>
  );
}

/** "Anlegen und einplanen" / "Anlegen und vormerken" of the kind being created. */
export function addEntryCreateAction(
  state: AddEntryState,
  create: AddEntryCreate,
  online: Online,
): SheetAction | undefined {
  const { creating } = state;
  const label = state.later ? 'Anlegen und vormerken' : 'Anlegen und einplanen';
  if (creating === 'recipe' || creating === 'collection') {
    return {
      label,
      icon: 'check',
      disabled: online.disabled,
      hint: online.hint,
      testID: `add-entry-new-${creating}-save`,
      onPress: () => create.saveNewRecipe(creating),
    };
  }
  if (creating === 'restaurant') {
    const { restaurantForm } = create;
    return {
      label,
      icon: 'check',
      disabled: online.disabled || !!restaurantForm.duplicate || restaurantForm.saving,
      hint:
        online.hint ??
        (restaurantForm.duplicate ? `Gibt es schon: ${restaurantForm.duplicate.name}` : undefined),
      testID: 'add-entry-new-restaurant-save',
      onPress: () => void create.saveNewRestaurant(),
    };
  }
  if (creating === 'activity') {
    const { activityForm } = create;
    return {
      label,
      icon: 'check',
      disabled: online.disabled || !!activityForm.duplicate || activityForm.saving,
      hint:
        online.hint ??
        (activityForm.duplicate ? `Gibt es schon: ${activityForm.duplicate.name}` : undefined),
      testID: 'add-entry-new-activity-save',
      onPress: () => void create.saveNewActivity(),
    };
  }
  return undefined;
}
