import { createRestaurant, updateRestaurant } from '@housekeeping/api';
import type { DraftCreate, Id, Restaurant } from '@housekeeping/core';
import { Sheet, Stack, Text, toast } from '@housekeeping/ui';
import { useState, type ReactNode } from 'react';

import { DraftProblems } from '@/features/ai-agent/draft-problems';
import {
  ChangeProposalNotice,
  PROPOSAL_TITLE,
  type ChangeProposal,
} from '@/features/shell/change-proposal';
import { discardFirst } from '@/features/shell/confirm-dialog';
import { createUnlessKnown } from '@/features/shell/known-entries';
import { useOnlineOnly } from '@/features/shell/offline';
import { usePlaceWebFill } from '@/features/web-search/place-web-fill';
import type { WebTake } from '@/features/web-search/web-search-panel';

import {
  RestaurantFormFields,
  saveRestaurantPhoto,
  useRestaurantForm,
  type RestaurantForm,
  type RestaurantFormFocus,
} from './restaurant-form';

export interface AddRestaurantSheetProps {
  onClose: () => void;
  /** Called with the new restaurant's id after saving. */
  onCreated: (restaurantId: Id) => void;
  /** Opens an existing restaurant instead of saving a duplicate (AC-009). */
  onOpenExisting: (restaurantId: Id) => void;
  /** Text shared or pasted before the sheet opened (share target, AC-008). */
  initialText?: string;
  /** Name to use when the shared text holds no usable map link. */
  initialName?: string;
  /** Which field gets the keyboard first. */
  focus?: 'link' | 'name';
  /** "Im Web suchen" of an empty search: searches `initialName` at once (spec 0076, REQ-007). */
  searchNow?: boolean;
  /** A hit of the web search chosen in the AI Agent: fills the form (spec 0069, REQ-005). */
  taken?: WebTake;
  /** Spec 0127, REQ-005: an agent's draft, "Vorschlag prüfen": name, address and Küche. */
  seed?: { create: DraftCreate; problems: readonly string[] };
}

/**
 * "Restaurant anlegen": a map link at the top fills the form; only the name is required.
 * Mount it fresh for every opening so the initial text is read again.
 */
export function AddRestaurantSheet(props: AddRestaurantSheetProps) {
  const online = useOnlineOnly();
  const form = useRestaurantForm(props.initialText, props.initialName);
  // Spec 0127, AC-021: the draft's values once, as "Neu" of "Hinzufügen" does (spec 0123).
  const [prefilled, setPrefilled] = useState(false);
  const draft = props.seed?.create;
  if (draft && !prefilled) {
    setPrefilled(true);
    form.setName(draft.name);
    if (draft.address) form.setAddress(draft.address);
    if (draft.cuisine) form.setCuisine(draft.cuisine);
  }

  const save = async () => {
    if (online.disabled) return;
    const draft = await form.submit();
    if (!draft) return;
    const create = () => {
      try {
        const id = createRestaurant(draft);
        props.onClose();
        // Review 0004, N-09: a new one is "angelegt", like the window and its button say. Before
        // onCreated: the Übersicht says it with "Öffnen" instead (spec 0076, REQ-001).
        toast.show({ message: 'Restaurant angelegt' });
        props.onCreated(id);
        saveRestaurantPhoto(id, form.photo);
      } catch (caught) {
        form.fail(caught);
      }
    };
    // Spec 0076, REQ-008.
    createUnlessKnown({
      kind: 'restaurant',
      name: draft.name,
      websiteUrl: draft.websiteUrl,
      onCreate: create,
      onOpen: (id) => {
        props.onClose();
        props.onOpenExisting(id);
      },
    });
  };

  return (
    <RestaurantFormSheet
      title={props.seed ? 'Vorschlag prüfen' : 'Restaurant anlegen'}
      problems={props.seed?.problems}
      seeded={props.seed !== undefined}
      form={form}
      focus={props.focus}
      searchNow={props.searchNow}
      taken={props.taken}
      onSave={() => void save()}
      onClose={props.onClose}
      onOpenExisting={props.onOpenExisting}
    />
  );
}

/**
 * "Restaurant bearbeiten" (spec 0024, REQ-001): the form of "Restaurant anlegen", prefilled.
 * "Speichern" sends every field (a cleared one is cleared, an emptied map link takes the
 * coordinates with it) → "Restaurant gespeichert"; ✕ asks before it discards. "Notiz hinzufügen"
 * opens it with the keyboard in "Notiz" (REQ-002).
 */
