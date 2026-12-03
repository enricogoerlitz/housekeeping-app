import { useEffect, useMemo } from 'react';

/** A blob: URL for `blob` while it is shown; freed when the blob changes or the view goes. */
export function useBlobUri(blob: Blob | undefined): string | undefined {
  const uri = useMemo(() => (blob ? URL.createObjectURL(blob) : undefined), [blob]);
  useEffect(
    () => () => {
      if (uri) URL.revokeObjectURL(uri);
    },
    [uri],
  );
  return uri;
}
