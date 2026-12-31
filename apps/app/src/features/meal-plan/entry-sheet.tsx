import {
  movePlanEntry,
  NOTE_MAX_LENGTH,
  removePlanEntry,
  removeWithTrainings,
  repeatPlanEntry,
  saveEntry,
  setVisitComment,
  snapshot,
  updatePlanEntry,
  useActivitiesById,
  useActivityKindsById,
  useCurrentMember,
  useHousehold,
  useMembers,
  usePlanEntries,
  useRecipesById,
  useRestaurantsById,
  useShoppingItems,
  useToday,
  useWorkoutsAtEntry,
  WRITE_REJECTED_MESSAGE,
  type EntryFields,
  type Workout,
} from '@housekeeping/api';
import {
  datedOriginLabel,
  shownActivityIcon,
  untilHint,
  defaultRepeat,
  repeatRule,
  type RepeatDraft,
  showsRoute,
  slotForTime,
  canMarkNotDone,
  canPutRecipeOnList,
  changedEntryFields,
  entryConflicts,
  followEntryDraft,
  checkComment,
  checkEntryNote,
  checkEntryNotes,
  MAX_ENTRY_NOTES,
  checkEntryText,
  entryListShare,
  formatShortDate,
  isSelectableMoveDay,
  MAX_ENTRY_TEXT,
  monthPickerStart,
  moveBounds,
  offersReminder,
  planEntryCalendarEvent,
  calendarSlotIndex,
  planEntryPhoto,
  reminderAfterStart,
  startOfWeek,
  storedVariants,
  TIME_FIELD_WORDS,
  variantRows,
  weekDates,
  weekdayShort,
  type DropTarget,
  type EntryDraft,
  type Id,
  type ISODate,
  type MealPlanEntry,
  type Recipe,
  type TimeOfDay,
  lostStarsText,
  leftoversGoingWith,
  leftoversGoText,
  canRateVisit,
  isPastVisit,
  notThereHint,
  VISIT_COMMENT_MAX,
} from '@housekeeping/core';
import {
  afterSheetLeaves,
  Button,
  Chip,
  ChoiceChips,
  Row,
  Sheet,
  Stack,
  SwitchRow,
  Text,
  TextField,
  TimeField,
  toast,
  Unfold,
} from '@housekeeping/ui';
import { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';

import { AddToCalendar, appLink } from '@/features/calendar/add-to-calendar';
import { useMoveEntry } from '@/features/calendar/move-entry';
import { PlanDateCalendar } from '@/lib/plan-date-calendar';
import { useOpenActivity } from '@/features/activities/navigation';
import {
  EntryFilesButton,
  EntryFilesList,
  EntryFilesProblem,
  useEntryFiles,
  type EntryFilesProps,
} from '@/features/documents/entry-files-section';
import { ingredientCountLabel } from '@/features/recipes/ingredient-group-tree';
import { useOpenRecipe } from '@/features/recipes/navigation';
import { useOpenRestaurant } from '@/features/restaurants/navigation';
import { RouteSheet, type RouteTarget } from '@/features/restaurants/route-sheet';
import {
  ChangeProposalNotice,
  PROPOSAL_TITLE,
  type ChangeProposal,
} from '@/features/shell/change-proposal';
import { discardFirst } from '@/features/shell/confirm-dialog';
import { undoAction, useOnlineOnly } from '@/features/shell/offline';
import { VisitStars } from '@/features/shell/visit-stars';
import { PantryCheckSheet } from '@/features/shopping/pantry-check-sheet';
import { RepeatFields } from '@/features/activities/series-fields';
import { EntryTrainingSection } from '@/features/sport/entry-trainings';
import { TRAININGS_KEPT, useConfirmTerminRemoval } from '@/features/sport/termin-removal';

import { EntryPhoto } from './entry-photo';
import { ENTRY_EXAMPLES, entryTitle } from './labels';
import { EaterPicker, PortionFields, usePortions } from './plan-fields';
import { ReminderBlock, useReminderForm } from './reminder-block';
import { entryReminderLabels, ReminderBell } from './reminder-bell';
import { errorMessage, FAILED_MESSAGE } from '@/features/shell/error-message';

import { AddEntrySheet } from './add-entry-sheet';

function Label(props: { children: string }) {
  return (
    <Text variant="smallStrong" style={{ marginBottom: 6 }}>
      {props.children}
    </Text>
  );
}

/** The names of the fields in "Nicht gespeichert: Was gibt es?" (REQ-009). */
const FIELD_NAMES = {
  text: 'Was gibt es?',
  note: 'Zusatz',
  notes: 'Notiz',
  comment: 'Kommentar',
} as const;
type TypedField = keyof typeof FIELD_NAMES;

/** The fields of the window for an entry, as it opens (AC-049) or as a proposal seeds it. */
function draftOf(entry: MealPlanEntry | undefined, recipe: Recipe | undefined): EntryDraft {
  return {
    text: entry?.text ?? '',
    note: entry?.note ?? '',
    notes: entry?.notes ?? '',
    startsAt: entry?.startsAt,
    endsAt: entry?.endsAt,
    eaterIds: entry?.eaterIds ?? [],
    guests: entry?.guests ?? 0,
    portions: entry?.portions ?? 0,
    variants:
      recipe?.kind === 'recipe'
        ? variantRows(recipe, entry?.variants ?? [], entry?.portions ?? 0)
        : [],
    reminderText: entry?.reminder?.text ?? '',
  };
}

/** Whether the recipe, restaurant or activity an entry stands for is gone from the cache. */
function targetGone(
  entry: MealPlanEntry,
  recipesById: Record<Id, unknown>,
  restaurantsById: Record<Id, unknown>,
  activitiesById: Record<Id, unknown>,
): boolean {
  if (entry.kind === 'restaurant')
    return !entry.restaurantId || !restaurantsById[entry.restaurantId];
  if (entry.kind === 'activity') return !entry.activityId || !activitiesById[entry.activityId];
  if (entry.kind === 'recipe') return !entry.recipeId || !recipesById[entry.recipeId];
  return false;
}

/** Spec 0190, REQ-004 (Z11-04): the entry was removed on another device while its window was open. */
function goneHint(title: string): string {
  return `„${title}“ wurde gelöscht. Dein Text bleibt hier, bis du das Fenster schließt.`;
}

/** Spec 0128, decision 3: day, Tageszeit and cook of a proposal wait for "Speichern". */
interface PendingPlace {
  date: ISODate | null;
  slotId: Id;
  cookId?: Id;
}

/**
 * The window of one entry in the plan (spec 0021): everything chosen when planning can be changed
 * here — "Was gibt es?", "Zusatz", "Uhrzeit (optional)" of restaurants and activities, "Wer isst
 * mit?", guests, portions and variants, day and Tageszeit, "Wer kocht?" and "Erinnern". Day,
 * Tageszeit, cook and the switch, day and time of the reminder are saved at once and the window
 * stays open (REQ-010); everything else is saved in one call when it closes, however it closes
 * (REQ-009), and the shopping list follows the portions (REQ-007). Only what was changed since
 * the window opened is sent, so a draft from a stale cache never overwrites newer server state
 * (Entscheidung 24). An invalid field keeps it open with its reason; a second ✕ closes it with
 * what is valid. Offline it only closes.
 */
export function EntrySheet(props: {
  entryId: Id;
  weekDates: ISODate[];
  onClose: () => void;
  /** "Verschieben" first: the screen reader's way to move an entry (spec 0016, platforms). */
  moveFirst?: boolean;
  /**
   * The page of its recipe, restaurant or activity stands above (spec 0106, REQ-002): the window
   * stays open, hidden at once and back at once, with what was typed.
   */
  suspended?: boolean;
  /**
   * The recipe, restaurant or activity whose page the window stands over (spec 0125, REQ-002): no
   * button opens that page again.
   */
  over?: Id;
  /**
   * Spec 0128, REQ-003: a change the AI Agent proposes – `row` is the entry with the proposed
   * values put in. "Vorschlag prüfen", "Speichern" in the head, ✕ saves nothing.
   */
  proposal?: ChangeProposal & { row: MealPlanEntry };
}) {
  const entries = usePlanEntries();
  const recipesById = useRecipesById();
  const restaurantsById = useRestaurantsById();
  const activitiesById = useActivitiesById();
  const members = useMembers();
  const me = useCurrentMember();
  const household = useHousehold();
  const items = useShoppingItems();
  const online = useOnlineOnly();
  const openRecipe = useOpenRecipe();
  const openRestaurant = useOpenRestaurant();
  const openActivity = useOpenActivity();
  const [routeOpen, setRouteOpen] = useState(false);
  // Spec 0106, REQ-003: "Auf die Liste" shows the recipe's pantry check in place of the window.
  const [toList, setToList] = useState(false);
  const [pickingDate, setPickingDate] = useState(false);
  const [confirmRemove, setConfirmRemove] = useState(false);
  const moveEntry = useMoveEntry();
  const today = useToday();
  const current = entries.find((candidate) => candidate.id === props.entryId);
  // Removed on another device while the window is open: it stays with what was typed, and
  // closing says it did not work (AC-027); a second close closes.
  const [last, setLast] = useState(current);
  if (current && current !== last) setLast(current);
  const gone = current === undefined;
  const entry = current ?? last;
  const recipe = entry?.recipeId ? recipesById[entry.recipeId] : undefined;

  // What the window opened with: closing sends only what differs from it (AC-049). Fields not
  // touched here follow the server (spec 0191, REQ-004), so it moves with them.
  const [opened, setOpened] = useState<EntryDraft>(() => draftOf(entry, recipe));
  const { proposal } = props;
  // Spec 0128, REQ-003: the fields start with the proposal, so the same diff carries it.
  const [seeded] = useState<EntryDraft>(() => (proposal ? draftOf(proposal.row, recipe) : opened));
  const [pending, setPending] = useState<PendingPlace | undefined>(() =>
    proposal
      ? { date: proposal.row.date, slotId: proposal.row.slotId, cookId: proposal.row.cookId }
      : undefined,
  );
  // The typed fields (REQ-008, REQ-013), saved on closing.
  const [text, setText] = useState(seeded.text);
  const [note, setNote] = useState(seeded.note);
  const [notes, setNotes] = useState(seeded.notes);
  const [startsAt, setStartsAt] = useState<TimeOfDay | undefined>(seeded.startsAt);
  const [endsAt, setEndsAt] = useState<TimeOfDay | undefined>(seeded.endsAt);
  // Spec 0096, REQ-004: "Duplizieren" shows "Hinzufügen" with this entry in place of the window.
  const [duplicating, setDuplicating] = useState(false);
  // Spec 0116, REQ-010 (V-31): this window leaves first, then "Hinzufügen" comes; swapped at once,
  // a copy of this one stood over it for a moment and was cut off.
  const [handingOver, setHandingOver] = useState(false);
  const startDuplicate = () => {
    setHandingOver(true);
    // Once the window has started leaving (the page drew it closed).
    requestAnimationFrame(() => afterSheetLeaves(() => setDuplicating(true)));
  };
  const [errors, setErrors] = useState<Partial<Record<TypedField, string>>>({});
  const [refused, setRefused] = useState<string>();
  const [saving, setSaving] = useState(false);
  // Spec 0238, AC-006: a series is made only once it is known which PDFs keep the entry on its day.
  const files = useEntryFiles();
  // A second ✕ after a hint closes with what is valid (REQ-009, AC-026).
  const hinted = useRef(false);
  // Spec 0119, REQ-003: a comment typed below the stars and not yet saved; closing saves it.
  const commentDraft = useRef<string | undefined>(undefined);
  const portions = usePortions(recipe?.kind === 'recipe' ? recipe : undefined, () => ({
    eaterIds: seeded.eaterIds,
    guests: seeded.guests,
    portions: seeded.portions,
    variants: seeded.variants,
  }));
  const reminder = useReminderForm({
    entryDate: entry?.date ?? today,
    slotName: household.mealSlots.find((slot) => slot.id === entry?.slotId)?.name ?? '',
    stored: entry?.reminder,
    entryId: entry?.id,
    startsAt,
  });
  // Spec 0070, AC-050: "Wiederholen" turns a planned recipe, restaurant or activity into a series.
  const [repeat, setRepeat] = useState<RepeatDraft>(() => defaultRepeat(entry?.date ?? today));
  // A late answer must not close a window opened after this one was closed.
  const open = useRef(true);
  useEffect(
    () => () => {
      open.current = false;
    },
    [],
  );
  /** The window's fields now; the reminder text as opened (it never follows, spec 0191). */
  const draftNow = (): EntryDraft => ({
    text,
    note,
    notes,
    startsAt,
    endsAt,
    ...portions.state,
    reminderText: opened.reminderText,
  });
  // Spec 0191, REQ-004 (Z11-03): someone else saved the entry meanwhile. Every field not touched
  // here shows her value; closing sends only the touched ones.
  // Spec 0224, REQ-001: not while the own save is under way. It shows at once and springs back when
  // the server refuses it; followed there, the typed text counted as saved and then sprang back too.
  const followed = useRef(current);
  const sending = useRef(false);
  useEffect(() => {
    if (sending.current || !current || current === followed.current) return;
    followed.current = current;
    const next = followEntryDraft(current.kind, opened, draftNow(), draftOf(current, recipe));
    setOpened(next.opened);
    setText(next.draft.text);
    setNote(next.draft.note);
    setNotes(next.draft.notes);
    setStartsAt(next.draft.startsAt);
    setEndsAt(next.draft.endsAt);
    const { eaterIds, guests, portions: count, variants } = next.draft;
    portions.setState({ eaterIds, guests, portions: count, variants });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only a newer entry moves the fields
  }, [current, saving]);
  // Spec 0201, REQ-016 (SA11-09): „Aktivität öffnen“ carries the activity's own symbol.
  const kindsById = useActivityKindsById();
  // Spec 0229, REQ-004: the planned ones may go with the Termin.
  const trainings = useWorkoutsAtEntry(entry);
  const confirmRemoval = useConfirmTerminRemoval();
  // Spec 0203 (Z12-04): the hint stands at the top of the window, maybe scrolled away while one
  // types further down; a toast says it once where one is. The window does not scroll up to it:
  // the field would move away under the finger.
  useEffect(() => {
    if (!gone || !last) return;
    // Spec 0218, REQ-003 (L15-03): deleted from the page of its restaurant, activity or recipe
    // standing above, the entry went with it; that page's notice says so, the window closes.
    if (props.suspended && targetGone(last, recipesById, restaurantsById, activitiesById)) {
      props.onClose();
      return;
    }
    toast.show({
      message: goneHint(entryTitle(last, recipesById, entries, restaurantsById, activitiesById)),
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, when the entry goes
  }, [gone]);
  if (!entry) return null;
  const filesProps: EntryFilesProps = { entry, files, onSending: () => setRefused(undefined) };
  const title = entryTitle(entry, recipesById, entries, restaurantsById, activitiesById);
  const activity =
    entry.kind === 'activity' && entry.activityId ? activitiesById[entry.activityId] : undefined;
  const restaurant =
    entry.kind === 'restaurant' && entry.restaurantId
      ? restaurantsById[entry.restaurantId]
      : undefined;
  // Spec 0047, REQ-004: the photo on top, only where there is one.
  const photo = planEntryPhoto(entry, { recipesById, restaurantsById, activitiesById });
  /** True for the item whose page the window stands over (spec 0125, REQ-002). */
  const ownPage = (id: Id | undefined) => id !== undefined && id === props.over;
  const timed = entry.kind === 'restaurant' || entry.kind === 'activity';
  const eats = entry.kind === 'recipe' || entry.kind === 'restaurant';
  // "Route" only with a map link (spec 0036, AC-018; before plan Decision 11: or an address).
  const routeTarget: RouteTarget | undefined = activity
    ? showsRoute(activity)
      ? {
          name: activity.name,
          address: activity.address,
          location: activity.location,
          placeName: activity.placeName,
        }
      : undefined
    : restaurant && showsRoute(restaurant)
      ? restaurant
      : undefined;

  // Spec 0079, REQ-007/REQ-008: the stars of every past time, as in "Wie war's?" and "Besuche";
  // who was not there reads why her own are missing.
  const rated = isPastVisit(entry, today);
  const notThere = rated && !canRateVisit(entry, me.id, today);

  // Spec 0017, AC-007: not for "vorgemerkt" and not for a day that has passed (household's date).
  const remindable = offersReminder(entry.date, today);
  // A passed day offers no block, but its reminder still shows: "Erinnerung vorbei" (REQ-006).
  const pastReminder = remindable
    ? undefined
    : entryReminderLabels(entry, title, household.timeZone);

  if (routeOpen && routeTarget) {
    return <RouteSheet restaurant={routeTarget} visible onClose={() => setRouteOpen(false)} />;
  }
  // With the portions and variants chosen here, as "Auf die Liste" on the recipe's page.
  // Leftovers need nothing bought (spec 0171, REQ-002).
  const listRecipe =
    recipe?.kind === 'recipe' && entry.kind === 'recipe'
      ? {
          recipeId: recipe.id,
          portions: portions.state.portions,
          variants: storedVariants(portions.state),
          // Spec 0218, REQ-001 (L15-01): the contributions belong to this entry, as from the plan.
          entryId: entry.id,
        }
      : undefined;
  const canGoOnList =
    listRecipe !== undefined &&
    recipe !== undefined &&
    canPutRecipeOnList(recipe, listRecipe.portions, listRecipe.variants);
  if (toList && listRecipe) {
    // Spec 0116, REQ-008 (V-22): the entry's window comes back once this one is out of sight;
    // swapped at once, a copy of it stood over the entry's window and was cut off.
    return (
      <PantryCheckSheet
        recipes={[listRecipe]}
        onClose={() => afterSheetLeaves(() => setToList(false))}
      />
    );
  }
  if (duplicating) {
    return (
      <AddEntrySheet
        target={{ date: entry.date, slotId: entry.slotId }}
        duplicateOf={entry}
        onClose={props.onClose}
      />
    );
  }

  /**
   * The fields changed since the window opened (AC-049; "Wer ist dabei?" and "Gäste" of an
   * activity: spec 0041, REQ-005), and the hint of each invalid one.
   */
  const collect = (): { fields: EntryFields; invalid: Partial<Record<TypedField, string>> } => {
    const fields: EntryFields = changedEntryFields(entry.kind, opened, {
      text,
      note,
      notes,
      startsAt,
      endsAt,
      ...portions.state,
      reminderText: reminder.draft.on ? reminder.draft.text : opened.reminderText,
    });
    const invalid: Partial<Record<TypedField, string>> = {};
    if (fields.text !== undefined) {
      const check = checkEntryText(fields.text);
      if (!check.ok) {
        invalid.text = check.error;
        delete fields.text;
      }
    }
    if (fields.note !== undefined) {
      const check = checkEntryNote(fields.note);
      if (!check.ok) {
        invalid.note = check.error;
        delete fields.note;
      }
    }
    if (fields.notes !== undefined) {
      const check = checkEntryNotes(fields.notes);
      if (!check.ok) {
        invalid.notes = check.error;
        delete fields.notes;
      }
    }
    if (!entry.reminder) delete fields.reminderText;
    return { fields, invalid };
  };

  /**
   * The comment draft worth saving (spec 0119, REQ-003): typed, not empty and other than the
   * saved one; an emptied draft deletes nothing (Entscheidung 3).
   */
  const pendingComment = (): { text?: string; invalid?: string } => {
    const draft = commentDraft.current;
    if (draft === undefined) return {};
    const check = checkComment(draft, VISIT_COMMENT_MAX);
    if (!check.ok) return { invalid: check.error };
    if (check.value === undefined || check.value === entry.comments?.[me.id]) return {};
    return { text: check.value };
  };

  const send = (fields: EntryFields, after: () => void) => {
    let saved: Promise<string | undefined>;
    if (gone) {
      setRefused(WRITE_REJECTED_MESSAGE);
      return;
    }
    // Spec 0191, AC-015: someone else changed one of these fields meanwhile; mine wins, said once.
    const overwrote =
      current !== undefined &&
      entryConflicts(entry.kind, opened, draftNow(), draftOf(current, recipe));
    const otherName =
      current?.updatedBy !== undefined && current.updatedBy !== me.id
        ? members.find((member) => member.id === current.updatedBy)?.name
        : undefined;
    sending.current = true;
    try {
      saved = saveEntry(entry.id, fields);
    } catch (caught) {
      sending.current = false;
      setRefused(errorMessage(caught));
      return;
    }
    setSaving(true);
    saved.then(
      (listLabel) => {
        sending.current = false;
        if (!open.current) return;
        setSaving(false);
        after();
        const hints = [
          overwrote
            ? `${otherName ?? 'Jemand'} hatte das gerade auch geändert – deine Änderung gilt`
            : undefined,
          listLabel ? `Einkaufsliste angepasst: ${listLabel}` : undefined,
        ].filter(Boolean);
        if (hints.length > 0) toast.show({ message: hints.join(' · ') });
      },
      // The entry and the list sprang back; what was typed stays (AC-027).
      () => {
        sending.current = false;
        if (!open.current) return;
        setSaving(false);
        setRefused(WRITE_REJECTED_MESSAGE);
      },
    );
  };

  /** Every way of closing saves (REQ-009): "Fertig" (`done`), ✕, Escape, swipe down, back. */
  const close = (how: 'done' | 'dismiss') => {
    // Spec 0128, decision 4: a proposal is saved only with "Speichern"; ✕ asks before a change goes.
    if (proposal && how === 'dismiss') {
      const { eaterIds, guests, portions: count, variants } = portions.state;
      const changed =
        JSON.stringify([text, note, notes, startsAt, endsAt, eaterIds, guests, count, variants]) !==
          JSON.stringify([
            seeded.text,
            seeded.note,
            seeded.notes,
            seeded.startsAt,
            seeded.endsAt,
            seeded.eaterIds,
            seeded.guests,
            seeded.portions,
            seeded.variants,
          ]) ||
        JSON.stringify(pending) !==
          JSON.stringify({
            date: proposal.row.date,
            slotId: proposal.row.slotId,
            cookId: proposal.row.cookId,
          }) ||
        commentDraft.current !== undefined;
      discardFirst(changed, props.onClose);
      return;
    }
    if (online.disabled) {
      props.onClose();
      return;
    }
    if (saving) return;
    // Spec 0190, REQ-004: removed elsewhere, nothing is left to save; the window said so.
    if (gone) {
      props.onClose();
      return;
    }
    if (repeatAs && files.sending) {
      setRefused('Die PDFs werden noch angehängt. Danach wird es eine Serie.');
      return;
    }
    const { fields, invalid } = collect();
    const comment = pendingComment();
    if (comment.invalid) invalid.comment = comment.invalid;
    const names = (Object.keys(invalid) as TypedField[]).map((field) => FIELD_NAMES[field]);
    if (names.length > 0 && !(how === 'dismiss' && hinted.current)) {
      hinted.current = true;
      setErrors(invalid);
      return;
    }
    const finish = () => {
      if (comment.text !== undefined) {
        try {
          setVisitComment(entry, comment.text);
        } catch (caught) {
          setRefused(errorMessage(caught, FAILED_MESSAGE));
          return;
        }
        commentDraft.current = undefined;
      }
      // Spec 0097, REQ-001: a chosen rhythm is saved like every field, after the others.
      if (repeatAs && !makeSeries()) return;
      props.onClose();
      if (names.length > 0) toast.show({ message: `Nicht gespeichert: ${names.join(', ')}` });
    };
    // Nothing changed: no write at all (AC-049).
    if (Object.keys(fields).length === 0) finish();
    else send(fields, finish);
  };

  /**
   * Spec 0096, REQ-004: saves what changed as closing does, then "Hinzufügen" opens with the entry;
   * an invalid field shows its hint and nothing opens.
   */
  const duplicate = () => {
    if (online.disabled || saving || gone) return;
    const { fields, invalid } = collect();
    if (Object.keys(invalid).length > 0) {
      setErrors(invalid);
      return;
    }
    if (Object.keys(fields).length === 0) startDuplicate();
    else send(fields, startDuplicate);
  };

  /**
   * Spec 0128, REQ-003: "Speichern" of a proposal – the pending day and Tageszeit as the chips
   * move, the cook as its chip writes, then the fields as closing saves them.
   */
  const saveProposal = () => {
    if (!proposal || !pending || online.disabled || saving || gone) return;
    const { fields, invalid } = collect();
    const comment = pendingComment();
    if (comment.invalid) invalid.comment = comment.invalid;
    if (Object.keys(invalid).length > 0) {
      setErrors(invalid);
      return;
    }
    // Spec 0191, REQ-008 (K11-11): the move's "Rückgängig" takes back all this "Speichern" wrote.
    const undo = { restore: snapshot(), onUndone: proposal.onUndone };
    try {
      if (pending.date !== null) {
        if (pending.date !== entry.date || pending.slotId !== entry.slotId) {
          const target = { kind: 'slot', date: pending.date, slotId: pending.slotId } as const;
          const moved = moveEntry(entry, target, undo);
          if (moved === 'blocked' || moved === 'failed' || moved === 'gone') return;
        }
      } else {
        if (entry.date !== null) {
          const moved = moveEntry(entry, { kind: 'parked' }, undo);
          if (moved === 'blocked' || moved === 'failed' || moved === 'gone') return;
        }
        // "Vorgemerkt" with another Tageszeit, as its chip moves it.
        if (pending.slotId !== entry.slotId) movePlanEntry(entry.id, null, pending.slotId);
      }
      if (pending.cookId !== entry.cookId) updatePlanEntry(entry.id, { cookId: pending.cookId });
      if (comment.text !== undefined) setVisitComment(entry, comment.text);
    } catch (caught) {
      setRefused(errorMessage(caught, FAILED_MESSAGE));
      return;
    }
    commentDraft.current = undefined;
    const finish = () => {
      proposal.onSaved();
      props.onClose();
    };
    if (Object.keys(fields).length === 0) finish();
    else send(fields, finish);
  };

  /** Enter saves one field at once (REQ-009); the window stays open. */
  const saveField = (field: 'text' | 'note') => {
    // A proposal is saved as a whole with "Speichern" (spec 0128, decision 3).
    if (online.disabled || proposal) return;
    const check = field === 'text' ? checkEntryText(text) : checkEntryNote(note);
    if (!check.ok) {
      setErrors({ ...errors, [field]: check.error });
      return;
    }
    send(field === 'text' ? { text } : { note }, () => {});
  };

  // Day chips, "Vormerken" and "Anderes Datum …" move as dragging does (spec 0016, REQ-005); the
  // window stays open with the new state (REQ-010).
  const moveTo = (target: DropTarget) => {
    if (pending) {
      // Spec 0128, decision 3: a proposal only changes what it will save.
      setPending({
        ...pending,
        date: target.kind === 'parked' ? null : target.date,
        ...(target.kind === 'slot' ? { slotId: target.slotId } : {}),
      });
      setPickingDate(false);
      return;
    }
    if (moveEntry(entry, target) === 'moved') setPickingDate(false);
  };
  // Day, Tageszeit and cook as the window shows them: a proposal's until "Speichern".
  const place = pending ?? { date: entry.date, slotId: entry.slotId, cookId: entry.cookId };
  const slotOrder = household.mealSlots.map((slot) => slot.id);
  const bounds = moveBounds(entry, entries, slotOrder);
  // The week of the entry's day, after "Anderes Datum …" too (AC-029).
  const chipDates = place.date ? weekDates(startOfWeek(place.date)) : props.weekDates;

  const changeSlot = (slotId: Id) => {
    if (pending) {
      setPending({ ...pending, slotId });
      return;
    }
    if (entry.date) {
      moveTo({ kind: 'slot', date: entry.date, slotId });
      return;
    }
    movePlanEntry(entry.id, null, slotId);
    toast.show({ message: `„${title}“ ist vorgemerkt` });
  };

  const repeatable =
    !proposal &&
    entry.date !== null &&
    (entry.kind === 'recipe' || entry.kind === 'restaurant' || entry.kind === 'activity');
  // Spec 0097, AC-013: the stars of a time would go with the entry; a rated one stays single.
  const ratedVisit = Object.keys(entry.ratings ?? {}).length > 0;
  const repeatAs = repeatable && !ratedVisit ? repeatRule(repeat) : undefined;
  /** The entry becomes a series from its day (spec 0070, AC-050); false keeps the window open. */
  const makeSeries = (): boolean => {
    if (!repeatAs || entry.date === null) return true;
    try {
      repeatPlanEntry(entry.id, repeatAs, repeat.until);
    } catch (caught) {
      setRefused(errorMessage(caught, FAILED_MESSAGE));
      return false;
    }
    return true;
  };

  const share = entryListShare(items, entry.id);
  const remove = (withList: boolean, going: readonly Workout[] = []) => {
    // Spec 0218, REQ-002 (L15-02): "Rückgängig" brings the entry back with its leftovers and its
    // contributions (spec 0215, AC-023), and the planned trainings that went along (spec 0229).
    const { result: taken, undo } = removeWithTrainings(
      () => removePlanEntry(entry.id, { withList }),
      going,
      // „Rückgängig“ is still the way back for the Termin.
      (): void => {
        toast.show({
          message: TRAININGS_KEPT,
          actionLabel: 'Rückgängig',
          onAction: undoAction(() => undo()),
        });
      },
    );
    setConfirmRemove(false);
    props.onClose();
    toast.show({
      message:
        taken > 0
          ? `${title} entfernt · ${ingredientCountLabel(taken)} von der Liste genommen`
          : `„${title}“ entfernt`,
      actionLabel: 'Rückgängig',
      onAction: undoAction(undo),
    });
  };
  // Spec 0215, REQ-014 (L14-05): the leftovers that go with the dish, named in the question.
  const leftoversGo = leftoversGoText(leftoversGoingWith(entries, entry.id, today));
  // Without list ingredients the plain question; with them the window below (spec 0036,
  // Entscheidung 1; spec 0021, REQ-015).
  const askRemove = () =>
    share
      ? setConfirmRemove(true)
      : confirmRemoval({
          title: `„${title}“ entfernen?`,
          message: [leftoversGo, lostStarsText(entry)].filter(Boolean).join(' ') || undefined,
          confirmLabel: 'Entfernen',
          trainings,
          labels: {
            both: (what) => `Termin und ${what} entfernen`,
            only: 'Nur den Termin entfernen',
          },
          remove: (going) => remove(false, going),
          testID: 'confirm-remove-entry',
        });

  const setField = (field: TypedField, value: string) => {
    if (field === 'text') setText(value);
    else if (field === 'notes') setNotes(value);
    else setNote(value);
    if (errors[field]) setErrors({ ...errors, [field]: undefined });
    setRefused(undefined);
  };

  const moveSection = (
    <View testID="entry-move-section">
      <Label>Verschieben</Label>
      <ChoiceChips
        label="Tag"
        options={chipDates.map((date) => ({
          value: date,
          label: weekdayShort(date),
          detail: formatShortDate(date),
        }))}
        // No day is chosen while the entry is "vorgemerkt".
        value={place.date ?? ''}
        onChange={(date) => moveTo({ kind: 'day', date })}
        disabled={online.disabled}
        hint={online.hint}
        // Spec 0030, REQ-005: seven equal chips, so a move to another week never shifts them.
        fill
        testID="entry-move"
      />
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 8 }}>
        <Chip
          label="Vormerken"
          icon="bookmark"
          selected={place.date === null}
          disabled={online.disabled}
          testID="entry-move-later"
          onPress={() => moveTo({ kind: 'parked' })}
        />
        <Chip
          label="Anderes Datum …"
          icon="calendar-days"
          selected={pickingDate}
          disabled={online.disabled}
          testID="entry-move-other"
          onPress={() => setPickingDate(!pickingDate)}
        />
      </View>
      <Unfold open={pickingDate}>
        <View style={{ marginTop: 12 }}>
          <PlanDateCalendar
            month={monthPickerStart(place.date, today)}
            today={today}
            marked={place.date}
            isDisabled={(date) => online.disabled || !isSelectableMoveDay(bounds, date)}
            onSelect={(date) => moveTo({ kind: 'day', date })}
            testID="entry-move-date"
          />
        </View>
      </Unfold>
    </View>
  );

  return (
    <Sheet
      visible={!handingOver}
      suspended={props.suspended}
      onClose={() => close('dismiss')}
      title={proposal ? PROPOSAL_TITLE : title}
      testID="entry-sheet"
      size="m"
      // Closing keeps the changes like "Fertig", so there is no "Abbrechen" (spec 0032); a
      // proposal saves only with "Speichern" (spec 0128, decision 4).
      actions={
        proposal
          ? {
              primary: {
                label: 'Speichern',
                icon: 'check',
                disabled: saving || online.disabled,
                hint: online.hint,
                onPress: saveProposal,
                testID: 'entry-proposal-save',
              },
            }
          : {
              cancel: null,
              primary: {
                label: 'Fertig',
                disabled: saving,
                onPress: () => close('done'),
                testID: 'entry-done',
              },
            }
      }
      footer={
        refused ? (
          <Text variant="small" color="warn" testID="entry-refused">
            {refused}
          </Text>
        ) : undefined
      }
    >
      <Stack gap={20}>
        {gone ? (
          // Spec 0190, REQ-004 (Z11-04): removed on another device while open; what was typed
          // stays to copy until the window closes.
          <Text variant="small" color="warn" testID="entry-gone">
            {goneHint(title)}
          </Text>
        ) : null}
        {proposal ? (
          <View style={{ gap: 10 }}>
            <Text variant="cardTitle" numberOfLines={2} testID="entry-proposal-title">
              {title}
            </Text>
            <ChangeProposalNotice proposal={proposal} testID="entry-proposal" />
          </View>
        ) : null}
        {photo ? <EntryPhoto photo={photo} name={title} activity={activity} /> : null}
        {props.moveFirst ? moveSection : null}
        {online.hint ? (
          <Text variant="small" color="warn">
            {online.hint}
          </Text>
        ) : null}
        {/* Spec 0171, REQ-002: leftovers open their dish too. */}
        {entry.recipeId &&
        (entry.kind === 'recipe' || entry.kind === 'leftovers') &&
        (!ownPage(entry.recipeId) || canGoOnList) ? (
          <Row gap={10} align="center">
            {ownPage(entry.recipeId) ? null : (
              <Button
                label={recipe?.kind === 'collection' ? 'Sammlung öffnen' : 'Rezept öffnen'}
                icon="book-open"
                variant="secondary"
                testID="entry-open-recipe"
                // The entry stays open underneath: "Zurück" returns to it (spec 0019, AC-016).
                onPress={() => {
                  if (entry.recipeId) openRecipe(entry.recipeId);
                }}
              />
            )}
            {canGoOnList ? (
              // Spec 0116, REQ-009 (V-43): a button like "Rezept öffnen" beside it, as "Route"
              // beside "Restaurant öffnen".
              <Button
                icon="shopping-basket"
                label="Auf die Liste"
                variant="secondary"
                disabled={online.disabled}
                hint={online.hint}
                onPress={() => setToList(true)}
                testID="entry-to-list"
              />
            ) : null}
          </Row>
        ) : null}
        {(activity && !ownPage(activity.id)) ||
        (restaurant && !ownPage(restaurant.id)) ||
        routeTarget ? (
          <Row gap={10} wrap>
            {ownPage(activity?.id ?? restaurant?.id) ? null : activity ? (
              <Button
                label="Aktivität öffnen"
                icon={shownActivityIcon(activity, kindsById)}
                variant="secondary"
                testID="entry-open-activity"
                // The entry stays open underneath: "Zurück" returns to it (spec 0019, AC-016).
                onPress={() => openActivity(activity.id)}
              />
            ) : restaurant ? (
              <Button
                label="Restaurant öffnen"
                icon="utensils"
                variant="secondary"
                testID="entry-open-restaurant"
                onPress={() => openRestaurant(restaurant.id)}
              />
            ) : null}
            {routeTarget ? (
              <Button
                label="Route"
                icon="map-pin"
                variant="secondary"
                testID="entry-route"
                onPress={() => setRouteOpen(true)}
              />
            ) : null}
          </Row>
        ) : null}
        {/* Spec 0238: tickets near the top, to be shown quickly. A proposal only shows its change. */}
        {proposal || gone ? null : <EntryFilesList entry={entry} files={files} />}
        {/* Spec 0136, REQ-006; spec 0158, REQ-004: the trainings at an activity with a Sportart. */}
        {activity ? (
          <EntryTrainingSection entry={entry} title={title} onClose={props.onClose} />
        ) : null}
        {rated ? (
          <View testID="entry-visit">
            <Label>Wie war’s?</Label>
            <VisitStars
              entry={entry}
              today={today}
              testID="entry-visit"
              onCommentDraft={(text) => {
                commentDraft.current = text;
              }}
            />
            {notThere ? (
              <Text variant="small" color="muted" testID="entry-visit-hint">
                {notThereHint(entry)}
              </Text>
            ) : null}
          </View>
        ) : null}
        {entry.kind === 'text' ? (
          <TextField
            label="Was gibt es?"
            value={text}
            onChangeText={(value) => setField('text', value)}
            maxLength={MAX_ENTRY_TEXT}
            placeholder="z. B. Essen bei Oma"
            editable={!online.disabled}
            error={errors.text}
            returnKeyType="done"
            onSubmitEditing={() => saveField('text')}
            testID="entry-text-input"
          />
        ) : null}
        {eats || entry.kind === 'activity' ? (
          <EaterPicker
            label={entry.kind === 'activity' ? 'Wer ist dabei?' : undefined}
            members={members}
            eaterIds={portions.state.eaterIds}
            guests={portions.state.guests}
            onEaters={portions.setEaters}
            onGuests={portions.setGuests}
            disabled={online.disabled}
          />
        ) : null}
        {entry.kind === 'recipe' && recipe ? (
          <PortionFields
            recipe={recipe}
            state={portions.state}
            onChange={portions.setState}
            misfits={[]}
            disabled={online.disabled}
            testID="entry"
          />
        ) : null}
        {timed ? (
          <TimeField
            label="Uhrzeit (optional)"
            {...TIME_FIELD_WORDS}
            value={startsAt}
            optional
            clearLabel="Uhrzeit entfernen"
            onChange={(time) => {
              const next = time as TimeOfDay | undefined;
              if (remindable && !online.disabled && !proposal) reminder.followTime(startsAt, next);
              setStartsAt(next);
              setRefused(undefined);
              // Spec 0119, REQ-005: the Tageszeit follows, saved at once like a tap on its chip.
              const slotId = next ? slotForTime(household.mealSlots, next) : undefined;
              if (
                slotId &&
                slotId !== place.slotId &&
                (place.date === null || isSelectableMoveDay(bounds, place.date, slotId))
              ) {
                changeSlot(slotId);
              }
            }}
            hint={
              online.hint ??
              // Spec 0196, REQ-006: an end before the start is the next day.
              untilHint(startsAt, endsAt) ??
              (entry.kind === 'restaurant'
                ? 'Die Uhrzeit, für die ihr reserviert habt.'
                : 'Wann es losgeht.')
            }
            disabled={online.disabled}
            until={{
              value: endsAt,
              onChange: (time) => {
                setEndsAt(time as TimeOfDay | undefined);
                setRefused(undefined);
              },
              clearLabel: '„bis“ entfernen',
            }}
            testID="entry-time"
          />
        ) : null}
        <TextField
          label="Zusatz"
          value={note}
          onChangeText={(value) => setField('note', value)}
          maxLength={NOTE_MAX_LENGTH}
          placeholder={ENTRY_EXAMPLES[entry.kind].zusatz}
          editable={!online.disabled}
          error={errors.note}
          hint="Steht im Kalender in Klammern hinter dem Namen."
          returnKeyType="done"
          onSubmitEditing={() => saveField('note')}
          testID="entry-note-input"
        />
        {proposal ? null : <EntryFilesProblem {...filesProps} />}
        <TextField
          label="Notiz"
          labelRight={proposal || gone ? undefined : <EntryFilesButton {...filesProps} />}
          value={notes}
          onChangeText={(value) => setField('notes', value)}
          maxLength={MAX_ENTRY_NOTES}
          multiline
          // Spec 0070, AC-049: the whole note shows when the entry opens, however long it is.
          grow
          growLines={40}
          followEnd
          placeholder={ENTRY_EXAMPLES[entry.kind].notiz}
          editable={!online.disabled}
          error={errors.notes}
          hint="Mit Markdown: **fett**, *kursiv*, - Liste. Im Kalender steht ein Notiz-Symbol am Eintrag."
          testID="entry-notes-input"
        />
        {remindable ? (
          <ReminderBlock
            form={reminder}
            disabled={online.disabled}
            hint={online.hint}
            entryTitle={title}
            afterStart={entry.reminder ? reminderAfterStart(entry.reminder, startsAt) : false}
            testID="entry-reminder"
          />
        ) : pastReminder ? (
          <ReminderBell
            label={pastReminder.label}
            accessibilityLabel={pastReminder.accessibilityLabel}
            size="row"
            testID="entry-reminder-bell"
          />
        ) : null}
        {props.moveFirst ? null : moveSection}
        {repeatable && entry.date !== null ? (
          <View style={{ gap: 10 }} testID="entry-repeat">
            <RepeatFields
              value={repeat}
              onChange={setRepeat}
              startsOn={entry.date}
              today={today}
              disabled={online.disabled || ratedVisit}
            />
            {ratedVisit || repeatAs ? (
              <Text variant="small" color="muted" testID="entry-repeat-hint">
                {ratedVisit
                  ? 'Ein bewerteter Termin bleibt einmalig.'
                  : `Wird beim Schließen zur Serie ab diesem Tag.${entry.files ? ' Die PDFs bleiben nur an diesem.' : ''}`}
              </Text>
            ) : null}
          </View>
        ) : null}
        {household.mealSlots.length > 1 ? (
          <View>
            <Label>Tageszeit</Label>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {household.mealSlots.map((slot) => (
                <Chip
                  key={slot.id}
                  label={slot.name}
                  selected={place.slotId === slot.id}
                  disabled={
                    online.disabled ||
                    (place.date !== null && !isSelectableMoveDay(bounds, place.date, slot.id))
                  }
                  testID={`entry-slot-${slot.id}`}
                  onPress={() => changeSlot(slot.id)}
                />
              ))}
            </View>
          </View>
        ) : null}
        {entry.kind === 'restaurant' || entry.kind === 'activity' ? null : (
          <View>
            <Label>Wer kocht?</Label>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {members.map((member) => (
                <Chip
                  key={member.id}
                  label={member.name}
                  icon="chef-hat"
                  selected={place.cookId === member.id}
                  disabled={online.disabled}
                  testID={`entry-sheet-cook-${member.id}`}
                  onPress={() => {
                    const cookId = place.cookId === member.id ? undefined : member.id;
                    if (pending) setPending({ ...pending, cookId });
                    else updatePlanEntry(entry.id, { cookId });
                  }}
                />
              ))}
            </View>
          </View>
        )}
        {canMarkNotDone(entry, today) ? (
          // Saved at once like the other switches of the window (spec 0020, REQ-008, AC-037).
          <SwitchRow
            label="Nicht gemacht"
            value={entry.notDone === true}
            disabled={online.disabled}
            onValueChange={(notDone) => updatePlanEntry(entry.id, { notDone })}
            testID="entry-not-done"
          />
        ) : null}
        {entry.date ? (
          <AddToCalendar
            event={planEntryCalendarEvent({
              entry: { ...entry, startsAt },
              title,
              slotName: household.mealSlots.find((slot) => slot.id === entry.slotId)?.name ?? '',
              slotIndex: calendarSlotIndex(household.mealSlots, entry.slotId),
              location: restaurant?.address ?? activity?.address ?? activity?.placeName,
              link: appLink({ screen: 'calendar', day: entry.date, entryId: entry.id }),
            })}
            testID="entry-calendar"
          />
        ) : null}
        {proposal ? null : (
          <Row gap={8} wrap>
            {entry.kind === 'leftovers' ? null : (
              <Button
                label="Duplizieren"
                icon="copy"
                variant="ghost"
                disabled={online.disabled || saving}
                hint={online.hint}
                testID="entry-duplicate"
                onPress={duplicate}
              />
            )}
            <Button
              label="Entfernen"
              icon="trash"
              variant="ghost"
              disabled={online.disabled}
              hint={online.hint}
              testID="entry-remove"
              onPress={askRemove}
            />
          </Row>
        )}
      </Stack>
      {confirmRemove && share ? (
        <Sheet
          visible
          size="s"
          title={`„${title}“ entfernen?`}
          onClose={() => setConfirmRemove(false)}
          testID="entry-remove-dialog"
          footer={
            <Stack gap={8}>
              <Button
                label="Zutaten auch von der Liste nehmen"
                full
                onPress={() => remove(true)}
                testID="entry-remove-with-list"
              />
              <Button
                label="Nur aus dem Plan nehmen"
                variant="secondary"
                full
                onPress={() => remove(false)}
                testID="entry-remove-plan-only"
              />
              <Button
                label="Abbrechen"
                variant="ghost"
                full
                onPress={() => setConfirmRemove(false)}
                testID="entry-remove-cancel"
              />
            </Stack>
          }
        >
          <Text testID="entry-remove-message">
            {[
              // Spec 0207, REQ-016 (L13-04): the dish as the list names it, dated outside this week.
              `Für ${datedOriginLabel(share.label, entry.date, today)} stehen ${ingredientCountLabel(share.articles)} auf der Einkaufsliste.`,
              leftoversGo,
              lostStarsText(entry),
            ]
              .filter(Boolean)
              .join(' ')}
          </Text>
        </Sheet>
      ) : null}
    </Sheet>
  );
}
