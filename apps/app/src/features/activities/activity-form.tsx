import {
  createActivity,
  useActivityKindsById,
  readActivityMapsLink,
  removeActivityPhoto,
  resolveActivityShortLink,
  setActivityPhoto,
  updateActivity,
  useActivities,
  type ActivityDraft,
  type ActivityLinkReading,
  type ActivityPlace,
} from '@housekeeping/api';
import {
  activityIconOf,
  activityImageContext,
  findDuplicateActivity,
  normalizeWebsite,
  type Activity,
  type ActivityIcon,
  type DraftCreate,
  type GeoPoint,
  type Id,
  type PlaceValues,
} from '@housekeeping/core';
import {
  Button,
  Icon,
  Notice,
  Row,
  Sheet,
  Stack,
  SwitchRow,
  Text,
  TextField,
} from '@housekeeping/ui';
import { useState, type ComponentRef, type ReactNode, type Ref } from 'react';
import type { TextInput } from 'react-native';

import { DraftProblems } from '@/features/ai-agent/draft-problems';
import {
  ChangeProposalNotice,
  PROPOSAL_TITLE,
  type ChangeProposal,
} from '@/features/shell/change-proposal';
import { discardFirst } from '@/features/shell/confirm-dialog';
import { createUnlessKnown } from '@/features/shell/known-entries';
import { useOnlineOnly } from '@/features/shell/offline';
import { PlaceField } from '@/features/shell/place-field';
import {
  PhotoChoiceField,
  savePhotoChoice as savePhoto,
  usePhotoChoice,
  type PhotoChoice,
} from '@/features/shell/own-photo';

import { ActivityIconField, ActivityKindField } from './activity-kind-field';
import { ActivitySportField } from './activity-sport-field';
import { ACTIVITY_ICON } from './activity-photo';
import { errorMessage, FAILED_MESSAGE } from '@/features/shell/error-message';
import { usePlaceWebFill, type WebPlace } from '@/features/web-search/place-web-fill';
import type { WebTake } from '@/features/web-search/web-search-panel';

/** activities_name_length. */
const ACTIVITY_NAME_MAX_LENGTH = 120;

export interface ActivityFormValues {
  draft: ActivityDraft;
  photo: PhotoChoice;
}

const message = (error: unknown) => errorMessage(error, FAILED_MESSAGE);

/**
 * State of the activity form (create and edit). The fields render with `ActivityFormFields`; the
 * save button lives with whoever shows the form (its own sheet or the plan's add sheet).
 */
