import {
  Button,
  EmptyState,
  IconButton,
  LoadingLines,
  toast,
  useFinePointer,
  ViewerFrame,
} from '@housekeeping/ui';
import { useRef, useState } from 'react';
import { View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { downloadBlob } from '@/lib/download';
import { canShareFile, shareFile } from '@/lib/share';

import { PdfPages, ZOOM_STEP } from './pdf-pages';
import { pdfProblem, pdfTitle } from './pdf-view';
import type { PdfViewerProps } from './pdf-viewer';
import type { PdfZoom } from './pdf-zoom';
import { usePdf } from './use-pdf';

/**
 * A PDF on the whole screen, drawn by pdf.js (spec 0238, REQ-002): Safari shows an embedded PDF
 * in an installed app with its first page only, and a new window leaves the app.
 */
export function PdfViewer({ name, load, onClose }: PdfViewerProps) {
  const { file, pages, problem, retry } = usePdf(name, load);
  const [current, setCurrent] = useState(0);
  const zoom = useRef<PdfZoom | null>(null);
  const insets = useSafeAreaInsets();
  const mouse = useFinePointer();
  const title = pdfTitle(name);

  // AC-011: a computer gets the file as a download, also where it had a share menu.
  const shares = !mouse && (file === undefined || canShareFile(file));
  const sharing = useRef(false);
  const handOver = async () => {
    if (!file || sharing.current) return;
    sharing.current = true;
    const result = shares ? await shareFile(file, title) : 'unsupported';
    sharing.current = false;
    if (result === 'shared' || result === 'cancelled') return;
    if (!downloadBlob(file, file.name)) {
      toast.show({ message: 'Die PDF ließ sich nicht speichern.' });
    }
  };

  const unreadable = problem && 'error' in problem ? pdfProblem(problem.error, shares) : undefined;
  return (
    <ViewerFrame
      title={title}
      detail={pages && pages.list.length > 1 ? `${current + 1} / ${pages.list.length}` : undefined}
      closeLabel="Schließen"
      onClose={onClose}
      testID="pdf-viewer"
      actions={
        <>
          {pages && mouse ? (
            <>
              <IconButton
                icon="minus"
                label="Verkleinern"
                size={44}
                onPress={() => zoom.current?.step(1 / ZOOM_STEP)}
                testID="pdf-zoom-out"
              />
              <IconButton
                icon="plus"
                label="Vergrößern"
                size={44}
                onPress={() => zoom.current?.step(ZOOM_STEP)}
                testID="pdf-zoom-in"
              />
            </>
          ) : null}
          <IconButton
            icon={shares ? 'share' : 'download'}
            label={shares ? 'Teilen' : 'Herunterladen'}
            size={44}
            disabled={!file}
            onPress={() => void handOver()}
            testID="pdf-share"
          />
        </>
      }
    >
      {pages ? (
        <PdfPages
          pages={pages.list}
          ratios={pages.ratios}
          bottom={insets.bottom}
          autoFocus={mouse}
          zoomRef={zoom}
          onCurrent={setCurrent}
        />
      ) : (
        <View
          accessibilityRole={problem ? 'alert' : undefined}
          style={{ flex: 1, justifyContent: 'center', padding: 24 }}
        >
          {unreadable ? (
            <EmptyState icon="file-text" title={unreadable.title} text={unreadable.text} />
          ) : problem && 'message' in problem ? (
            <EmptyState icon="file-text" title={problem.message}>
              <Button label="Erneut versuchen" onPress={retry} testID="pdf-retry" />
            </EmptyState>
          ) : (
            <View style={{ alignSelf: 'center', width: '100%', maxWidth: 360 }}>
              <LoadingLines label="PDF wird geladen …" testID="pdf-loading" />
            </View>
          )}
        </View>
      )}
    </ViewerFrame>
  );
}
