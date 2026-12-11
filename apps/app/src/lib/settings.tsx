import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  parseFoldedGroups,
  parseListSorts,
  parseListViews,
  parsePartnerRests,
  parseSportPersonFilters,
  parseTimerRun,
  parseTimerTemplates,
  type FoldedGroups,
  type ListSorts,
  type ListViews,
  type PartnerRest,
  type SportPersonFilter,
  type TimerRun,
  type TimerTemplate,
} from '@housekeeping/core';
import { DEFAULT_THEME_ID, isThemeId, type ColorMode, type ThemeId } from '@housekeeping/ui';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { useColorScheme } from 'react-native';

// Settings that live only on this device (never synced): theme, appearance and the AI switches.

export type AppearancePreference = 'system' | 'light' | 'dark';

export interface LocalSettings {
  themeId: ThemeId;
  appearance: AppearancePreference;
  /** AI search in the recipe search field. Off until the user switches it on. */
  aiSearch: boolean;
  /** AI suggestions while creating articles and recipes. Off until the user switches it on. */
  aiAssist: boolean;
  /** The iOS tip "Zum Home-Bildschirm" was closed; it is shown only until then. */
  installHintDismissed: boolean;
  /** The sort chosen last per list; a restart keeps it, filters and search not (spec 0036). */
  listSorts: ListSorts;
  /** "Kacheln" or "Liste" per area (spec 0038, REQ-001). */
  listViews: ListViews;
  /** "Auswahlmodus" of "Erleben": ⊕/✓ on tiles and pages until switched off (spec 0070, AC-036). */
  selectionMode: boolean;
  /** Folded ingredient groups per recipe (spec 0077, REQ-002); emptied at sign-out. */
  foldedGroups: FoldedGroups;
  /** The entry beside the agent's chat, in px; undefined: the usual width (spec 0075, REQ-016). */
  agentPanelWidth?: number;
  /** Sport's Zirkel-Timer templates, the one started last first (spec 0131, REQ-005). */
  timerTemplates: TimerTemplate[];
  /** Sport's running timer, read back after a reload (spec 0131, REQ-006). */
  timerRun?: TimerRun;
  /** „Ton trotz Stummschalter“ (spec 0131, REQ-009): the iPhone's audio session `playback`. */
  timerSoundWhenMuted: boolean;
  /** Sport's person filter per signed-in member, „Alle“ unless chosen (spec 0137, REQ-006). */
  sportPersonFilters: Record<string, SportPersonFilter>;
  /** The rests of others captured on this device (spec 0143, REQ-008), beside `timerRun`. */
  timerRests: PartnerRest[];
}

const STORAGE_KEY = 'housekeeping.settings.v1';
const defaults: LocalSettings = {
  themeId: DEFAULT_THEME_ID,
  appearance: 'system',
  aiSearch: false,
  aiAssist: false,
  installHintDismissed: false,
  listSorts: {},
  listViews: {},
  selectionMode: false,
  foldedGroups: {},
  timerTemplates: parseTimerTemplates(undefined),
  timerSoundWhenMuted: false,
  sportPersonFilters: {},
  timerRests: [],
};

const withTimerRun = (run: TimerRun | undefined) => (run ? { timerRun: run } : {});

/**
 * Stored values are untrusted: anything unknown falls back to the default, anything retired (the
 * household row's switch, spec 0054) is dropped and not written again.
 */
function parseSettings(raw: string | null): LocalSettings {
  if (!raw) return defaults;
  try {
    const value: unknown = JSON.parse(raw);
    if (typeof value !== 'object' || value === null) return defaults;
    const record = value as Record<string, unknown>;
    return {
      themeId: isThemeId(record.themeId) ? record.themeId : defaults.themeId,
      appearance:
        record.appearance === 'light' ||
        record.appearance === 'dark' ||
        record.appearance === 'system'
          ? record.appearance
          : defaults.appearance,
      aiSearch: record.aiSearch === true,
      aiAssist: record.aiAssist === true,
      installHintDismissed: record.installHintDismissed === true,
      listSorts: parseListSorts(record.listSorts),
      listViews: parseListViews(record.listViews),
      selectionMode: record.selectionMode === true,
      foldedGroups: parseFoldedGroups(record.foldedGroups),
      ...(typeof record.agentPanelWidth === 'number' && Number.isFinite(record.agentPanelWidth)
        ? { agentPanelWidth: record.agentPanelWidth }
        : {}),
      timerTemplates: parseTimerTemplates(record.timerTemplates),
      timerSoundWhenMuted: record.timerSoundWhenMuted === true,
      sportPersonFilters: parseSportPersonFilters(record.sportPersonFilters),
      timerRests: parsePartnerRests(record.timerRests),
      ...withTimerRun(parseTimerRun(record.timerRun)),
    };
  } catch {
    return defaults;
  }
}

interface SettingsContextValue extends LocalSettings {
  /** The colour mode in effect after resolving "system". */
  mode: ColorMode;
  update: (patch: Partial<LocalSettings>) => void;
}

const SettingsContext = createContext<SettingsContextValue | undefined>(undefined);

export function SettingsProvider(props: { children: ReactNode }) {
  const [settings, setSettings] = useState<LocalSettings | undefined>(undefined);
  const systemScheme = useColorScheme();

  useEffect(() => {
    let cancelled = false;
    AsyncStorage.getItem(STORAGE_KEY)
      .then((raw) => {
        if (!cancelled) setSettings(parseSettings(raw));
      })
      .catch(() => {
        // Storage can be unavailable (private mode); the app then runs with defaults.
        if (!cancelled) setSettings(defaults);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const update = useCallback((patch: Partial<LocalSettings>) => {
    setSettings((current) => {
      const next = { ...(current ?? defaults), ...patch };
      AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(next)).catch(() => undefined);
      return next;
    });
  }, []);

  const value = useMemo<SettingsContextValue | undefined>(() => {
    if (!settings) return undefined;
    const mode: ColorMode =
      settings.appearance === 'system'
        ? systemScheme === 'dark'
          ? 'dark'
          : 'light'
        : settings.appearance;
    return { ...settings, mode, update };
  }, [settings, systemScheme, update]);

  // Nothing is rendered until the stored theme is known, so the app never flashes the wrong theme.
  if (!value) return null;
  return <SettingsContext.Provider value={value}>{props.children}</SettingsContext.Provider>;
}

export function useSettings(): SettingsContextValue {
  const value = useContext(SettingsContext);
  if (!value) throw new Error('useSettings must be used inside SettingsProvider');
  return value;
}