export function useActivityForm(activity?: Activity, initialName = '') {
  const activities = useActivities();
  const kindsById = useActivityKindsById();
  const [name, setNameValue] = useState(activity?.name ?? initialName);
  const [nameError, setNameError] = useState<string | undefined>();
  const [description, setDescription] = useState(activity?.description ?? '');
  const [link, setLink] = useState(activity?.mapsUrl ?? '');
  const [reading, setReading] = useState<ActivityLinkReading | undefined>();
  const [linkError, setLinkError] = useState<string | undefined>();
  const [placeName, setPlaceName] = useState(activity?.placeName ?? '');
  // The place name the current link filled in: it goes again when the link goes.
  const [linkPlaceName, setLinkPlaceName] = useState<string | undefined>();
  const [address, setAddress] = useState(activity?.address ?? '');
  const [location, setLocation] = useState<GeoPoint | undefined>(activity?.location);
  const [mapsUrl, setMapsUrl] = useState<string | undefined>(activity?.mapsUrl);
  const [website, setWebsiteValue] = useState(activity?.websiteUrl ?? '');
  const [websiteError, setWebsiteError] = useState<string | undefined>();
  // Spec 0041: "Art", "Symbol" and "Merken" (on for a new activity, REQ-004).
  const [kindId, setKindId] = useState<Id | undefined>(activity?.kindId);
  // Spec 0130, REQ-006: with at least one Sportart the activity counts as sport.
  const [sportKeys, setSportKeys] = useState<string[]>(activity?.sportKeys ?? []);
  const [icon, setIcon] = useState<ActivityIcon | undefined>(activity?.icon);
  const [remembered, setRemembered] = useState(activity?.remembered ?? true);
  const photoChoice = usePhotoChoice(activity?.photoPath);
  const { photo } = photoChoice;
  const [saving, setSaving] = useState(false);
  // Spec 0171, REQ-005 (TF-12): the activity this form just created is not its own duplicate
  // while the window goes.
  const [storedId, setStoredId] = useState<Id>();

  const duplicate = findDuplicateActivity(
    name,
    activities.filter((candidate) => candidate.id !== activity?.id && candidate.id !== storedId),
  );

  const setWebsite = (value: string) => {
    setWebsiteValue(value);
    setWebsiteError(undefined);
  };

  const setName = (value: string) => {
    setNameValue(value);
    setNameError(undefined);
  };

  const changeLink = (text: string) => {
    setLink(text);
    const filled = linkPlaceName !== undefined && placeName === linkPlaceName;
    const forgetPlace = () => {
      setLocation(undefined);
      setMapsUrl(undefined);
      setLinkPlaceName(undefined);
      if (filled) setPlaceName('');
    };
    if (!text.trim()) {
      setReading(undefined);
      setLinkError(undefined);
      forgetPlace();
      return;
    }
    const next = readActivityMapsLink(text);
    if (next.status === 'invalid') {
      setReading(undefined);
      setLinkError('Das ist kein Karten-Link');
      forgetPlace();
      return;
    }
    setLinkError(undefined);
    setReading(next);
    if (next.status === 'short') {
      forgetPlace();
      return;
    }
    // AC-006: the link gives the place; the activity's name stays free.
    setLocation(next.place.location);
    setMapsUrl(next.place.mapsUrl);
    if (next.place.placeName) {
      setPlaceName(next.place.placeName);
      setLinkPlaceName(next.place.placeName);
    } else {
      setLinkPlaceName(undefined);
      if (filled) setPlaceName('');
    }
  };

  /**
   * Checks the form and resolves a short map link (online). Returns what to save, or undefined
   * after showing the problem at its field ("Name fehlt", AC-007 and AC-023).
   */
  const submit = async (): Promise<ActivityFormValues | undefined> => {
    if (!name.trim()) {
      setNameError('Name fehlt');
      return undefined;
    }
    const checkedWebsite = normalizeWebsite(website);
    if ('problem' in checkedWebsite) {
      setWebsiteError(checkedWebsite.problem);
      return undefined;
    }
    if (duplicate || saving) return undefined;
    let place: ActivityPlace = {
      placeName: placeName.trim() || undefined,
      address: address.trim() || undefined,
      location,
      mapsUrl,
    };
    if (reading?.status === 'short') {
      setSaving(true);
      try {
        const resolved = await resolveActivityShortLink(reading.url);
        place = {
          placeName: place.placeName ?? resolved.placeName,
          address: place.address ?? resolved.address,
          location: resolved.location,
          mapsUrl: resolved.mapsUrl,
        };
      } catch (error) {
        setLinkError(message(error));
        return undefined;
      } finally {
        setSaving(false);
      }
    }
    return {
      draft: {
        name: name.trim(),
        description: description.trim() || undefined,
        websiteUrl: checkedWebsite.url,
        kindId,
        sportKeys,
        icon,
        remembered,
        ...place,
      },
      photo,
    };
  };

  // Spec 0049: what the form shows now, for the Änderungsansicht, and the place found on the web.
  const webValues = (): PlaceValues => ({
    name,
    placeName,
    address,
    kind: kindId ? (kindsById[kindId]?.name ?? '') : '',
    description,
    websiteUrl: website,
    mapsUrl: mapsUrl ?? '',
  });
  const applyWeb = (web: WebPlace) => {
    const { values } = web;
    if (values.name) setName(values.name);
    if (values.placeName) setPlaceName(values.placeName);
    if (values.address) setAddress(values.address);
    if (values.description) setDescription(values.description);
    if (values.websiteUrl) setWebsite(values.websiteUrl);
    if (values.kind) {
      const kind = Object.values(kindsById).find((candidate) => candidate.name === values.kind);
      if (kind) setKindId(kind.id);
    }
    if (values.mapsUrl) {
      setLink(values.mapsUrl);
      setReading(undefined);
      setLinkError(undefined);
      setLinkPlaceName(undefined);
      setMapsUrl(values.mapsUrl);
      setLocation(web.location);
    }
    if (web.photo) photoChoice.takePhoto(web.photo);
  };

  // Typed, chosen or taken over from the web: closing asks first (`discardFirst`).
  const entered = JSON.stringify([
    name,
    description,
    link,
    placeName,
    address,
    website,
    kindId,
    sportKeys,
    icon,
    remembered,
  ]);
  const [opened] = useState(entered);

  return {
    activity,
    dirty: entered !== opened || photo.kind !== 'keep',
    webValues,
    applyWeb,
    name,
    setName,
    nameError,
    /** Shows an error a command threw ("Gibt es schon: …") at the name field. */
    fail: (error: unknown) => setNameError(message(error)),
    description,
    setDescription,
    link,
    changeLink,
    reading,
    linkError,
    placeName,
    setPlaceName,
    address,
    setAddress,
    location,
    website,
    setWebsite,
    websiteError,
    kindId,
    setKindId,
    sportKeys,
    setSportKeys,
    icon,
    setIcon,
    remembered,
    setRemembered,
    photoChoice,
    photo,
    saving,
    duplicate,
    submit,
    stored: setStoredId,
  };
}

