import { EmptyState, ViewerFrame } from '@housekeeping/ui';

export interface PdfViewerProps {
  name: string;
  /** Fetches the file; an error's message is shown as it is. */
  load: (signal: AbortSignal) => Promise<Blob>;
  onClose: () => void;
}

/**
 * The viewer draws in the browser (`pdf-viewer.web.tsx`); the app is used as a web app only.
 *
 * @public Metro resolves the import to the web twin of this file on the web.
 */
export function PdfViewer(props: PdfViewerProps) {
  return (
    <ViewerFrame title={props.name} closeLabel="Schließen" onClose={props.onClose}>
      <EmptyState icon="file-text" title="PDFs öffnest du in der Web-App." />
    </ViewerFrame>
  );
}