export function EditRestaurantSheet(props: {
  restaurant: Restaurant;
  focus?: RestaurantFormFocus;
  onClose: () => void;
  onOpenExisting: (restaurantId: Id) => void;
  /**
   * Spec 0128, REQ-003: a change of the AI Agent; `restaurant` is the stored one with its values
   * put in, saved as an edit.
   */
  proposal?: ChangeProposal;
}) {
  const online = useOnlineOnly();
  const form = useRestaurantForm(undefined, undefined, props.restaurant);
  const { restaurant } = props;

  const save = async () => {
    if (online.disabled) return;
    const draft = await form.submit();
    if (!draft) return;
    try {
      updateRestaurant(restaurant.id, {
        name: draft.name,
        address: draft.address,
        location: draft.location,
        mapsUrl: draft.mapsUrl,
        cuisine: draft.cuisine,
        priceLevel: draft.priceLevel,
        tags: draft.tags,
        websiteUrl: draft.websiteUrl,
        notes: draft.notes,
      });
    } catch (caught) {
      form.fail(caught);
      return;
    }
    props.onClose();
    saveRestaurantPhoto(restaurant.id, form.photo);
    toast.show({ message: 'Restaurant gespeichert' });
    props.proposal?.onSaved();
  };

  return (
    <RestaurantFormSheet
      title={props.proposal ? PROPOSAL_TITLE : 'Restaurant bearbeiten'}
      notice={
        props.proposal ? (
          <ChangeProposalNotice proposal={props.proposal} testID="restaurant-proposal" />
        ) : undefined
      }
      form={form}
      focus={props.focus}
      onSave={() => void save()}
      onClose={props.onClose}
      onOpenExisting={props.onOpenExisting}
      testID="restaurant-edit-sheet"
    />
  );
}

function RestaurantFormSheet(props: {
  title: string;
  problems?: readonly string[] | undefined;
  /** Spec 0127: an agent's draft closes without asking; the card keeps it. */
  seeded?: boolean;
  form: RestaurantForm;
  focus?: RestaurantFormFocus;
  searchNow?: boolean;
  taken?: WebTake;
  onSave: () => void;
  onClose: () => void;
  onOpenExisting: (restaurantId: Id) => void;
  testID?: string;
  notice?: ReactNode;
}) {
  const online = useOnlineOnly();
  const { form } = props;
  // Spec 0049: a new one is filled at once, an existing one shows its changes first.
  const web = usePlaceWebFill({
    kind: 'restaurant',
    name: form.name,
    ...(form.restaurant ? { current: form.webValues() } : {}),
    hasPhoto: form.restaurant?.photoPath !== undefined,
    onApply: form.applyWeb,
    onLink: form.changeLink,
    searchNow: props.searchNow,
    taken: props.taken,
    testID: 'restaurant-web',
  });
  return (
    <Sheet
      visible
      onClose={() => (props.seeded ? props.onClose() : discardFirst(form.dirty, props.onClose))}
      title={props.title}
      testID={props.testID ?? 'restaurant-sheet'}
      size="m"
      actions={{
        primary: {
          // Spec 0062, REQ-006: a new one is created with "Anlegen" in the window's head.
          label: form.restaurant ? 'Speichern' : 'Anlegen',
          icon: 'check',
          disabled: online.disabled || !!form.duplicate || form.saving,
          hint:
            online.hint ?? (form.duplicate ? `Gibt es schon: ${form.duplicate.name}` : undefined),
          onPress: props.onSave,
          testID: 'restaurant-save',
        },
      }}
    >
      <Stack gap={16}>
        {props.notice}
        {props.problems ? (
          <DraftProblems lines={props.problems} testID="restaurant-draft-problems" />
        ) : null}
        {online.hint ? (
          <Text variant="small" color="warn">
            {online.hint}
          </Text>
        ) : null}
        {/* Spec 0055, REQ-010: a new one searches from the name; an existing one keeps the link. */}
        {form.restaurant ? web.link : null}
        <RestaurantFormFields
          form={form}
          {...(form.restaurant ? {} : { nameAction: web.nameButton, onNameSearch: web.searchName })}
          focus={props.focus}
          onOpenExisting={(existing) => {
            props.onClose();
            props.onOpenExisting(existing.id);
          }}
        />
        {web.windows}
      </Stack>
    </Sheet>
  );
}