export type ActivityForm = ReturnType<typeof useActivityForm>;

/** Saves the photo choice after the activity exists (a new one right after it was created). */
export function savePhotoChoice(activityId: Id, choice: PhotoChoice): void {
  savePhoto(
    choice,
    (blob) => setActivityPhoto(activityId, blob),
    () => removeActivityPhoto(activityId),
  );
}

/** Name, description, photo and place of an activity (AC-006 to AC-008). */
export function ActivityFormFields(props: {
  form: ActivityForm;
  /** The existing activity of the same name: open it (or choose it) instead of a second one. */
  onOpenExisting: (activity: Activity) => void;
  openLabel?: string;
  autoFocus?: boolean;
  /** For a tap that shows the form and puts the cursor into "Name" (`focusAfterChange`). */
  nameRef?: Ref<ComponentRef<typeof TextInput>>;
  /** Right in the field "Name": "Im Web suchen" of a new one (spec 0055, REQ-010). */
  nameAction?: ReactNode;
  /** Return in "Name" searches like the magnifier instead of saving (review 0004, N-04). */
  onNameSearch?: () => void;
}) {
  const { form } = props;
  const kindsById = useActivityKindsById();
  const kindIcon = activityIconOf({ kindId: form.kindId }, kindsById);
  const place = form.reading?.status === 'place' ? form.reading.place : undefined;
  const confirmation = place
    ? [
        place.placeName ? `Ort aus dem Link: ${place.placeName}` : 'Ort aus dem Link',
        place.location ? 'Koordinaten übernommen' : undefined,
      ]
        .filter(Boolean)
        .join(' · ')
    : undefined;
  return (
    <Stack gap={16}>
      <Stack gap={8}>
        <TextField
          label="Name"
          value={form.name}
          onChangeText={form.setName}
          placeholder="z. B. Eislaufen"
          maxLength={ACTIVITY_NAME_MAX_LENGTH}
          autoFocus={props.autoFocus}
          inputRef={props.nameRef}
          error={form.nameError}
          right={props.nameAction}
          onSubmitEditing={props.onNameSearch}
          returnKeyType={props.onNameSearch ? 'search' : undefined}
          submitsWindow={props.onNameSearch ? false : undefined}
          testID="activity-name"
        />
        {form.duplicate ? (
          <Notice
            testID="activity-duplicate"
            text={`Gibt es schon: ${form.duplicate.name}`}
            action={
              <Button
                label={props.openLabel ?? 'Öffnen'}
                variant="link"
                size="sm"
                onPress={() => {
                  if (form.duplicate) props.onOpenExisting(form.duplicate);
                }}
                testID="activity-duplicate-open"
              />
            }
          />
        ) : null}
      </Stack>
      <ActivityKindField kindId={form.kindId} onChange={form.setKindId} />
      <ActivitySportField sportKeys={form.sportKeys} onChange={form.setSportKeys} />
      <ActivityIconField
        icon={form.icon}
        fallback={kindIcon}
        fromKind={form.kindId !== undefined && kindsById[form.kindId] !== undefined}
        onChange={form.setIcon}
      />
      <SwitchRow
        label="Merken"
        description="Steht in der Liste unter „Gemerkt“. Aus für Einmaliges – im Kalender steht es trotzdem."
        value={form.remembered}
        onValueChange={form.setRemembered}
        testID="activity-remembered"
      />
      <TextField
        label="Beschreibung"
        value={form.description}
        onChangeText={form.setDescription}
        placeholder="z. B. Schlittschuhe gibt es vor Ort zum Ausleihen"
        multiline
        testID="activity-description-input"
      />
      <PhotoChoiceField
        state={form.photoChoice}
        placeholderIcon={form.icon ?? (form.kindId ? kindIcon : ACTIVITY_ICON)}
        name={form.name.trim()}
        aiContext={activityImageContext(
          { name: form.name, placeName: form.placeName, description: form.description },
          form.kindId ? kindsById[form.kindId]?.name : undefined,
        )}
        testPrefix="activity"
      />
      {/* The place field of restaurants, activities and stores (spec 0042, REQ-001): the
          activity's place name ("Eisstadion …") also labels "Route". */}
      <PlaceField
        title="Ort (optional)"
        testPrefix="activity"
        placeName={{
          value: form.placeName,
          onChange: form.setPlaceName,
          placeholder: 'z. B. Eisstadion Wedding',
        }}
        link={form.link}
        onLinkChange={form.changeLink}
        linkError={form.linkError}
        linkHint={
          form.reading ? undefined : 'In Google Maps auf „Teilen“ tippen und den Link kopieren.'
        }
        address={{ value: form.address, onChange: form.setAddress }}
        onWebsite={form.setWebsite}
        linkStatus={
          <>
            {confirmation ? (
              <Row gap={6}>
                <Icon name="circle-check" size={16} color="success" />
                <Text
                  variant="small"
                  color="success"
                  testID="activity-link-ok"
                  style={{ flexShrink: 1 }}
                >
                  {confirmation}
                </Text>
              </Row>
            ) : null}
            {form.reading?.status === 'short' && !form.linkError ? (
              <Row gap={6}>
                <Icon name="info" size={16} color="muted" />
                <Text
                  variant="small"
                  color="muted"
                  testID="activity-link-short"
                  style={{ flexShrink: 1 }}
                >
                  Kurzlink erkannt – Ort wird beim Speichern abgerufen
                </Text>
              </Row>
            ) : null}
          </>
        }
      />
      <TextField
        label="Webseite"
        value={form.website}
        onChangeText={form.setWebsite}
        placeholder="z. B. eisstadion-koeln.de"
        keyboardType="url"
        error={form.websiteError}
        testID="activity-website"
      />
    </Stack>
  );
}

