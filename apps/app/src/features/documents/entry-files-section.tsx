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

/**
 * Spec 0238, REQ-001, REQ-003: the PDFs of an entry in its window: names to open, "PDF
 * hinzufügen", ✕ with "Rückgängig". Everything happens at once, nothing waits for "Fertig".
 */
export function EntryFilesSection(props: {
  entry: MealPlanEntry;
  /** A typed text to save before a Termin becomes an entry of its own; rejected, nothing is sent. */
  saveFirst?: () => Promise<void> | undefined;
  /** While PDFs are on their way the window holds back what would act on another state of it. */
  onSending?: (sending: boolean) => void;
  /** AC-005: the Termin is an entry of its own now. */
  onOwnEntry?: (entryId: Id) => void;
}) {
  const { entry } = props;
  const online = useOnlineOnly();
  const [sending, setSending] = useState(false);
  const [outcome, setOutcome] = useState<Outcome>();
  const [open, setOpen] = useState<EntryFile>();
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const files = entry.files ?? [];
  const full = files.length >= ENTRY_FILES_MAX;

  const busy = (now: boolean) => {
    setSending(now);
    props.onSending?.(now);
  };

  const attach = async (picked: readonly PickedPdf[]) => {
    setOutcome(undefined);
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
    if (!mounted.current) {
      toastOutcome(next);
      return;
    }
    if (next.entryId !== entry.id && props.onOwnEntry) {
      toastOutcome(next);
      props.onOwnEntry(next.entryId);
      return;
    }
    if (next.messages.length > 0) setOutcome(next);
  };
  const pick = () =>
    pickImageFiles((chosen) => void attach(chosen.map((file) => pickedPdf(file.name, file))), {
      accept: 'application/pdf,.pdf',
    });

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
    <View testID="entry-files">
      <Stack gap={8}>
        {files.length > 0 ? (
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
        ) : null}
        {outcome ? (
          <View role="alert" testID="entry-files-problem" style={{ gap: 6 }}>
            {outcome.messages.map((message) => (
              <Text key={message} variant="small" color="warn">
                {message}
              </Text>
            ))}
          </View>
        ) : null}
        {full ? (
          outcome ? null : (
            <Text variant="small" color="muted" testID="entry-files-full">
              {ENTRY_FILES_FULL_MESSAGE}
            </Text>
          )
        ) : (
          <Row gap={10} wrap>
            {outcome && outcome.unsent.length > 0 ? (
              <Button
                label="Erneut versuchen"
                icon="refresh-cw"
                variant="secondary"
                disabled={online.disabled || sending}
                hint={online.hint}
                onPress={() => void attach(outcome.unsent)}
                testID="entry-files-retry"
              />
            ) : null}
            <Button
              label={sending ? 'Wird angehängt …' : 'PDF hinzufügen'}
              icon="paperclip"
              variant="secondary"
              disabled={online.disabled || sending}
              hint={online.hint}
              onPress={pick}
              testID="entry-files-add"
            />
          </Row>
        )}
      </Stack>
      {open ? (
        <EntryFileViewer entryId={entry.id} file={open} onClose={() => setOpen(undefined)} />
      ) : null}
    </View>
  );
}
