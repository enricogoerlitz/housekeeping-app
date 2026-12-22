import { useAppView } from '@housekeeping/api';
import type { Origin } from '@housekeeping/core';
import { Fab, TAB_BAR_HEIGHT, useBottomInset, useKeyboard } from '@housekeeping/ui';

import { useSearchIndexAtStart } from '@/features/ai-agent/search-index';
import { AppSidebar } from '@/features/shell/app-sidebar';
import { ExperienceTabs } from '@/features/shell/experience-tabs';
import { navFor } from '@/features/shell/nav-items';
import { useAssistant } from '@/lib/assistant';
import { useDocumentTitle } from '@/lib/document-title';
import { features } from '@/lib/features';

const SECTION_OF_KEY: Record<string, Origin> = {
  index: 'uebersicht',
  rezepte: 'essen',
  kalender: 'kalender',
  liste: 'liste',
  haushalt: 'haushalt',
  agent: 'agent',
};

const SCREENS = [
  { name: 'index', title: 'Übersicht' },
  { name: '(essen)', title: 'Erleben' },
  { name: 'kalender', title: 'Kalender' },
  { name: '(liste)', title: 'Liste' },
  { name: 'haushalt', title: 'Haushalt' },
  // Not in the tab bar: "Verwalten" with its pages, and the personal settings.
  { name: 'verwalten', title: 'Verwalten' },
  { name: '(reisetaschen)', title: 'Reisetaschen' },
  { name: 'reisen', title: 'Urlaub & Reisen' },
  { name: '(artikel)', title: 'Artikel' },
  { name: '(maerkte)', title: 'Märkte & Bereiche' },
  { name: 'dauerposten', title: 'Dauerposten' },
  { name: 'ki-agent', title: 'KI-Agent' },
  { name: 'mitglieder', title: 'Haushalt & Mitglieder' },
  { name: 'aufgabe-verlauf', title: 'Verlauf' },
  { name: 'feedback', title: 'Feedback' },
  { name: 'einstellungen', title: 'Einstellungen' },
] as const;

/** Zuhause: the household's tabs in the shared frame (spec 0110, task 0). */
export default function TabsLayout() {
  useSearchIndexAtStart();
  // Spec 0194, REQ-013 (Y11-11): each page has its own title in the browser.
  useDocumentTitle();
  const view = useAppView();
  return (
    <ExperienceTabs
      sectionOfKey={SECTION_OF_KEY}
      nav={navFor(view)}
      screens={SCREENS}
      renderSidebar={(props) => <AppSidebar {...props} />}
      renderAboveBar={(activeKey) => <AssistantFab activeKey={activeKey} />}
      // Review 03.12.: the agent says it above its own field; a second note on top moved its header.
      hideOfflineNote={(segments) => segments.includes('ki-agent')}
    />
  );
}

/** The assistant button over the tab bar on phones. */
function AssistantFab(props: { activeKey: string }) {
  const assistant = useAssistant();
  const bottom = useBottomInset();
  // While typing neither the tab bar nor the assistant button take room (spec 0032, AC-001).
  const keyboard = useKeyboard();
  // On the list the assistant entry sits in the input bar, so the thumb zone stays free. A panel
  // at the bottom (the day window) hides it, so it covers none of its controls.
  if (
    !features.ai ||
    props.activeKey === 'liste' ||
    assistant.buttonHidden ||
    (keyboard.open && !keyboard.expected)
  )
    return null;
  return (
    <Fab
      icon="sparkles"
      label="Assistent"
      onPress={() => assistant.open()}
      bottom={TAB_BAR_HEIGHT + bottom + 14}
    />
  );
}
