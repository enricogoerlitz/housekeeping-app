import { useArticlesById, useToday } from '@housekeeping/api';
import { recipePdfContent, type Id, type Recipe, type RecipePdfContent } from '@housekeeping/core';
import { DEFAULT_THEME_ID, Stack, Text, ThemeProvider } from '@housekeeping/ui';
import { useIsFocused } from 'expo-router';
import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { View } from 'react-native';

// Spec 0197, REQ-009 (D11-08): ⌘P on a recipe prints the recipe, not the app around it. The page
// puts a copy of the recipe, made of the same content as its PDF (spec 0164), into #print-root;
// index.html shows only that copy in print and hides it on screen.

/** The width of the amounts, as in the list of ingredients on the page. */
const AMOUNT_WIDTH = 96;

export function RecipePrint(props: { recipe: Recipe; variantId?: Id; servings: number }) {
  // Only the page on screen: a recipe page under another one prints nothing.
  const focused = useIsFocused();
  const articlesById = useArticlesById();
  const today = useToday();
  // Filled while detached; on the page only while this page is the one shown.
  const [root] = useState(() => {
    const element = document.createElement('div');
    element.id = 'print-root';
    return element;
  });
  useEffect(() => {
    if (!focused || document.getElementById('print-root')) return;
    document.body.append(root);
    return () => root.remove();
  }, [focused, root]);
  const content = recipePdfContent({
    recipe: props.recipe,
    articleName: (id) => articlesById[id]?.name ?? '',
    variantId: props.variantId,
    servings: props.servings,
    today,
  });
  // Paper is light, whatever the screen shows (as the PDF, spec 0164, decision 4).
  return createPortal(
    <ThemeProvider themeId={DEFAULT_THEME_ID} mode="light">
      <RecipePrintContent content={content} />
    </ThemeProvider>,
    root,
  );
}

function RecipePrintContent(props: { content: RecipePdfContent }) {
  const { content } = props;
  return (
    <View testID="recipe-print" style={{ gap: 20 }}>
      <Stack gap={6}>
        <Text variant="title" heading>
          {content.title}
        </Text>
        {content.facts ? (
          <Text variant="small" color="muted">
            {content.facts}
          </Text>
        ) : null}
        {content.description ? <Text>{content.description}</Text> : null}
      </Stack>
      {content.ingredients.some((group) => group.lines.length > 0) ? (
        <Stack gap={8}>
          <Text variant="heading" heading>
            Zutaten
          </Text>
          {content.ingredients.map((group, at) => (
            <View key={at} style={{ gap: 2, paddingLeft: Math.max(0, group.level - 1) * 16 }}>
              {group.heading ? <Text variant="bodyStrong">{group.heading}</Text> : null}
              {group.lines.map((line, index) => (
                <View key={index} style={{ flexDirection: 'row', gap: 12 }}>
                  <Text variant="bodyStrong" style={{ width: AMOUNT_WIDTH }}>
                    {line.amount}
                  </Text>
                  <Text style={{ flex: 1 }}>{line.text}</Text>
                </View>
              ))}
            </View>
          ))}
        </Stack>
      ) : null}
      {content.steps.length > 0 ? (
        <Stack gap={8}>
          <Text variant="heading" heading>
            Zubereitung
          </Text>
          {content.leadTime ? <Text color="muted">{content.leadTime}</Text> : null}
          {content.steps.map((step, index) => (
            <View key={index} style={{ flexDirection: 'row', gap: 12 }}>
              <Text variant="bodyStrong" style={{ width: 24 }}>
                {`${index + 1}.`}
              </Text>
              <Text style={{ flex: 1 }}>{step}</Text>
            </View>
          ))}
        </Stack>
      ) : null}
      {content.notes ? (
        <Stack gap={8}>
          <Text variant="heading" heading>
            Notizen
          </Text>
          <Text>{content.notes}</Text>
        </Stack>
      ) : null}
      {content.links.length > 0 ? (
        <Stack gap={8}>
          <Text variant="heading" heading>
            Links
          </Text>
          {content.links.map((link) => (
            <Text key={link}>{link}</Text>
          ))}
        </Stack>
      ) : null}
      <Text variant="caption" color="muted">
        {content.footer}
      </Text>
    </View>
  );
}
