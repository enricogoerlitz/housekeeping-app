---
name: mobile-sheets-keyboard
description: The house rules for windows (Sheet), text fields, the iPhone keyboard and swiping in this app - which component or hook to use so a window does not jump, the keyboard comes with the tap, a field is never hidden and tabs swipe like everywhere else. Use whenever you add or change a window, a dialog or confirm, a text field with autoFocus, a step inside a window, view tabs, or anything a finger swipes - in every feature, including new ones (Sport, AI agent, packing, comments).
---

# Windows, keyboard and swiping

The hard parts live in `packages/ui` and are shared. Feature code never re-implements them. If
something is missing, extend `packages/ui` first (`40-ui.md`). The general skills `gestures`,
`mobile-native` and `animate-expo` explain the principles; this one names this repository's parts.

## Rules

1. **Every window is a `Sheet`** (`@housekeeping/ui`). No `Modal` from react-native, no own overlay,
   no `position: fixed` layer. Nearly full height on phones: `Sheet` with `phoneShare` (the agent's
   entry window uses 0.94). A window that stays open under another page: `suspended`.
   Questions: `confirmFirst` / `discardFirst` (`features/shell/confirm-dialog.tsx`), never an own
   `ConfirmDialog` with its own state unless it needs a separate cancel action. They work over an
   open keyboard, and "Weiter bearbeiten" gives the window below its field back
   (`focusFieldBelow`), or the page's field when the question opened over a page (spec 0184);
   never track the last field yourself.
2. **Keyboard with the tap.** A window that opens with a focused field (`TextField autoFocus`,
   `SearchOrCreate autoFocus`) must be opened by a handler that calls `openKeyboardNow()`
   **synchronously, first line**, in the tap: buttons, ⋯ menu actions and list rows alike. Give it
   the field's keyboard: `{ autoCorrect: true }` for a plain text field (name, title, note),
   nothing for a search or link field, `inputMode` for a number. Else iOS adds the suggestion bar
   only when the field takes over, the keyboard grows by 27 pt and a small window steps up a
   second time (spec 0199). A window
   that should open calm (a draft to check, view first) gives the field no `autoFocus`
   (`autoFocus={!props.seed}`, or `autoFocus={useFinePointer()}` for desktop only). In development
   `Sheet` warns ("opened by a tap without openKeyboardNow") on a touch device when this is missed.
   Never move the cursor after the tap (a timer, a "settled" callback, a hop through a hidden field
   to make iOS re-read shift key or ˄ ˅): iOS then keeps the focus ring but drops the keyboard, or
   lets it sink and rise (spec 0181, the removed hop of spec 0180).
   A long press fires from a timer, not a tap: a window with a field opened by a long press opens
   on release (`onLongPress` marks it, `onPressOut` opens), so the keyboard comes (spec 0200).
3. **`autoFocus` works only when the window opens.** A field that appears later inside an open
   window (second step, "Ändern", a tapped amount, "Zur Suche") gets the cursor only via
   `focusAfterChange(() => setState(...), () => ref.current)` (`TextField inputRef`); for a swipe
   use `{ onlyWhenTyping: true }`. `Sheet` focuses such a late `autoFocus` itself only where no tap
   is needed (desktop, or a keyboard already up) and otherwise warns in development.
   A page (not a window) with a field to type in: `focusOnArrival`.
   A failed "Speichern" gives the cursor to the first wrong text field in the same tap
   (recipe page: `editor.fieldRef`, spec 0189), never later.
   A window without a field takes focus itself when it opens (spec 0167, REQ-016), so a window
   opened from a ⋯ menu stays at its top; no own `focus()` or scroll reset for that. A question
   whose primary is destructive starts on "Abbrechen" (spec 0194); the scrim is no tab stop and has
   no role, a click on it still closes. `Sheet` names its dialog by its title itself.
   A `TextField` with `error` connects it (`aria-describedby`, announced) and, with a mouse or
   keyboard, takes the focus when it is the first wrong field; never an own `focus()` for that.
   Giving the focus back to a control that went away or was drawn anew goes through
   `return-focus.ts` (`focusMark`, `findAgain`, `returnFocusWhenShown`, spec 0209): one memory,
   visible controls only; never an own `focusin` listener or `data-testid` search.
4. **Window to window.** The next window or a page change waits with `afterSheetLeaves(() => …)`.
   If the new window replaces the old one in place, call `handOverWindow()` before the swap. Never
   close one and open another in the same render.
