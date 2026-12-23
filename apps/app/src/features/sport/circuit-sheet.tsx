import { useCircuitTemplates } from '@housekeeping/api';
import {
  CIRCUIT_LIMITS,
  CIRCUIT_NAME_MAX,
  CircuitConfigSchema,
  circuitDurationS,
  circuitTemplateNamed,
  DEFAULT_CIRCUIT,
  formatTimerSeconds,
  sameCircuit,
  stepSeconds,
  templateSummary,
  timerClock,
  type CircuitConfig,
} from '@housekeeping/core';
import {
  Button,
  Disclosure,
  GroupLabel,
  Icon,
  IconButton,
  List,
  ListRow,
  Menu,
  Row,
  Sheet,
  Stack,
  SwitchRow,
  Text,
  TextField,
} from '@housekeeping/ui';
import { useEffect, useRef, useState } from 'react';
import { ScrollView, View, type HostInstance } from 'react-native';

import { confirmFirst, discardFirst } from '@/features/shell/confirm-dialog';
import { useOnlineOnly } from '@/features/shell/offline';

import { useSportTimer } from './timer-context';
import { canSoundWhenMuted } from './timer-sound';

type TimeKey = 'workS' | 'restS' | 'roundRestS' | 'countdownS';
type CountKey = 'rounds' | 'stations';

/**
 * „Zirkel-Timer“ (spec 0131, REQ-002, REQ-005, REQ-009): the templates on top, the most recently
 * started first; the settings with − and +; the honest word on sound. „Starten“ in the head.
 */
export function CircuitSheet(props: {
  visible: boolean;
  /** The training that gets the time at the end (spec 0234, REQ-006). */
  workoutId?: string;
  onClose: () => void;
}) {
  const setup = useCircuitSetup(props.workoutId);
  // Spec 0170, AC-018 (SP-07): opened from ⋯, the menu gives the focus back to its button once it
  // has faded out. react-native-web's focus trap then focuses the window's first element and,
  // when that one had the focus already, its last one (the sound switch), scrolling the window
  // to its end. The form takes the focus quietly before, so the trap stays at the top.
  const top = useRef<HostInstance>(null);
  useEffect(() => {
    const node = top.current as unknown;
    if (props.visible && typeof HTMLElement !== 'undefined' && node instanceof HTMLElement) {
      node.focus({ preventScroll: true });
    }
  }, [props.visible]);
  return (
    <Sheet
      visible={props.visible}
      onClose={() => discardFirst(setup.typed, props.onClose, 'circuit-discard')}
      title="Zirkel-Timer"
      size="l"
      testID="circuit-sheet"
      actions={{
        primary: {
          label: 'Starten',
          icon: 'play',
          disabled: !setup.valid,
          onPress: () => {
            setup.start();
            props.onClose();
          },
          testID: 'circuit-start',
        },
      }}
    >
      <View ref={top} tabIndex={-1}>
        {setup.form}
      </View>
    </Sheet>
  );
}

/**
 * The circuit setup inline on the timer page, without a running timer (spec 0152, REQ-011): the
 * same form as the sheet, „Starten“ below it.
 */
export function CircuitSetup() {
  const setup = useCircuitSetup();
  return (
    <ScrollView
      style={{ flex: 1 }}
      contentContainerStyle={{ paddingBottom: 16 }}
      testID="circuit-setup"
    >
      <Stack gap={20}>
        {setup.form}
        <Button
          label="Starten"
          icon="play"
          full
          disabled={!setup.valid}
          onPress={setup.start}
          testID="circuit-start"
        />
      </Stack>
    </ScrollView>
  );
}

