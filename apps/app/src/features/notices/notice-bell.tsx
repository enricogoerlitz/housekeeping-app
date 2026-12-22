import { acknowledgeNotices, useChores } from '@housekeeping/api';
import {
  noticeBadge,
  notificationTargetHref,
  weekDates,
  type Notice,
  type NoticeKind,
  type NotificationTarget,
} from '@housekeeping/core';
import {
  EmptyState,
  handOverWindow,
  Icon,
  IconButton,
  Sheet,
  Stack,
  Text,
  WithBadge,
  keyboardFocusRing,
  toast,
  useBreakpoint,
  useHover,
  useTheme,
  type IconName,
} from '@housekeeping/ui';
import { useIsFocused, useRouter, type Href } from 'expo-router';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';

import { useShowChoreEntries } from '@/features/chores/chore-history-screen';
import { ChoreSheet } from '@/features/chores/chore-sheet';
import { EntrySheet } from '@/features/meal-plan/entry-sheet';
import { errorMessage, FAILED_MESSAGE } from '@/features/shell/error-message';
import { useOnlineOnly } from '@/features/shell/offline';
import { WeightSheet } from '@/features/sport/weight-sheet';

import { useDueNotices } from './use-due-notices';
import { useSportNotices } from './use-sport-notices';

// Spec 0051 "Mitteilungen": the bell with the red number (REQ-003) and the window with what is
// due now (REQ-004). Reading works offline; acknowledging is an online write.

/** At most this long a window waits for "Mitteilungen" to have gone. */
const WINDOW_GONE_MAX_MS = 1500;

/**
 * Runs `then` once the window with test id `testID` has left the page and handed the focus back.
 * Opened before, the next window's focus trap caught that focus and jumped to its last control,
 * scrolling it to its end (spec 0088, N-10; the closing glide of 0090 takes its frames).
 */
function afterWindowGone(testID: string, then: () => void): void {
  if (typeof document === 'undefined' || typeof requestAnimationFrame === 'undefined') {
    setTimeout(then, 300);
    return;
  }
  const until = Date.now() + WINDOW_GONE_MAX_MS;
  const check = () => {
    const open = document.querySelector(`[data-testid="${testID}"]:not([data-sheet-exit] *)`);
    // The focus goes back in a task after the window has gone (return-focus.ts).
    if (!open || Date.now() > until) setTimeout(then, 0);
    else requestAnimationFrame(check);
  };
  requestAnimationFrame(check);
}

const KIND_ICON: Record<NoticeKind, IconName> = {
  entryReminder: 'alarm-clock',
  chore: 'house',
  prep: 'clock',
  cook: 'chef-hat',
  activity: 'calendar-days',
  deadline: 'timer',
  packing: 'luggage',
  weight: 'weight',
  goalReached: 'trophy',
  goalEnding: 'target',
  plannedForMe: 'calendar-plus',
};

/** Zuhause's bell (spec 0051): its notices, without Sport's (spec 0141, REQ-002). */
export function NoticeBell() {
  return <Bell notices={useDueNotices()} />;
}

/** Sport's own bell (spec 0141, REQ-001): the same bell with Sport's notices, in Volt. */
export function SportNoticeBell() {
  return <Bell notices={useSportNotices()} />;
}

/**
 * The bell in a header or the sidebar; a tap opens "Mitteilungen". On phones it shows only while
 * something is due, the header has little room (spec 0070, AC-043); "Alle bestätigen" closes the
 * window (spec 0095, REQ-004).
 */
function Bell(props: { notices: Notice[] }) {
  const { notices } = props;
  const [open, setOpen] = useState(false);
  // Spec 0088, REQ-007: an entry or a chore opens its window over the page the bell is on.
  const [shown, setShown] = useState<NotificationTarget | undefined>();
  const { isPhone } = useBreakpoint();
  // The window slides and so can be taken over (overlay.tsx).
  const reduced = useReducedMotion();
  const takesOver = isPhone && !reduced;
  const badge = noticeBadge(notices.length);
  return (
    <>
      {isPhone && notices.length === 0 ? null : (
        <WithBadge count={badge.count} testID="notices-badge">
          <IconButton
            icon="bell"
            label={badge.label}
            onPress={() => setOpen(true)}
            testID="notices-bell"
          />
        </WithBadge>
      )}
      {/* Only while open: a window handed over (spec 0169, REQ-013) is one removed. */}
      {open ? (
        <NoticesSheet
          visible
          notices={notices}
          onClose={() => setOpen(false)}
          onShow={(target) => {
            // Spec 0169, REQ-013 (BL-06): the entry's window grows out of "Mitteilungen" instead of
            // the page standing bare between the two. Spec 0186, REQ-011 (N10-12): on phones in
            // the same frame, as "Wie war's?" hands over; a window taken over gives no focus
            // back, so the new one's focus trap has nothing to catch (N-10).
            handOverWindow();
            setOpen(false);
            if (takesOver) setShown(target);
            else afterWindowGone('notices-sheet', () => setShown(target));
          }}
        />
      ) : null}
      {shown ? (
        <TargetSheet
          target={shown}
          onClose={() => {
            setShown(undefined);
            // „Fertig“ of an entry's window goes back to where it came from: "Mitteilungen".
            if (shown.screen !== 'calendar') return;
            handOverWindow();
            setOpen(true);
          }}
        />
      ) : null}
    </>
  );
}

