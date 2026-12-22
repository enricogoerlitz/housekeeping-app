import { useRef, type ReactNode } from 'react';
import {
  Modal,
  Platform,
  Pressable,
  ScrollView,
  View,
  useWindowDimensions,
  type HostInstance,
} from 'react-native';

import { useBackLayer } from './back-layer';
import { choiceButtonStyle, useAnchoredPanel, useEscapeCloses } from './choice';
import { Button } from './controls';
import { expandableA11y } from './expandable';
import { type IconName } from './icons';
import { Sheet } from './overlay';
import { Icon, Text } from './primitives';
import { useBreakpoint, useTheme } from './theme-context';

export interface PopoverProps {
  /** Text on the button, the current choice, e.g. "2025, 2026". */
  label: string;
  /** Accessible name of the button, e.g. "Zeitraum: 2025, 2026". */
  accessibilityLabel: string;
  icon?: IconName;
  /** The window's title on phones and the panel's accessible name, e.g. "Zeitraum". */
  title: string;
  /**
   * The button that closes the panel on wider screens, e.g. "Fertig"; every change inside applies
   * at once. On phones the window has ✕ (`${testID}-panel-close`).
   */
  doneLabel: string;
  children: ReactNode;
  /** The button; the panel is `${testID}-panel`, its button `${testID}-done`. */
  testID?: string;
}

const PANEL_WIDTH = 300;
const PANEL_MIN_HEIGHT = 200;
const EDGE = 8;
const GAP = 6;

/**
 * A button like the menu's that opens more than a list, e.g. the tree "Zeitraum" with checkboxes
 * (spec 0100, Entscheidung 1): a panel at the button on wider screens, a small window on phones.
 * Changes inside apply at once; "Fertig" (✕ on phones), Escape or a tap outside only close it.
 */
export function Popover(props: PopoverProps) {
  const theme = useTheme();
  const c = theme.colors;
  const { isPhone } = useBreakpoint();
  const window = useWindowDimensions();
  const trigger = useRef<HostInstance>(null);
  const { anchor, isOpen, open, hide } = useAnchoredPanel(trigger);
  const id = (part: string) => (props.testID ? `${props.testID}-${part}` : undefined);
  const close = () => {
    hide();
    trigger.current?.focus();
  };
  useEscapeCloses(isOpen && !isPhone, hide, trigger);
  // Spec 0190, REQ-001: the browser's Back closes the panel first; on phones the Sheet does.
  useBackLayer(isOpen && !isPhone, close);

  const top = (anchor?.y ?? 0) + (anchor?.height ?? 0) + GAP;
  const left = Math.max(EDGE, Math.min(anchor?.x ?? 0, window.width - PANEL_WIDTH - EDGE));
  const maxHeight = Math.max(PANEL_MIN_HEIGHT, window.height - top - EDGE);

  return (
    <>
      <Pressable
        ref={trigger}
        testID={props.testID}
        accessibilityRole="button"
        {...expandableA11y(props.accessibilityLabel, isOpen, Platform.OS)}
        aria-haspopup="dialog"
        onPress={open}
        hitSlop={4}
        style={(state) => {
          const { pressed, focused } = state as { pressed: boolean; focused?: boolean };
          return choiceButtonStyle(theme, { pressed, focused }, {});
        }}
      >
        {props.icon ? <Icon name={props.icon} size={16} /> : null}
        <Text variant="smallStrong">{props.label}</Text>
        <Icon name="chevron-down" size={16} color="muted" />
      </Pressable>
      {isPhone ? (
        <Sheet
          visible={isOpen}
          onClose={close}
          title={props.title}
          size="s"
          // Spec 0187, REQ-008 (B10-12): only choosing, like "Filter": title and ✕ (DESIGN.md,
          // "Fensterkopf"); the panel on wider screens keeps its button.
          testID={id('panel')}
        >
          {props.children}
        </Sheet>
      ) : (
        <Modal
          visible={isOpen}
          transparent
          animationType="fade"
          onRequestClose={close}
          // Spec 0205, REQ-006 (Y12-06): react-native-web's dialog around the panel has its name.
          {...({ 'aria-label': props.title } as object)}
        >
          <Pressable
            testID={id('backdrop')}
            accessibilityRole="button"
            accessibilityLabel={props.doneLabel}
            onPress={close}
            style={{ position: 'absolute', top: 0, right: 0, bottom: 0, left: 0 }}
          />
          <View
            testID={id('panel')}
            role="dialog"
            aria-label={props.title}
            style={{
              position: 'absolute',
              top,
              left,
              width: PANEL_WIDTH,
              maxHeight,
              borderRadius: theme.shape.radius.control,
              backgroundColor: c.surface,
              borderWidth: 1,
              borderColor: c.border,
              boxShadow: '0px 8px 24px rgba(0,0,0,0.16)',
              overflow: 'hidden',
            }}
          >
            <ScrollView style={{ flexShrink: 1 }} contentContainerStyle={{ padding: 6 }}>
              {props.children}
            </ScrollView>
            <View
              style={{
                alignItems: 'flex-end',
                padding: 8,
                borderTopWidth: 1,
                borderTopColor: c.border,
              }}
            >
              {/* A Button aligns itself to the start; the wrapper puts it at the end. */}
              <View>
                <Button
                  label={props.doneLabel}
                  variant="secondary"
                  size="sm"
                  onPress={close}
                  testID={id('done')}
                />
              </View>
            </View>
          </View>
        </Modal>
      )}
    </>
  );
}
