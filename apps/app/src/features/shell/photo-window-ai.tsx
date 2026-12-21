import { generateImagesAsync, loadPhoto, OfflineError, preparePhoto } from '@housekeeping/api';
import {
  IMAGE_EDIT_MAX_SIDE,
  IMAGE_STYLES,
  imageFailureNotice,
  type AiImageContext,
  type ImageStyle,
} from '@housekeeping/core';
import {
  Button,
  Chip,
  Photo,
  Row,
  Stack,
  SwitchRow,
  Text,
  useRevealOnShow,
  useTheme,
} from '@housekeeping/ui';
import { useEffect, useRef, useState } from 'react';
import { Pressable, View } from 'react-native';

import { DictationField } from '@/features/shell/dictation-field';
import { OFFLINE_EDIT_HINT, useOnlineOnly } from '@/features/shell/offline';
import { usePromptDictation } from '@/lib/use-prompt-dictation';

import { revokeLater } from './revoke-later';

// The tab "KI" of the photo window (spec 0040, REQ-004, REQ-005): a prompt (prefilled from the
// title, for a recipe with its main ingredients), style chips and, with an own photo, "Aktuelles
// Foto als Vorlage" (spec 0071, REQ-014). With the wish goes what the picture is for (spec 0052). "Erzeugen" brings three variants; a tap makes one the window's new image, which
// "Übernehmen" saves through the usual photo path. Variants are never stored (AC-012). While they
// are made the tiles pulse (spec 0045, REQ-005).

const STYLE_LABELS: Record<ImageStyle, string> = {
  glossy: 'Hochglanz',
  rustic: 'Rustikal',
  top: 'Von oben',
  close: 'Nah',
  bright: 'Hell',
};

const AI_IMAGE_FAILED_MESSAGE =
  'Die KI ist gerade nicht erreichbar. Bitte gleich noch einmal versuchen.';
const TEMPLATE_MISSING_MESSAGE =
  'Das aktuelle Foto lässt sich gerade nicht laden. Bitte gleich noch einmal versuchen.';

interface Variant {
  photo: Blob;
  uri: string;
}

/**
 * The entry's own photo itself (not its preview) as a JPEG of at most 1024 px, for "Aktuelles Foto
 * als Vorlage" (spec 0040, REQ-005; spec 0071, AC-021).
 */
async function templatePhoto(path: string): Promise<Blob> {
  const photo = await loadPhoto(path);
  if (!photo) throw new Error(TEMPLATE_MISSING_MESSAGE);
  return preparePhoto(photo, IMAGE_EDIT_MAX_SIDE);
}

