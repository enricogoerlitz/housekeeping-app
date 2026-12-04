import { generateImagesAsync, preparePhoto } from '@housekeeping/api';
import { IMAGE_EDIT_MAX_SIDE, type AgentExtra } from '@housekeeping/core';
import { useEffect, useEffectEvent, useRef, useState } from 'react';

// Spec 0075, REQ-017: the image of a recipe draft. It is made by the app's own path (ai-image),
// from the description or from one of the photos of the question while their local copies are
// there, and goes to the editor with "Prüfen und anlegen". Made at once only when the person
// wanted one; REQ-030: any draft makes it, or a new one, on a tap on its preview.

export interface DraftImage {
  status: 'idle' | 'loading' | 'failed' | 'done';
  /** The newest image made; it stays while a new one is made or fails. */
  made?: { photo: Blob; uri: string };
  make: () => void;
}

type Draft = Extract<AgentExtra, { kind: 'recipe_draft' }>;

async function makeImage(extra: Draft, template: string | undefined): Promise<Blob> {
  const { draft } = extra.reply;
  const wish = draft.imagePrompt || draft.title;
  const image = template
    ? await preparePhoto(await (await fetch(template)).blob(), IMAGE_EDIT_MAX_SIDE)
    : undefined;
  const { images } = await generateImagesAsync({
    // A cookbook page shows more than the dish.
    prompt: (image
      ? `Only the dish shown in the photo, no page, no text, no hands: ${wish}`
      : wish
    ).slice(0, 1000),
    styles: [],
    count: 1,
    ...(image ? { image } : {}),
  });
  const [photo] = images;
  if (!photo) throw new Error('no image');
  return preparePhoto(photo);
}

export function useDraftImage(
  extra: Draft,
  options: {
    /** From "Verlauf": made on a tap only (cost). */
    loaded: boolean;
    /** The local copies of the question's photos in their order. */
    photos: readonly string[];
    /**
     * Security check G3: the function hands the image wish only to the first draft of an answer;
     * the others make theirs from the description on a tap.
     */
    onTap: boolean;
  },
): DraftImage {
  const wanted = extra.image ?? (options.onTap ? 0 : undefined);
  const now = extra.image !== undefined && !options.loaded;
  const [state, setState] = useState<Omit<DraftImage, 'make'>>({
    status: now ? 'loading' : 'idle',
  });
  // Only the newest request sets the state, like the image card (agent-image-cards).
  const round = useRef(0);
  const request = () => {
    round.current += 1;
    const mine = round.current;
    const template = wanted ? options.photos[wanted - 1] : undefined;
    makeImage(extra, template).then(
      (photo) => {
        if (mine === round.current)
          setState({ status: 'done', made: { photo, uri: URL.createObjectURL(photo) } });
      },
      () => {
        if (mine === round.current) setState((before) => ({ ...before, status: 'failed' }));
      },
    );
  };
  const requestOnce = useEffectEvent(request);
  useEffect(() => {
    if (now) requestOnce();
  }, [now]);
  const uri = state.made?.uri;
  useEffect(
    () => () => {
      if (uri) URL.revokeObjectURL(uri);
    },
    [uri],
  );
  return {
    ...state,
    make: () => {
      setState((before) => ({ ...before, status: 'loading' }));
      request();
    },
  };
}
