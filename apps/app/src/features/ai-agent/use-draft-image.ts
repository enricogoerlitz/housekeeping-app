import { generateImagesAsync, preparePhoto } from '@housekeeping/api';
import { IMAGE_EDIT_MAX_SIDE, type AgentExtra } from '@housekeeping/core';
import { useEffect, useEffectEvent, useRef, useState } from 'react';

// Spec 0075, REQ-017: the image of a recipe draft, only when the person wanted one. It is made by
// the app's own path (ai-image), from the description or from one of the photos of the question
// while their local copies are there, and goes to the editor with "Prüfen und anlegen".

export type DraftImage =
  | { status: 'none' }
  | { status: 'idle' | 'loading' | 'failed'; make: () => void }
  | { status: 'done'; photo: Blob; uri: string };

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
  const [state, setState] = useState<{
    status: 'idle' | 'loading' | 'failed' | 'done';
    photo?: Blob;
    uri?: string;
  }>({ status: now ? 'loading' : 'idle' });
  // Only the newest request sets the state, like the image card (agent-image-cards).
  const round = useRef(0);
  const request = () => {
    round.current += 1;
    const mine = round.current;
    const template = wanted ? options.photos[wanted - 1] : undefined;
    makeImage(extra, template).then(
      (photo) => {
        if (mine === round.current)
          setState({ status: 'done', photo, uri: URL.createObjectURL(photo) });
      },
      () => {
        if (mine === round.current) setState({ status: 'failed' });
      },
    );
  };
  const requestOnce = useEffectEvent(request);
  useEffect(() => {
    if (now) requestOnce();
  }, [now]);
  const { uri } = state;
  useEffect(
    () => () => {
      if (uri) URL.revokeObjectURL(uri);
    },
    [uri],
  );
  if (wanted === undefined) return { status: 'none' };
  if (state.status === 'done' && state.photo && state.uri)
    return { status: 'done', photo: state.photo, uri: state.uri };
  return {
    status: state.status === 'done' ? 'failed' : state.status,
    make: () => {
      setState({ status: 'loading' });
      request();
    },
  };
}
