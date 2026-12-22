import { useAgentProposalData } from '@housekeeping/api';
import {
  ingredientArticleName,
  newRecipe,
  normalizeText,
  parseAmount,
  type AgentExtra,
  type RecipeDraftReply,
} from '@housekeeping/core';
import { Badge, Button, Icon, Photo, Surface, Text, useTheme } from '@housekeeping/ui';
import { useState } from 'react';
import { View } from 'react-native';

import { draftPhoto, handOverNewRecipe, rememberAskedTitle } from '@/features/recipes/ai-draft';
import { toastUnreadLinks, useDraftInput } from '@/features/recipes/ai-fill';
import { useOpenRecipe } from '@/features/recipes/navigation';
import { createUnlessKnown } from '@/features/shell/known-entries';

import { useDraftPhoto } from './agent-draft-photo';
import { useDecline } from './agent-decline';
import { AgentEntities } from './agent-entities';
import { useAgentOpen } from './agent-open-context';
import {
  IMAGE_FAILED,
  IMAGE_GENERATING,
  MakeImageButton,
} from '@/features/recipes/make-image-button';
import { useDraftImage } from './use-draft-image';

// Spec 0067, REQ-010: a recipe draft of the agent in the chat — title, portions, time and the
// ingredients, each marked "neu" when the household's catalogue does not have it (the same
// matching as "Mit KI ausfüllen"). "Prüfen und anlegen" opens the known recipe editor in draft
// mode; nothing is saved before "Anlegen" there. A photo taken in the chat goes along, otherwise
// the photo of the page, as "Mit KI ausfüllen" does without "Foto generieren". Spec 0075, REQ-017:
// several drafts of one answer each have their own image, made at once only when the person wanted
// one. REQ-030: a button on the preview makes one, or a new one, for any draft not yet saved.

const MAX_SHOWN = 12;
const PREVIEW = 64;

/** The recipe each draft became with "Prüfen und anlegen", while the page is open. */
const handedRecipes = new WeakMap<RecipeDraftReply, string>();
const sameTitle = (a: string, b: string) => normalizeText(a) === normalizeText(b);