/** "Aktivität anlegen" / "Aktivität bearbeiten" as its own sheet (collection and detail). */
export function ActivityFormSheet(props: {
  /** Edit this activity; without it the sheet creates one. */
  activity?: Activity;
  /** "Im Web suchen" of an empty search: the name, searched at once (spec 0076, REQ-007). */
  webSearch?: string;
  /** A hit of the web search chosen in the AI Agent: fills the form (spec 0069, REQ-005). */
  taken?: WebTake;
  /** Spec 0127, REQ-005: an agent's draft, "Vorschlag prüfen": name, address and description. */
  seed?: { create: DraftCreate; problems: readonly string[] };
  onClose: () => void;
  /** Called with the activity's id after saving. */
  onSaved?: (activityId: Id) => void;
  /** "Anlegen und einplanen" below a new one (spec 0237, REQ-005), instead of `onSaved`. */
  onPlan?: (activity: { id: Id; name: string }) => void;
  onOpenExisting: (activityId: Id) => void;
  /**
   * Spec 0128, REQ-003: a change of the AI Agent; `activity` is the stored one with its values put
   * in, saved as an edit.
   */
  proposal?: ChangeProposal;
}) {
  const online = useOnlineOnly();
  const form = useActivityForm(props.activity, props.webSearch);
  const editing = props.activity;
  // Spec 0127, AC-021: the draft's values once, as "Neu" of "Hinzufügen" does (spec 0123).
  const [prefilled, setPrefilled] = useState(false);
  const draft = props.seed?.create;
  if (draft && !prefilled) {
    setPrefilled(true);
    form.setName(draft.name);
    if (draft.address) form.setAddress(draft.address);
    if (draft.description) form.setDescription(draft.description);
  }

  const save = async (plan = false) => {
    if (online.disabled) return;
    const values = await form.submit();
    if (!values) return;
    if (editing) {
      store(values);
      return;
    }
    // Spec 0076, REQ-008.
    createUnlessKnown({
      kind: 'activity',
      name: values.draft.name,
      websiteUrl: values.draft.websiteUrl,
      onCreate: () => store(values, plan),
      onOpen: (id) => {
        props.onClose();
        props.onOpenExisting(id);
      },
    });
  };
  const store = (values: ActivityFormValues, plan = false) => {
    let id: Id;
    try {
      if (editing) {
        // Every field is sent, so a cleared field (e.g. the whole place) is cleared.
        updateActivity(editing.id, {
          name: values.draft.name,
          description: values.draft.description,
          placeName: values.draft.placeName,
          address: values.draft.address,
          location: values.draft.location,
          mapsUrl: values.draft.mapsUrl,
          websiteUrl: values.draft.websiteUrl,
          kindId: values.draft.kindId,
          sportKeys: values.draft.sportKeys,
          icon: values.draft.icon,
          remembered: values.draft.remembered,
        });
        id = editing.id;
      } else {
        id = createActivity(values.draft);
      }
    } catch (error) {
      form.fail(error);
      return;
    }
    form.stored(id);
    props.onClose();
    // Review 0004, N-09: the toast says what happened, like the window's "Anlegen". Before
    // onSaved: the Übersicht says it with "Öffnen" instead (spec 0076, REQ-001).
    props.proposal?.onSaved();
    if (plan) props.onPlan?.({ id, name: values.draft.name });
    else props.onSaved?.(id);
    savePhotoChoice(id, values.photo);
  };

  // Spec 0049: a new one is filled at once, an existing one shows its changes first.
  const web = usePlaceWebFill({
    kind: 'activity',
    name: form.name,
    ...(editing ? { current: form.webValues() } : {}),
    hasPhoto: editing?.photoPath !== undefined,
    onApply: form.applyWeb,
    onLink: form.changeLink,
    searchNow: props.webSearch !== undefined,
    taken: props.taken,
    testID: 'activity-web',
  });
  const saveDisabled = online.disabled || !!form.duplicate || form.saving;
  const saveHint =
    online.hint ?? (form.duplicate ? `Gibt es schon: ${form.duplicate.name}` : undefined);
  return (
    <Sheet
      visible
      // Spec 0127: an agent's draft closes without asking; the card keeps it.
      onClose={() => (props.seed ? props.onClose() : discardFirst(form.dirty, props.onClose))}
      title={
        props.proposal || props.seed
          ? PROPOSAL_TITLE
          : editing
            ? 'Aktivität bearbeiten'
            : 'Aktivität anlegen'
      }
      testID="activity-sheet"
      size="m"
      actions={{
        primary: {
          // Spec 0062, REQ-006: a new one is created with "Anlegen" in the window's head.
          label: editing ? 'Speichern' : 'Anlegen',
          icon: 'check',
          disabled: saveDisabled,
          hint: saveHint,
          onPress: () => void save(),
          testID: 'activity-save',
        },
      }}
    >
      <Stack gap={16}>
        {props.seed ? (
          <DraftProblems lines={props.seed.problems} testID="activity-draft-problems" />
        ) : null}
        {props.proposal ? (
          <ChangeProposalNotice proposal={props.proposal} testID="activity-proposal" />
        ) : null}
        {online.hint ? (
          <Text variant="small" color="warn">
            {online.hint}
          </Text>
        ) : null}
        {/* Spec 0055, REQ-010: a new one searches from the name; an existing one keeps the link. */}
        {editing ? web.link : null}
        <ActivityFormFields
          form={form}
          // Only a new one starts typing; an existing one opens calm, without the keyboard coming
          // up while the window slides in (Nachklick 27.11., Ruckeln).
          autoFocus={
            !editing &&
            props.webSearch === undefined &&
            props.taken === undefined &&
            props.seed === undefined
          }
          {...(editing ? {} : { nameAction: web.nameButton, onNameSearch: web.searchName })}
          onOpenExisting={(existing) => {
            props.onClose();
            props.onOpenExisting(existing.id);
          }}
        />
        {!editing && props.onPlan ? (
          <Button
            label="Anlegen und einplanen"
            icon="calendar-days"
            variant="secondary"
            full
            disabled={saveDisabled}
            hint={saveHint}
            onPress={() => void save(true)}
            testID="activity-save-and-plan"
          />
        ) : null}
        {web.windows}
      </Stack>
    </Sheet>
  );
}
