import {
  attachEntryFiles,
  downloadEntryFile,
  ENTRY_FILES_FULL_MESSAGE,
  OfflineError,
  pickedPdf,
  plannedEntryOf,
  removeEntryFile,
  type PickedPdf,
} from '@housekeeping/api';
import {
  ENTRY_FILES_MAX,
  fileTitle,
  type EntryFile,
  type Id,
  type MealPlanEntry,
} from '@housekeeping/core';
import {
  Button,
  Icon,
  IconButton,
  List,
  ListRow,
  pickImageFiles,
  Row,
  Stack,
  Text,
  toast,
} from '@housekeeping/ui';
import { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';

import { errorMessage, FAILED_MESSAGE } from '@/features/shell/error-message';
import { undoAction, useOnlineOnly } from '@/features/shell/offline';

import { PdfViewer } from './pdf-viewer';

/** What did not work when attaching: said in the window, or as a toast once it has gone. */
interface Outcome {
  /** The entry the PDFs hang at, or were meant for. */
  entryId: Id;
  messages: string[];
  unsent: PickedPdf[];
}

function unsentMessage(unsent: readonly PickedPdf[]): string {
  const [first] = unsent;
  return first && unsent.length === 1
    ? `„${fileTitle(first.name)}“ ist nicht angekommen.`
    : `${unsent.length} PDFs sind nicht angekommen.`;
}

async function send(entry: MealPlanEntry, picked: readonly PickedPdf[]): Promise<Outcome> {
  try {
    const { entryId, refused, unsent } = await attachEntryFiles(entry, picked);
    return {
      entryId,
      messages: [
        ...new Set(refused.map(({ message }) => message)),
        ...(unsent.length > 0 ? [unsentMessage(unsent)] : []),
      ],
      unsent,
    };
  } catch (caught) {
    // Nothing was sent: offline, or more than ten (AC-002).
    const unsent = caught instanceof OfflineError ? [...picked] : [];
    return {
      entryId: entry.id,
      messages: [unsent.length > 0 ? unsentMessage(unsent) : errorMessage(caught, FAILED_MESSAGE)],
      unsent,
    };
  }
}

/** The window has gone meanwhile: the same words and the same way on, as a toast. */
function toastOutcome({ entryId, messages, unsent }: Outcome): void {
  if (messages.length === 0) return;
  const again = () => {
    const entry = plannedEntryOf(entryId);
    if (entry) void send(entry, unsent).then(toastOutcome);
    else toast.show({ message: 'Den Eintrag gibt es nicht mehr.' });
  };
  toast.show({
    message: messages.join(' '),
    ...(unsent.length > 0 ? { actionLabel: 'Erneut versuchen', onAction: again } : {}),
  });
}

/** One PDF of an entry, full screen (REQ-002). */
export function EntryFileViewer(props: { entryId: Id; file: EntryFile; onClose: () => void }) {
  const { entryId, file } = props;
  return (
    <PdfViewer
      name={file.name}
      load={(signal) => downloadEntryFile(entryId, file.id, signal)}
      onClose={props.onClose}
    />
  );
}

interface EntryFilesState {
  sending: boolean;
  setSending: (sending: boolean) => void;
  outcome: Outcome | undefined;
  setOutcome: (outcome: Outcome | undefined) => void;
  /** False once the window has gone. */
  shown: { readonly current: boolean };
}

/** What is on its way in a window; held by it, since list, paperclip and message stand apart. */
export function useEntryFiles(): EntryFilesState {
  const [sending, setSending] = useState(false);
  const [outcome, setOutcome] = useState<Outcome>();
  const shown = useRef(true);
  useEffect(() => {
    shown.current = true;
    return () => {
      shown.current = false;
    };
  }, []);
  return { sending, setSending, outcome, setOutcome, shown };
}

export interface EntryFilesProps {
  entry: MealPlanEntry;
  files: EntryFilesState;
  /** A typed text to save before a Termin becomes an entry of its own; rejected, nothing is sent. */
  saveFirst?: () => Promise<void> | undefined;
  /** While PDFs are on their way the window holds back what would act on another state of it. */
  onSending?: (sending: boolean) => void;
  /** AC-005: the Termin is an entry of its own now. */
  onOwnEntry?: (entryId: Id) => void;
}

async function attach(props: EntryFilesProps, picked: readonly PickedPdf[]): Promise<void> {
  const { entry, files } = props;
  const busy = (now: boolean) => {
    files.setSending(now);
    props.onSending?.(now);
  };
  files.setOutcome(undefined);
  busy(true);
  try {
    await props.saveFirst?.();
  } catch {
    // The window has said why.
    busy(false);
    return;
  }
  const next = await send(entry, picked);
  busy(false);
  if (!files.shown.current) {
    toastOutcome(next);
    return;
  }
  // The PDFs stand at the top of the window, the paperclip further down: say that they are there.
  if (next.messages.length === 0) {
    toast.show({ message: picked.length === 1 ? 'PDF angehängt' : 'PDFs angehängt' });
  }
  if (next.entryId !== entry.id && props.onOwnEntry) {
    toastOutcome(next);
    props.onOwnEntry(next.entryId);
    return;
  }
  if (next.messages.length > 0) files.setOutcome(next);
}

/** Spec 0238, decision 11: attaching is rare, so it is a small paperclip beside "Notiz". */
export function EntryFilesButton(props: EntryFilesProps) {
  const online = useOnlineOnly();
  const { sending } = props.files;
  if ((props.entry.files ?? []).length >= ENTRY_FILES_MAX) return null;
  const pick = () =>
    pickImageFiles(
      (chosen) =>
        void attach(
          props,
          chosen.map((file) => pickedPdf(file.name, file)),
        ),
      { accept: 'application/pdf,.pdf' },
    );
  return (
    <Row gap={8} align="center">
      {sending ? (
        <Text variant="small" color="muted" testID="entry-files-sending">
          Wird angehängt …
        </Text>
      ) : null}
      <IconButton
        icon="paperclip"
        label="PDF hinzufügen"
        size={32}
        touchFrame
        disabled={online.disabled || sending}
        hint={online.hint}
        onPress={pick}
        testID="entry-files-add"
      />
    </Row>
  );
}

/** What did not arrive and why, right above the paperclip (AC-002 to AC-004). */
export function EntryFilesProblem(props: EntryFilesProps) {
  const online = useOnlineOnly();
  const { outcome, sending } = props.files;
  if (!outcome) return null;
  return (
    <View role="alert" testID="entry-files-problem" style={{ gap: 6 }}>
      {outcome.messages.map((message) => (
        <Text key={message} variant="small" color="warn">
          {message}
        </Text>
      ))}
      {outcome.unsent.length > 0 ? (
        <Button
          label="Erneut versuchen"
          icon="refresh-cw"
          variant="link"
          disabled={online.disabled || sending}
          hint={online.hint}
          onPress={() => void attach(props, outcome.unsent)}
          testID="entry-files-retry"
        />
      ) : null}
    </View>
  );
}

/**
 * Spec 0238, REQ-001, REQ-003: the PDFs of an entry near the top of its window: names to open, ✕
 * with "Rückgängig". Everything happens at once, nothing waits for "Fertig".
 */
export function EntryFilesList(props: Pick<EntryFilesProps, 'entry' | 'files'>) {
  const { entry } = props;
  const { sending, setOutcome } = props.files;
  const online = useOnlineOnly();
  const [open, setOpen] = useState<EntryFile>();
  const files = entry.files ?? [];

  const remove = (file: EntryFile) => {
    try {
      const onAction = undoAction(removeEntryFile(entry.id, file.id));
      setOutcome(undefined);
      toast.show({
        message: `„${fileTitle(file.name)}“ entfernt`,
        actionLabel: 'Rückgängig',
        onAction,
      });
    } catch (caught) {
      toast.show({ message: errorMessage(caught, FAILED_MESSAGE) });
    }
  };

  return (
    <>
      {files.length > 0 ? (
        <Stack gap={8}>
          <List testID="entry-files-list">
            {files.map((file) => (
              <ListRow
                key={file.id}
                testID={`entry-file-${file.id}`}
                leading={<Icon name="file-text" size={20} color="muted" />}
                title={fileTitle(file.name)}
                accessibilityLabel={`PDF ${fileTitle(file.name)} öffnen`}
                onPress={() => setOpen(file)}
                controls={
                  <IconButton
                    icon="x"
                    label={`„${fileTitle(file.name)}“ entfernen`}
                    disabled={online.disabled || sending}
                    hint={online.hint}
                    onPress={() => remove(file)}
                    testID={`entry-file-${file.id}-remove`}
                  />
                }
              />
            ))}
          </List>
          {files.length >= ENTRY_FILES_MAX ? (
            <Text variant="small" color="muted" testID="entry-files-full">
              {ENTRY_FILES_FULL_MESSAGE}
            </Text>
          ) : null}
        </Stack>
      ) : null}
      {open ? (
        <EntryFileViewer entryId={entry.id} file={open} onClose={() => setOpen(undefined)} />
      ) : null}
    </>
  );
}