export function AgentRecipeDraftCard(props: {
  extra: Extract<AgentExtra, { kind: 'recipe_draft' }>;
  loaded: boolean;
  /** The local copies of the question's photos, as templates of the image. */
  photos: readonly string[];
  /** The only draft of its answer: the photo taken in the chat is its. */
  alone: boolean;
  /** Security check G3: another draft of the answer brings an image wish; this one makes it on a tap. */
  imageOnTap: boolean;
  testID: string;
}) {
  const { extra, testID } = props;
  const { reply } = extra;
  const theme = useTheme();
  const toInput = useDraftInput();
  const openRecipe = useOpenRecipe();
  const openEntry = useAgentOpen();
  const taken = useDraftPhoto();
  const image = useDraftImage(extra, {
    loaded: props.loaded,
    photos: props.photos,
    onTap: props.imageOnTap,
  });
  // REQ-030: the newer of the image made here and the photo taken in the chat is the draft's.
  const [newest, setNewest] = useState({ taken, made: image.made, madeWins: !!image.made });
  if (newest.taken !== taken || newest.made !== image.made)
    setNewest({ taken, made: image.made, madeWins: newest.made !== image.made && !!image.made });
  const own = props.alone ? taken : undefined;
  const chatPhoto = newest.madeWins ? (image.made ?? own) : (own ?? image.made);
  const [opening, setOpening] = useState(false);
  // In state too: the compiler keeps what it once read from the map.
  const [handedId, setHandedId] = useState(() => handedRecipes.get(reply));
  const data = useAgentProposalData();
  // Preview 28.11.: once the draft is a recipe (saved here, or one of that title when the chat
  // is opened later) the card opens it instead of drafting again.
  const saved =
    (handedId ? data?.recipes.find((recipe) => recipe.id === handedId) : undefined) ??
    (data ? data.recipes.find((recipe) => sameTitle(recipe.title, reply.draft.title)) : undefined);
  // The rows as the editor will show them (catalogue matching).
  const input = toInput(reply);
  const { draft } = reply;
  const rows = input.ingredients ?? [];
  const fresh = rows.filter((row) => row.article?.kind !== 'article').length;
  const meta = [
    `${draft.servings} ${draft.servings === 1 ? 'Portion' : 'Portionen'}`,
    draft.totalMinutes ? `${draft.totalMinutes} Min.` : '',
    fresh > 0 ? `${fresh} neu im Katalog` : 'alles im Katalog',
  ]
    .filter(Boolean)
    .join(' · ');

  const check = async () => {
    if (opening) return;
    setOpening(true);
    const handed = toInput(reply);
    const sourceUrl = chatPhoto === own ? own?.sourceUrl : undefined;
    if (sourceUrl)
      handed.links = [...(handed.links ?? []), { url: sourceUrl, label: 'Fotoquelle' }];
    const recipe = newRecipe({
      id: crypto.randomUUID(),
      kind: 'recipe',
      title: handed.title ?? draft.title,
      servings: draft.servings,
      createdAt: new Date().toISOString(),
    });
    const photo =
      chatPhoto?.photo ?? (await draftPhoto(reply, { generatePhoto: false })).photo ?? undefined;
    handOverNewRecipe(recipe, handed, photo);
    rememberAskedTitle(recipe.id, recipe.title);
    handedRecipes.set(reply, recipe.id);
    setHandedId(recipe.id);
    setOpening(false);
    openRecipe(recipe.id);
    toastUnreadLinks(reply.sources);
  };

  // Spec 0076, REQ-008: asked before the draft opens, not again on its "Speichern".
  const checkUnlessKnown = () =>
    createUnlessKnown({
      kind: 'recipe',
      name: input.title ?? draft.title,
      onCreate: () => void check(),
      onOpen: (id) => openEntry({ kind: 'recipe', id }),
    });

  const decline = useDecline(draft.title, testID);
  if (decline.line) return decline.line;
  return (
    <Surface testID={testID} style={{ gap: 10 }}>
      <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
        <View testID={`${testID}-preview`} style={{ width: PREVIEW, height: PREVIEW }}>
          {image.status === 'loading' ? (
            <Photo
              generating={IMAGE_GENERATING}
              width={PREVIEW}
              height={PREVIEW}
              radius={theme.shape.radius.control}
              testID={`${testID}-image`}
            />
          ) : chatPhoto ? (
            <Photo
              source={{ uri: chatPhoto.uri }}
              width={PREVIEW}
              height={PREVIEW}
              radius={theme.shape.radius.control}
              alt="Foto zum Entwurf"
            />
          ) : (
            <View
              style={{
                width: PREVIEW,
                height: PREVIEW,
                borderRadius: theme.shape.radius.control,
                backgroundColor: theme.colors.surfaceSunken,
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Icon name="chef-hat" color="muted" />
            </View>
          )}
          {/* The pulsing sparkle stands for the button while the image is made. */}
          {!saved && image.status !== 'loading' ? (
            <View style={{ position: 'absolute', right: 4, bottom: 4 }}>
              <MakeImageButton
                label={chatPhoto ? 'Neues Bild mit KI erzeugen' : undefined}
                onPress={image.make}
                testID={`${testID}-make-image`}
              />
            </View>
          ) : null}
        </View>
        <View style={{ flex: 1, gap: 2 }}>
          <Text variant="caption" color="muted">
            Rezeptentwurf
          </Text>
          <Text variant="bodyStrong" heading level={2} testID={`${testID}-title`}>
            {draft.title}
          </Text>
          <Text variant="small" color="muted" testID={`${testID}-meta`}>
            {meta}
          </Text>
        </View>
      </View>
      {image.status === 'failed' && !saved ? (
        <Text variant="small" color="warn" testID={`${testID}-image-failed`}>
          {IMAGE_FAILED}
        </Text>
      ) : null}
      <View style={{ gap: 4 }} testID={`${testID}-ingredients`}>
        {rows.slice(0, MAX_SHOWN).map((row, index) => (
          <View
            key={index}
            style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}
            testID={`${testID}-ingredient-${index}`}
          >
            <Text variant="small" color="muted" style={{ minWidth: 64 }}>
              {row.amountText}
            </Text>
            <Text variant="small" style={{ flexShrink: 1 }}>
              {/* Spec 0204, AC-009 (K12-05): „1 Zwiebel“ as on the recipe page, not „1 Zwiebeln“. */}
              {ingredientArticleName(row.name ?? '', parseAmount(row.amountText ?? ''))}
            </Text>
            {row.article?.kind !== 'article' ? (
              <Badge label="neu" tone="accent" testID={`${testID}-new-${index}`} />
            ) : null}
          </View>
        ))}
        {rows.length > MAX_SHOWN ? (
          <Text variant="small" color="muted">
            und {rows.length - MAX_SHOWN} weitere
          </Text>
        ) : null}
      </View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 10 }}>
        {saved ? (
          <Button
            label="Öffnen"
            icon="arrow-right"
            variant="secondary"
            size="sm"
            onPress={() => openEntry({ kind: 'recipe', id: saved.id })}
            accessibilityLabel={`${saved.title} öffnen`}
            testID={`${testID}-open`}
          />
        ) : (
          <>
            <Button
              label="Prüfen und anlegen"
              icon="pencil"
              size="sm"
              disabled={opening || image.status === 'loading'}
              onPress={checkUnlessKnown}
              testID={`${testID}-check`}
            />
            {decline.button}
          </>
        )}
      </View>
      {saved ? (
        <AgentEntities
          extra={{
            kind: 'entities',
            id: `${testID}-saved`,
            items: [{ kind: 'recipe', id: saved.id }],
          }}
          testID={`${testID}-saved`}
        />
      ) : null}
    </Surface>
  );
}