export function PhotoWindowAi(props: {
  prompt: string;
  /** What the picture is for (spec 0052, REQ-003). */
  context: AiImageContext | undefined;
  /** The storage path of the entry's own photo; offers "Aktuelles Foto als Vorlage". */
  templatePath: string | undefined;
  /** An own picture as the template (spec 0074, REQ-012), prepared to at most 1024 px. */
  reference?: { photo: Blob; uri: string };
  onPickReference: () => void;
  onClearReference: () => void;
  /** With a mouse: "⌘V" or "Strg+V", for the hint to drag or paste the template. */
  dropHint?: string;
  /** A variant was tapped: it becomes the window's new image. */
  onPick: (photo: Blob) => void;
  testID: string;
}) {
  const online = useOnlineOnly();
  const theme = useTheme();
  const [prompt, setPrompt] = useState(props.prompt);
  const [styles, setStyles] = useState<ImageStyle[]>([]);
  const [fromPhoto, setFromPhoto] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [result, setResult] = useState<{ variants: Variant[]; failed: number }>();
  const [selected, setSelected] = useState<number>();
  const attempt = useRef(0);
  const id = props.testID;

  const shown = result?.variants;
  useEffect(
    () => () => {
      for (const variant of shown ?? []) revokeLater(variant.uri);
    },
    [shown],
  );
  useEffect(
    () => () => {
      attempt.current += 1;
    },
    [],
  );

  const toggleStyle = (style: ImageStyle) =>
    setStyles((current) =>
      current.includes(style) ? current.filter((entry) => entry !== style) : [...current, style],
    );

  const create = () => {
    if (prompt.trim() === '' || busy) return;
    attempt.current += 1;
    const mine = attempt.current;
    setBusy(true);
    setError(undefined);
    void (async () => {
      try {
        const image =
          props.reference?.photo ??
          (fromPhoto && props.templatePath ? await templatePhoto(props.templatePath) : undefined);
        const reply = await generateImagesAsync({
          prompt,
          styles,
          ...(image ? { image } : {}),
          ...(props.context ? { context: props.context } : {}),
        });
        if (mine !== attempt.current) return;
        setSelected(undefined);
        setResult({
          variants: reply.images.map((photo) => ({ photo, uri: URL.createObjectURL(photo) })),
          failed: reply.failed,
        });
      } catch (caught) {
        if (mine !== attempt.current) return;
        setError(
          caught instanceof OfflineError
            ? OFFLINE_EDIT_HINT
            : caught instanceof Error && caught.message === TEMPLATE_MISSING_MESSAGE
              ? TEMPLATE_MISSING_MESSAGE
              : AI_IMAGE_FAILED_MESSAGE,
        );
      } finally {
        if (mine === attempt.current) setBusy(false);
      }
    })();
  };

  const pick = (index: number) => {
    const variant = result?.variants[index];
    if (!variant) return;
    setSelected(index);
    props.onPick(variant.photo);
  };

  // Spec 0068, AC-013: "Erzeugen" while dictating takes the last words along.
  const dictation = usePromptDictation({ value: prompt, onChangeText: setPrompt, onSend: create });
  const failure = result ? imageFailureNotice(result.failed) : undefined;
  const disabled = online.disabled || busy;
  // What comes after "Erzeugen" scrolls into view, so it never hides behind the footer.
  const outcomeRef = useRevealOnShow(busy ? 'busy' : (error ?? result));
  return (
    <Stack gap={12}>
      <DictationField
        label="Was soll das Bild zeigen?"
        placeholder={
          fromPhoto || props.reference
            ? 'z. B. Text entfernen, sauberes Food-Foto'
            : 'z. B. Apfelkuchen'
        }
        value={prompt}
        onChangeText={setPrompt}
        dictation={dictation}
        multiline
        maxLength={1000}
        editable={!disabled}
        testID={`${id}-prompt`}
      />
      <Row gap={8} wrap>
        {IMAGE_STYLES.map((style) => (
          <Chip
            key={style}
            label={STYLE_LABELS[style]}
            selected={styles.includes(style)}
            onPress={() => toggleStyle(style)}
            disabled={disabled}
            testID={`${id}-style-${style}`}
          />
        ))}
      </Row>
      {props.templatePath && !props.reference ? (
        <SwitchRow
          label="Aktuelles Foto als Vorlage"
          description="Das Foto ist die Vorlage, z. B. um Text zu entfernen."
          value={fromPhoto}
          onValueChange={setFromPhoto}
          disabled={disabled}
          testID={`${id}-from-photo`}
        />
      ) : null}
      {props.reference ? (
        <Row gap={12}>
          <View testID={`${id}-reference-preview`}>
            <Photo source={{ uri: props.reference.uri }} width={56} height={56} alt="Vorlage" />
          </View>
          <Stack gap={0} style={{ flex: 1, minWidth: 0 }}>
            <Text variant="smallStrong">Eigene Vorlage</Text>
            <Text variant="small" color="muted">
              Geht mit dem Text an die KI.
            </Text>
          </Stack>
          <Button
            label="Entfernen"
            variant="link"
            size="sm"
            disabled={disabled}
            onPress={props.onClearReference}
            testID={`${id}-reference-remove`}
          />
        </Row>
      ) : null}
      {/* Spec 0171, REQ-011 (BL-08): "Erzeugen" right under the styles, beside the upload. */}
      <Row gap={8} wrap>
        <Button
          label={busy ? 'Wird erzeugt …' : result ? 'Neu erzeugen' : 'Erzeugen'}
          icon={result ? 'refresh-cw' : 'sparkles'}
          variant="secondary"
          size="sm"
          disabled={disabled || (prompt.trim() === '' && !dictation.pending)}
          hint={online.hint}
          onPress={dictation.send}
          testID={`${id}-create`}
        />
        {props.reference ? null : (
          <Button
            label="Vorlage hochladen"
            icon="image"
            variant="secondary"
            size="sm"
            disabled={disabled}
            hint={online.hint}
            onPress={props.onPickReference}
            testID={`${id}-reference`}
          />
        )}
      </Row>
      {props.dropHint && !props.reference ? (
        <Text variant="small" color="muted">
          {`Oder ein Bild hierher ziehen bzw. mit ${props.dropHint} einfügen – die KI nimmt es als Vorlage.`}
        </Text>
      ) : null}
      <View ref={outcomeRef} style={{ gap: 12 }}>
        {busy ? (
          <Row gap={8}>
            {[0, 1, 2].map((index) => (
              <View key={index} style={{ flex: 1 }}>
                <Photo
                  generating="Foto wird erzeugt"
                  aspectRatio={1}
                  testID={`${id}-generating-${index}`}
                />
              </View>
            ))}
          </Row>
        ) : result ? (
          <Row gap={8}>
            {result.variants.map((variant, index) => (
              <Pressable
                key={variant.uri}
                accessibilityRole="radio"
                accessibilityState={{ selected: index === selected }}
                accessibilityLabel={`Variante ${index + 1}`}
                onPress={() => pick(index)}
                testID={`${id}-variant-${index}`}
                style={{
                  flex: 1,
                  maxWidth: 140,
                  borderRadius: theme.shape.radius.tile,
                  borderWidth: 3,
                  borderColor: index === selected ? theme.colors.accent : 'transparent',
                  overflow: 'hidden',
                }}
              >
                <Photo
                  source={{ uri: variant.uri }}
                  aspectRatio={1}
                  alt={`Variante ${index + 1}`}
                />
              </Pressable>
            ))}
          </Row>
        ) : null}
        {busy ? (
          <Text variant="small" color="muted" testID={`${id}-busy`}>
            Die KI erzeugt drei Varianten … das dauert etwa zehn Sekunden.
          </Text>
        ) : result && selected === undefined ? (
          <Text variant="small" color="muted">
            Tippe eine Variante an, dann „Übernehmen“.
          </Text>
        ) : null}
        {failure ? (
          <Text variant="small" color="muted" testID={`${id}-failed`}>
            {failure}
          </Text>
        ) : null}
        {error ? (
          <Text variant="small" color="warn" testID={`${id}-error`}>
            {error}
          </Text>
        ) : null}
      </View>
    </Stack>
  );
}