/** The state and form body shared by the sheet and the timer page. */
function useCircuitSetup(workoutId?: string) {
  const timer = useSportTimer();
  const household = useCircuitTemplates();
  const online = useOnlineOnly();
  const first = timer.templates[0];
  const [config, setConfig] = useState<CircuitConfig>(first?.config ?? DEFAULT_CIRCUIT);
  const [name, setName] = useState(first?.name ?? '');
  // Spec 0156, REQ-003 (R-22): the template whose values the form shows; a change leaves it.
  const [chosen, setChosen] = useState<string | undefined>(first?.id);
  const valid = CircuitConfigSchema.safeParse(config).success;
  // Spec 0200, REQ-003 (SC11-03): a typed name or station name asks before it is discarded.
  // A template picked is no typing; only the text fields count.
  const [typed, setTyped] = useState(false);
  const set = (patch: Partial<CircuitConfig>) => {
    setChosen(undefined);
    setConfig((current) => ({ ...current, ...patch }));
  };

  const time = (key: TimeKey, label: string) => (
    <StepperRow
      label={label}
      value={formatTimerSeconds(config[key])}
      onLess={() =>
        set({
          [key]: stepSeconds(config[key], -1, CIRCUIT_LIMITS[key].min, CIRCUIT_LIMITS[key].max),
        })
      }
      onMore={() =>
        set({
          [key]: stepSeconds(config[key], 1, CIRCUIT_LIMITS[key].min, CIRCUIT_LIMITS[key].max),
        })
      }
      lessDisabled={config[key] <= CIRCUIT_LIMITS[key].min}
      moreDisabled={config[key] >= CIRCUIT_LIMITS[key].max}
      testID={`circuit-${key}`}
    />
  );
  const count = (key: CountKey, label: string) => (
    <StepperRow
      label={label}
      value={String(config[key])}
      onLess={() => set({ [key]: Math.max(CIRCUIT_LIMITS[key].min, config[key] - 1) })}
      onMore={() => set({ [key]: Math.min(CIRCUIT_LIMITS[key].max, config[key] + 1) })}
      lessDisabled={config[key] <= CIRCUIT_LIMITS[key].min}
      moreDisabled={config[key] >= CIRCUIT_LIMITS[key].max}
      testID={`circuit-${key}`}
    />
  );

  const settled = { ...config, stationNames: config.stationNames.slice(0, config.stations) };
  // The tap starts the sound too (iOS plays only after a gesture).
  const start = () => timer.startCircuit(settled, name, workoutId);

  // Spec 0234, REQ-004: always there, so nothing moves while a name is typed.
  const known = circuitTemplateNamed(household, name);
  const saved = known !== undefined && sameCircuit(known.config, settled);
  const save = (
    <Button
      label={known && !saved ? `Vorlage „${known.name}“ ändern` : 'Als Vorlage speichern'}
      icon="bookmark"
      variant="secondary"
      disabled={online.disabled || !valid || name.trim() === '' || saved}
      hint={
        online.hint ??
        (name.trim() === ''
          ? 'Mit einem Namen'
          : saved
            ? 'Ist gespeichert, auf allen Geräten'
            : undefined)
      }
      onPress={() => {
        setTyped(false);
        timer.saveTemplate(settled, name);
      }}
      testID="circuit-save-template"
    />
  );

  const form = (
    <Stack gap={20}>
      {timer.templates.length > 0 ? (
        <Stack gap={8}>
          <GroupLabel>Vorlagen</GroupLabel>
          <List>
            {timer.templates.map((template) => {
              const title = template.name || templateSummary(template.config);
              const isChosen = template.id === chosen;
              return (
                <ListRow
                  key={template.id}
                  title={title}
                  subtitle={
                    [
                      template.name && template.name !== templateSummary(template.config)
                        ? templateSummary(template.config)
                        : undefined,
                      template.source === 'device' ? 'nur auf diesem Gerät' : undefined,
                    ]
                      .filter(Boolean)
                      .join(' · ') || undefined
                  }
                  accessibilityLabel={isChosen ? `${title}, gewählt` : title}
                  selected={isChosen}
                  trailing={
                    isChosen ? (
                      <View testID={`circuit-template-${template.id}-chosen`}>
                        <Icon name="check" size={18} />
                      </View>
                    ) : undefined
                  }
                  onPress={() => {
                    setConfig(template.config);
                    setName(template.name);
                    setChosen(template.id);
                  }}
                  // No trash in the row (DESIGN.md, „Löschen“; spec 0156, R-22): ⋯ › „Löschen“,
                  // which asks first (spec 0152, AC-026); one of the household needs the network.
                  controls={
                    <Menu<'delete'>
                      trigger="icon"
                      icon="ellipsis"
                      label="Mehr"
                      accessibilityLabel={`Mehr zu ${title}`}
                      options={[
                        {
                          value: 'delete',
                          label: 'Löschen',
                          ...(template.source === 'household'
                            ? { disabled: online.disabled, hint: online.hint }
                            : {}),
                        },
                      ]}
                      onChange={() =>
                        confirmFirst({
                          title: `Zirkel-Vorlage „${title}“ löschen?`,
                          ...(template.source === 'household'
                            ? {
                                message:
                                  'Sie gehört dem Haushalt und ist dann auf allen Geräten weg.',
                              }
                            : {}),
                          confirmLabel: 'Löschen',
                          needsNetwork: template.source === 'household',
                          onConfirm: () => {
                            if (chosen === template.id) setChosen(undefined);
                            timer.removeTemplate(template);
                          },
                          testID: 'circuit-template-delete',
                        })
                      }
                      testID={`circuit-template-${template.id}-more`}
                    />
                  }
                  testID={`circuit-template-${template.id}`}
                />
              );
            })}
          </List>
        </Stack>
      ) : null}

      <TextField
        label="Name (optional)"
        placeholder="z. B. Bauch"
        value={name}
        onChangeText={(text) => {
          setTyped(true);
          setChosen(undefined);
          setName(text);
        }}
        maxLength={CIRCUIT_NAME_MAX}
        testID="circuit-name"
      />

      <List>
        {count('rounds', 'Runden')}
        {count('stations', 'Stationen je Runde')}
        {time('workS', 'Arbeit')}
        {time('restS', 'Pause')}
        {time('roundRestS', 'Rundenpause')}
        {time('countdownS', 'Vorlauf')}
      </List>
      <Text variant="bodyStrong" testID="circuit-duration">
        Dauer {timerClock(circuitDurationS(config) * 1000)}
      </Text>
      <View style={{ alignItems: 'flex-start', gap: 6 }}>
        {save}
        <Text variant="small" color="muted" testID="circuit-template-hint">
          {online.hint ?? 'Vorlagen mit Namen gehören dem Haushalt und sind auf allen Geräten da.'}
        </Text>
      </View>

      <Disclosure
        title="Stationsnamen"
        count={config.stations}
        expandedLabel="aufgeklappt"
        collapsedLabel="eingeklappt"
        testID="circuit-stations"
      >
        <Stack gap={8}>
          {Array.from({ length: config.stations }, (_, at) => (
            <TextField
              key={at}
              accessibilityLabel={`Station ${at + 1}`}
              placeholder={`Station ${at + 1}`}
              value={config.stationNames[at] ?? ''}
              onChangeText={(text) => {
                setTyped(true);
                const names = Array.from(
                  { length: Math.max(config.stationNames.length, at + 1) },
                  (_, index) => config.stationNames[index] ?? '',
                );
                names[at] = text;
                set({ stationNames: names });
              }}
              maxLength={CIRCUIT_NAME_MAX}
              testID={`circuit-station-${at + 1}`}
            />
          ))}
        </Stack>
      </Disclosure>

      <Stack gap={8}>
        <GroupLabel>Ton</GroupLabel>
        <Text variant="small" color="muted">
          Bei gesperrtem Bildschirm gibt es keinen Ton. Darum bleibt er an, solange ein Timer läuft.
        </Text>
        {canSoundWhenMuted() ? (
          <SwitchRow
            label="Ton trotz Stummschalter"
            description="Pausiert dabei Musik aus anderen Apps."
            value={timer.soundWhenMuted}
            onValueChange={timer.setSoundWhenMuted}
            testID="circuit-sound-muted"
          />
        ) : null}
      </Stack>
    </Stack>
  );
  return { valid, typed, start, form };
}

function StepperRow(props: {
  label: string;
  value: string;
  onLess: () => void;
  onMore: () => void;
  lessDisabled: boolean;
  moreDisabled: boolean;
  testID: string;
}) {
  return (
    <ListRow
      title={props.label}
      testID={props.testID}
      controls={
        <Row gap={4}>
          <IconButton
            icon="minus"
            variant="soft"
            label={`${props.label} weniger`}
            disabled={props.lessDisabled}
            onPress={props.onLess}
            testID={`${props.testID}-minus`}
          />
          <Text
            variant="bodyStrong"
            style={{ minWidth: 56, textAlign: 'center', fontVariant: ['tabular-nums'] }}
            testID={`${props.testID}-value`}
          >
            {props.value}
          </Text>
          <IconButton
            icon="plus"
            variant="soft"
            label={`${props.label} mehr`}
            disabled={props.moreDisabled}
            onPress={props.onMore}
            testID={`${props.testID}-plus`}
          />
        </Row>
      }
    />
  );
}