5. **No own keyboard logic in features.** No `visualViewport` listener, no `--app-height`, no
   timers that guess when the keyboard is up or gone, no `scrollIntoView` next to a focused field.
   Only the engine predicts the keyboard (spec 0179): `keyboard.web.ts` remembers the last measured
   height per window size and the delay from tap to report per mode (Safari / installed, portrait /
   landscape), and `keyboardMotion()` says when the keyboard rises or sinks and how
   (`keyboard-motion.ts`, the iOS curves). Whatever moves with the keyboard (`useKeyboardGlide`,
   `Sheet`) runs as a Web Animation made at the tap or the blur, held by a keyframe until the
   keyboard starts, never by a start time in the future and never driven by frames: WebKit draws
   nothing for 40–300 ms around the keyboard, a compositor animation goes on. Two movements still
   glide by frames with at most `MAX_FRAME_MOVE` each, on purpose (spec 0179, decision 4): a
   page's content scrolling to its field (and back as the keyboard goes), and a `Sheet` without a
   foreseen keyboard (riding in or onto the first keyboard). Chats follow through `useChatScroll`
   (`chat-keyboard-follow.ts`, spec 0182). The page height
   (`--app-height`) follows only once a predicted keyboard has arrived. The first keyboard after
   loading (a cold start of the installed app) is slower; it is learnt and predicted on its own
   (spec 0185). Reported before its predicted start (a delay learnt under load), the engine moves
   the rise to the report and tells `onKeyboardRetimed`; a held glide starts anew to the target it
   measured at the tap, never measured again at the report (Safari scrolls the page for a frame;
   spec 0207, REQ-001). A tap whose task runs long (a render under load) starts the glides and the
   keyboard only after it: the engine shifts the prediction by that task and learns the delay from
   its end; never set a glide's `startTime` to the tap (spec 0212, REQ-001). A tall window riding
   up with a foreseen keyboard shows its content down to its resting bottom until the keyboard has
   arrived (spec 0212, REQ-004). A Web Animation made from `keyboardMotion()`'s rise (a window
   riding in or onto the keyboard, its content) is handed to `startsWithKeyboard(animation, hold)`:
   reported earlier than predicted, or drawn a frame late, it is moved on by `currentTime` to where
   the keyboard is; setting `startTime` on a running animation does nothing visible in WebKit (spec
   0217, REQ-001). `hold` is the engine's start minus now, negative for a ride made while the
   keyboard already rises. Where such a ride stands is read from the animation (`currentTime` or the
   computed transform), never counted from the predicted start: it may have been moved on (spec 0226). A field that rode up with a foreseen keyboard gets its caret back two frames after
   the arrival (spec 0217, REQ-002). A menu opened while the keyboard is up opens only once it has
   gone and the window stands (`useAnchoredPanel` through `afterKeyboardGone`, its trigger
   `keepsField`; spec 0217, REQ-003). When the app itself sends the keyboard away and then changes the screen ("Senden",
   a menu entry, a window, "Ablehnen"), call `keyboardAwayFirst(change)`: the keyboard goes with
   the next frame and the change renders after it, so nothing stands over an empty area; mark a
   button that does this `keepsField` so a finger does not take the cursor first. The engine reveals the field with the cursor and
   hides the caret while the field moves; showing it again it changes the selection once, or iOS
   keeps painting it transparent (spec 0212, REQ-005). Buttons that belong to a field
   ("Abbrechen", "Speichern" under a comment) go into one `View` with `dataSet={{ fieldActions:
   'true' }}` so they are revealed with it. To show something else inside a scroll area use
   `revealInScrollParent` / `useRevealOnShow`. Read the state only through `useKeyboard()`.
   Buttons inside or beside a field: `useKeepFieldFocus`. Chats: `useChatKeyboard`. Bottom
   spacing: `useBottomInset`. Rows a toast or the FAB must not cover: `useToastAvoid`.
6. **Times are shared.** Window and keyboard timings come from `packages/ui/src/sheet-timing.ts`;
   never copy a number such as 250 or 1500 ms into another module.
7. **Swiping.** Every page with `ViewTabs` passes `tabSwipe={tabSwipe(options, value, onChange)}`
   to `Screen`. If each tab is its own `Screen`, pass `switcher` and `swipe` to both (see
   `recipes-screen.tsx`). Tabs inside a window: `TabSwipeContent`. Previous/next element (day,
   step): `SwipeArea` with `neighbours`. Delete in a list: `SwipeToRemove`. Never a `PanResponder`
   or a gesture handler in feature code; sideways scrollers are respected automatically.
   After the finger lets go the browser draws the way itself (`swipe-glide.ts`, spec 0236), so it
   is smooth in Low Power Mode too: what must follow the content then joins `motion.parts` with
   `transform` or `opacity` only, never a width, and never reads frames for it.

