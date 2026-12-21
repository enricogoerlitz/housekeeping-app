import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  loadSearchIndex,
  resetSearchIndex,
  updateSearchIndex,
  useActiveHouseholdId,
  useSearchIndex,
} from '@housekeeping/api';
import { searchIndexError, searchIndexHint, searchIndexSummary } from '@housekeeping/core';
import { Button, Text, glassStyle, useTheme } from '@housekeeping/ui';
import { useEffect } from 'react';
import { View } from 'react-native';

import { useOnlineOnly } from '@/features/shell/offline';
import { features } from '@/lib/features';

// Spec 0078, REQ-003/REQ-005: the app has its changed entries made ready for the agent's search, at
// its start, when the agent opens and for the button; everywhere in the background.

/** The start of the app has the network and the processor first (AC-015). */
const START_DELAY_MS = 5000;
/** A device asks at its start at most this often. */
const START_EVERY_MS = 10 * 60_000;
const LINE_HEIGHT = 22;
const LINE_PADDING = 8;
const ASKED_KEY = 'housekeeping.search-index.v1';

/** Once per start and household, at most every ten minutes per device (AC-015). */
export function useSearchIndexAtStart(): void {
  const householdId = useActiveHouseholdId();
  const { disabled: offline } = useOnlineOnly();
  useEffect(() => {
    if (!features.aiAgent || offline) return;
    const timer = setTimeout(async () => {
      const stored = await AsyncStorage.getItem(ASKED_KEY).catch(() => null);
      const [id, at] = (stored ?? '').split('|');
      const since = Date.now() - Number(at);
      if (id === householdId && since >= 0 && since < START_EVERY_MS) return;
      await AsyncStorage.setItem(ASKED_KEY, `${householdId}|${Date.now()}`).catch(() => undefined);
      await updateSearchIndex('run');
    }, START_DELAY_MS);
    return () => clearTimeout(timer);
  }, [householdId, offline]);
}

/** Sign-out: no household of this person stays on the device. */
export function clearSearchIndex(): void {
  resetSearchIndex();
  void AsyncStorage.removeItem(ASKED_KEY).catch(() => undefined);
}

/**
 * The narrow line at the top of the agent (AC-011): what is being prepared, or what is missing with
 * "Jetzt starten"; nothing while everything is current. It lies over the chat, so nothing moves
 * when it goes. Opening the agent starts a run.
 */
export function SearchIndexLine() {
  const theme = useTheme();
  const online = useOnlineOnly();
  const { running, status } = useSearchIndex(useActiveHouseholdId());
  useEffect(() => {
    if (!online.disabled) void updateSearchIndex('run');
  }, [online.disabled]);
  const hint = searchIndexHint(status, running);
  if (!hint || online.disabled) return null;
  return (
    <View style={{ height: 0, zIndex: 1 }} pointerEvents="box-none">
      <View
        testID="agent-search-index"
        accessibilityLiveRegion="polite"
        // In the gap under the title; the button's touch area reaches beyond the line.
        style={{
          position: 'absolute',
          top: -LINE_HEIGHT / 2,
          left: -LINE_PADDING,
          height: LINE_HEIGHT,
          flexDirection: 'row',
          alignItems: 'center',
          gap: 4,
          paddingHorizontal: LINE_PADDING,
          borderRadius: LINE_HEIGHT / 2,
          ...glassStyle(theme.colors.bg),
        }}
      >
        <Text variant="caption" color="muted">
          {hint.start ? `${hint.text} ·` : hint.text}
        </Text>
        {hint.start ? (
          <View style={{ height: LINE_HEIGHT, justifyContent: 'center' }}>
            <Button
              label="Jetzt starten"
              variant="link"
              size="sm"
              onPress={() => void updateSearchIndex('retry')}
              testID="agent-search-index-start"
            />
          </View>
        ) : null}
      </View>
    </View>
  );
}

/** "Einstellungen → KI" (AC-010): always the state, the last error and the same button. */
export function SearchIndexSettings() {
  const online = useOnlineOnly();
  const householdId = useActiveHouseholdId();
  const { running, status, unreachable } = useSearchIndex(householdId);
  useEffect(() => {
    if (!online.disabled) void loadSearchIndex();
  }, [householdId, online.disabled]);
  const error = status && !running ? searchIndexError(status) : undefined;
  return (
    <View style={{ gap: 8, alignItems: 'flex-start' }} testID="settings-search-index">
      <Text variant="smallStrong">Suche des KI-Agenten</Text>
      <Text testID="search-index-summary">
        {(running ? searchIndexHint(status, running)?.text : undefined) ??
          (status
            ? searchIndexSummary(status)
            : unreachable
              ? 'Stand unbekannt'
              : 'Wird geprüft …')}
      </Text>
      {error ? (
        <Text variant="small" color="warn" testID="search-index-error">
          {error}
        </Text>
      ) : null}
      {unreachable && !running ? (
        <Text variant="small" color="warn">
          Der Dienst ist gerade nicht erreichbar.
        </Text>
      ) : null}
      <Text variant="small" color="muted">
        So viele Rezepte, Restaurants und Aktivitäten findet der KI-Agent nach ihrer Bedeutung.
        Geänderte kommen beim Start der App und beim Öffnen des KI-Agenten von selbst dazu.
      </Text>
      <Button
        label="Jetzt aktualisieren"
        icon="refresh-cw"
        size="sm"
        variant="secondary"
        disabled={online.disabled || running}
        hint={online.hint}
        onPress={() => void updateSearchIndex('retry')}
        testID="search-index-update"
      />
    </View>
  );
}