/** The window of a notice's entry or chore, where it has one of its own. */
function TargetSheet(props: { target: NotificationTarget; onClose: () => void }) {
  const chores = useChores();
  const showEntries = useShowChoreEntries();
  // Spec 0114, REQ-003 (R-04): like the calendar's, the window stays open under a page opened from
  // it, hidden while that page is on top (spec 0106, REQ-002).
  const focused = useIsFocused();
  const { target } = props;
  // Spec 0133, REQ-006: „Gewicht nachtragen?“ opens the input right over the page.
  if (target.screen === 'weight')
    return <WeightSheet onClose={props.onClose} testID="notice-weight-sheet" />;
  if (target.screen === 'calendar' && target.entryId !== undefined)
    return (
      <EntrySheet
        entryId={target.entryId}
        weekDates={weekDates(target.day)}
        onClose={props.onClose}
        suspended={!focused}
      />
    );
  const chore =
    target.screen === 'chore' ? chores.find((one) => one.id === target.choreId) : undefined;
  if (!chore) return null;
  return (
    <ChoreSheet
      chore={chore}
      onClose={props.onClose}
      // Spec 0114, REQ-007 (V-09): the chore's history as a page over the one the bell is on.
      onShowEntries={() => showEntries(chore.id)}
      suspended={!focused}
    />
  );
}

/** Whether a notice opens its own window over the page instead of leading to another page. */
function opensWindow(target: NotificationTarget): boolean {
  return (
    target.screen === 'chore' ||
    target.screen === 'weight' ||
    (target.screen === 'calendar' && target.entryId !== undefined)
  );
}

function acknowledge(keys: readonly string[]): void {
  try {
    acknowledgeNotices(keys);
  } catch (error) {
    toast.show({ message: errorMessage(error, FAILED_MESSAGE) });
  }
}

function NoticesSheet(props: {
  visible: boolean;
  notices: Notice[];
  onClose: () => void;
  onShow: (target: NotificationTarget) => void;
}) {
  const router = useRouter();
  const online = useOnlineOnly();
  const { notices } = props;
  const openTarget = (notice: Notice) => {
    if (opensWindow(notice.target)) return props.onShow(notice.target);
    props.onClose();
    router.navigate(notificationTargetHref(notice.target) as Href);
  };
  return (
    <Sheet
      visible={props.visible}
      onClose={props.onClose}
      title="Mitteilungen"
      size="s"
      testID="notices-sheet"
      // Spec 0152, REQ-010 (AC-027): nothing due, then only the sheet's ✕ closes it.
      actions={
        notices.length === 0
          ? undefined
          : {
              primary: {
                label: 'Alle bestätigen',
                icon: 'list-checks',
                // Acknowledging all leaves nothing to look at: the window closes (spec 0095, REQ-004).
                onPress: () => {
                  acknowledge(notices.map((notice) => notice.key));
                  props.onClose();
                },
                disabled: online.disabled,
                hint: online.hint,
                testID: 'notices-ack-all',
              },
              // A visible way out on phones too, without acknowledging anything (spec 0054, AC-019).
              cancel: { label: 'Schließen', onPress: props.onClose, testID: 'notices-close' },
            }
      }
    >
      <Stack gap={8}>
        {online.hint ? (
          <Text variant="small" color="warn" testID="notices-offline-hint">
            {online.hint}
          </Text>
        ) : null}
        {notices.length === 0 ? (
          <EmptyState icon="bell" title="Gerade steht nichts an." testID="notices-empty" />
        ) : (
          <View style={{ gap: 4 }} testID="notices-list">
            {notices.map((notice) => (
              <NoticeRow
                key={notice.key}
                notice={notice}
                onOpen={() => openTarget(notice)}
                onAcknowledge={() => acknowledge([notice.key])}
                disabled={online.disabled}
                hint={online.hint}
              />
            ))}
          </View>
        )}
      </Stack>
    </Sheet>
  );
}

/** What, when, a tap opens it; ✓ acknowledges it. */
function NoticeRow(props: {
  notice: Notice;
  onOpen: () => void;
  onAcknowledge: () => void;
  disabled: boolean;
  hint: string | undefined;
}) {
  const theme = useTheme();
  const hover = useHover();
  const { notice } = props;
  return (
    <View
      style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}
      testID={`notice-${notice.kind}`}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${notice.title}, ${notice.detail}`}
        accessibilityHint="Öffnet den Eintrag"
        onPress={props.onOpen}
        testID={`notice-open-${notice.key}`}
        style={(state) => {
          const { hovered, focused } = state as { hovered?: boolean; focused?: boolean };
          return [
            {
              flex: 1,
              minHeight: 44,
              flexDirection: 'row',
              alignItems: 'center',
              gap: 12,
              paddingVertical: 8,
              paddingHorizontal: 8,
              borderRadius: theme.shape.radius.control,
              backgroundColor: hover(hovered) ? theme.colors.surfaceSunken : 'transparent',
            },
            keyboardFocusRing(theme, focused),
          ];
        }}
      >
        <Icon name={KIND_ICON[notice.kind]} color="accent" />
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text variant="bodyStrong" numberOfLines={2}>
            {notice.title}
          </Text>
          <Text variant="small" color="muted" numberOfLines={2}>
            {notice.detail}
          </Text>
        </View>
      </Pressable>
      <IconButton
        icon="check"
        label={`Bestätigen: ${notice.title}`}
        onPress={props.onAcknowledge}
        disabled={props.disabled}
        hint={props.hint}
        testID={`notice-ack-${notice.key}`}
      />
    </View>
  );
}