8. **Tapping with the keyboard open** (specs 0173, 0176). A finger on a value control leaves the
   cursor and the keyboard in the field of the same window: chips with `selected` or `removable`
   (and a chip's own ✕), `ChoiceChips`, `ViewTabs`, `Checkbox`, `SwitchRow`, `ListRow` with
   `checked`, `Stars`, both buttons of a `Stepper` and the days and arrows of a `MonthCalendar`
   (spec 0183) are marked (`KEEPS_FIELD`) in `packages/ui`.
   A feature `Pressable` that only fills values ("übernehmen") spreads `{...KEEPS_FIELD}` (spec 0200).
   A button or chip that takes what the field holds and leaves it for the next entry ("+" and the
   suggestions of "Was fehlt?") gets `keepsField` too (`Chip keepsField`, spec 0207, REQ-006);
   without it Android's keyboard goes with the touch and the click lands beside the moved button.
   Every counter "− value +" is a `Stepper`, never two own `IconButton`s. Another single button
   that only changes a value gets `IconButton keepsField`; one that opens a step with its own
   field (⇆ in the pantry check) gets it too and opens the step with
   `focusAfterChange(change, field, { onlyWhenTyping: true })`. A button that checks input and
   finds a mistake gives its field the cursor back within the tap (`ref.focus()`, "Titel fehlt").
   Buttons that open, close or save stay unmarked, so the keyboard leaves with them. The
   engine already keeps Safari's zone above its address bar free (`SAFARI_BAR_ROOM`), takes the
   keyboard as gone only after the tap's click, and slides a window opened while the keyboard
   goes by frames; never add own spacing, delays or `preventDefault` for any of this.

9. **Browser Back closes the top layer first** (spec 0190). Every layer that ✕ or Escape closes
   registers with `useBackLayer(active, back)` (`@housekeeping/ui`): `Sheet`, `Menu`, `Popover`
   (desktop) and `PhotoViewer` do it themselves. In a step of a window Back (Android's back key)
   goes one step back like its "‹ Zurück": `Sheet` does it for a head `actions.cancel` with
   `icon: 'chevron-left'`; a step whose "‹ Zurück" stands in the content passes `stepBack`
   (spec 0220, A15-04). ✕ and Escape still close; a page edit mode calls
   `useBackLayer(editing, cancel)` with the same handler as its "Abbrechen", so typed content asks
   "Änderungen verwerfen?" before it goes. A screen that would lose something only sometimes is
   a layer only then: the cooking mode while a timer runs, with the same handler as its "Fertig"
   (spec 0203); its Escape goes the same way, on `keyup` like react-native-web's windows, so the
   question it opens does not take the same key (spec 0209). `ListDetail` beside a list (desktop) is a layer when it has an entry and
   `onClose`; Escape closes it when no field has the focus (spec 0203, D12-01), also on `keyup`
   (spec 0215, Y14-02); another row chosen beside a detail that holds typed text leaves through the
   detail's own `discardFirst` (articles: `ArticlePanel leave`). The history logic
   is pure and tested in `packages/core/src/history-layers.ts`; `url-state.ts` only wires it to
   the browser and routes Back (button, swipe, mouse) to `back`. Never an own `popstate`
   listener, `pushState` or `history.back()` in a feature; the in-app "‹" goes through
   `useOriginBack`. A question a layer asks starts on its safe answer ("Abbrechen", "Weiter
   bearbeiten"), even when a field below had the cursor; a destructive action is `destructive`,
   never the accent primary (spec 0203, REQ-007). Every `ConfirmDialog` is a `Sheet question`, so
   it starts there too when it deletes nothing ("Einkauf beenden?"); Tab past its last control
   goes round to the first, never onto the window's frame (spec 0215, Y14-04).

10. **Android's keyboard** (spec 0197, REQ-012). Chrome on Android makes the page itself lower
    (`interactive-widget=resizes-content`), so `useKeyboard()` stays closed there and windows move
    as before. Only the tab bar and its room go while a field has the cursor (`useLayoutKeyboard`
    in the `TabBar`, attribute `data-layout-keyboard`): its room is `BarEnd` (rule 13), never an
    own spacer with `KEYBOARD_HIDES`. They come back only when the page is high again, not when
    the cursor leaves for a button (spec 0207, REQ-005): the button's click would miss. When the
    page gets lower, `useLayoutKeyboard` rolls the field with the cursor (its `data-field-group`)
    into view if it is hidden; Chrome does not always do it inside a window (spec 0217, REQ-005). Swiping in the cooking mode covers the step and the
    ingredients under it in one column (`SwipeArea` with the whole column as `neighbours`).

11. **No layout switch while a window is open** (spec 0215, REQ-002). Phone and wide pages are
    different trees: switching remounts the page and everything typed in its window. An open
    `Sheet` holds the width class of `useBreakpoint` (`holdLayout`) until it has gone; the real
    `width` still follows. Never read `useWindowDimensions` for a phone/wide decision.

12. **No layout switch by the height with a keyboard** (spec 0202, REQ-001). `useWindowDimensions`
    on the web is the visual viewport, which the iPhone keyboard makes lower, and Android's page
    shrinks with its keyboard. A layout that moves a focused field (out of a `footer`, into the
    list) remounts it and the keyboard goes at once. Decide "short window" with
    `useShortWindow(limit)` (the page's height, kept while a field has the cursor).

13. **The tab bar floats over the page** (spec 0227), a pane of glass. A page reaches down to the
    bottom edge; the bar's room is `BarEnd` at the end of what scrolls. `Screen` and `InfiniteList`
    put it there themselves, so a feature adds no bottom padding for the bar. Anything a page fixes
    to its bottom stands `useBarRoom()` higher (0 where no bar shows). A field at the bottom goes into
    `Screen footerFloats` without ground and side margin of its own: `Screen` makes it the upper row of
    one pane with the bar (`BarDock`), whose icon part goes with the keyboard inside what glides. A
    field without the bar below it ("Einkaufen") wears `useGlass` and keeps `GLASS_GAP` under it on
    the keyboard. Never a second blurred layer beside it, never an animated blur. What measures the
    visible bottom of a scroll area subtracts `barRoomIn(area)`; a field revealed for a coming
    keyboard counts the page without that room.

## Before you call it done

- `rg -n "autoFocus" <changed files>`: for each, name the handler that opens the window and confirm
  it calls `openKeyboardNow()` or `focusAfterChange`, or that the field mounts with the window.
- `rg -n "Modal|visualViewport|scrollIntoView|PanResponder|setTimeout\(.*focus" <changed files>`:
  each hit needs a reason in a comment, or it goes.
- Unit test in `packages/ui` for any change to `Sheet`/`keyboard*`, red first
  (`sheet-keyboard.test.tsx`, `overlay-handy.test.tsx`, `keyboard.test.tsx`).
- No development warning from `Sheet` in the browser console while clicking through.

## iPhone simulator checklist (skill `ui-verify`, `references/ios-simulator.md`)

Software keyboard on (I/O › Keyboard › Toggle Software Keyboard), Safari and Home-Screen app,
light and dark. For each new or changed window:

1. Open it with a tap. The keyboard and the window come **together**. The cursor is in the
   intended field, or there is no cursor if it opens calm. Never a cursor without a keyboard.
2. Type in the lowest field. It stays visible above the keyboard, and nothing jumps in stages.
   ˄ ˅ are grey or work, never on and dead. No caret flashes beside the field.
3. Close with ✕, with "Abbrechen", by dragging down, and by saving, each with the keyboard open.
   One movement, no empty area, no jump of the page behind, no content changing while it leaves.
4. With typed text, "Abbrechen" asks "Änderungen verwerfen?" at the bottom edge. The window below
   does not move, "Weiter bearbeiten" brings its field and keyboard back, "Verwerfen" takes both
   away calmly.
5. Steps and tabs inside: the new field has the cursor and the keyboard stays. Swiping the tabs
   works and does not open the keyboard.
6. A window opened from a window, or a page from a window: no ghost, the old one is gone first.
7. Page tabs: swipe left and right over the content, with rubber band at the ends.
8. With the keyboard open, scroll a little and tap a chip, a tick and a counter "+" right above
   the keyboard: each works on the first tap, the cursor stays, nothing moves.
9. Record a video (`simctl io booted recordVideo`) and step through the frames for anything that
   feels like a jolt. A window or field moving with the keyboard stays on its edge in every frame:
   neither the keyboard over it nor an empty area under it (the keyboard itself moves up to ~150 pt
   a frame, so no 80 pt limit there). Anything else (content growing, a glide after a drag) moves
   no more than about 80 pt a frame (`MAX_FRAME_MOVE`). Test Safari and the installed app, which
   times the keyboard differently, and after a build cold-start the app twice.
