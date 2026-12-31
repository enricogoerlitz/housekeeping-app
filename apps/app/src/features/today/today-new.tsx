import { useHousehold, useToday } from '@housekeeping/api';
import {
  addPresetSlot,
  weekDates,
  type Id,
  type ISODate,
  type PageParams,
} from '@housekeeping/core';
import {
  afterSheetLeaves,
  GroupLabel,
  Icon,
  IconButton,
  List,
  ListRow,
  Menu,
  openKeyboardNow,
  Sheet,
  toast,
  useBreakpoint,
  type IconName,
} from '@housekeeping/ui';
import { useRouter, type Href } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { ActivityFormSheet } from '@/features/activities/activity-form';
import { useOpenActivity } from '@/features/activities/navigation';
import { NewArticleSheet } from '@/features/articles/new-article-sheet';
import { NewChoreSheet } from '@/features/chores/new-chore-sheet';
import { AddEntrySheet } from '@/features/meal-plan/add-entry-sheet';
import { PlanPlaceSheet } from '@/features/meal-plan/plan-place-sheet';
import { BagNameSheet } from '@/features/packing/packing-bag-sheets';
import { unsavedRecipe } from '@/features/recipes/ai-draft';
import { useOpenRecipe } from '@/features/recipes/navigation';
import { NewRecipeSheet } from '@/features/recipes/new-recipe-sheet';
import { RecurringSheet } from '@/features/recurring/recurring-screen';
import { AddRestaurantSheet } from '@/features/restaurants/add-restaurant-sheet';
import { useOpenRestaurant } from '@/features/restaurants/navigation';
import { useOnlineOnly } from '@/features/shell/offline';
import { PantryCheckSheet } from '@/features/shopping/pantry-check-sheet';
import { TripSheet } from '@/features/trips/trip-sheet';
import { afterWindowClosed, usePageParams } from '@/lib/url-state';

type NewWindow = Exclude<NonNullable<PageParams<'uebersicht'>['fenster']>, 'erledigt' | 'neu'>;
/** "Listeneintrag" has no window: the list's own field is where an item is typed. */
type NewItem = NewWindow | 'neu-posten';

interface NewOption {
  value: NewItem;
  label: string;
  icon: IconName;
  /** Its window starts with a text field: on the iPhone the keyboard comes with the tap. */
  typing?: boolean;
}

// Spec 0171, REQ-011 (BL-13): "Kalender" of its own, "Aufgabe" under "Haushalt".
const GROUPS: { title: string; options: NewOption[] }[] = [
  {
    title: 'Kalender',
    options: [
      { value: 'neu-eintrag', label: 'Kalendereintrag', icon: 'calendar-plus', typing: true },
    ],
  },
  {
    title: 'Erleben',
    options: [
      { value: 'neu-rezept', label: 'Rezept', icon: 'chef-hat', typing: true },
      { value: 'neu-restaurant', label: 'Restaurant', icon: 'utensils', typing: true },
      { value: 'neu-aktivitaet', label: 'Aktivität', icon: 'mountain', typing: true },
    ],
  },
  {
    title: 'Haushalt',
    options: [{ value: 'neu-aufgabe', label: 'Aufgabe', icon: 'list-checks', typing: true }],
  },
  {
    title: 'Liste',
    options: [
      { value: 'neu-posten', label: 'Listeneintrag', icon: 'shopping-basket', typing: true },
      {
        value: 'rezeptzutaten',
        label: 'Rezeptzutaten übernehmen',
        icon: 'book-open',
        typing: true,
      },
      { value: 'aus-kalender', label: 'Aus Kalender', icon: 'calendar-days' },
      { value: 'neu-dauerposten', label: 'Dauerposten', icon: 'repeat', typing: true },
    ],
  },
  {
    title: 'Verwalten',
    options: [
      { value: 'neu-reise', label: 'Urlaub oder Reise', icon: 'calendar-off' },
      { value: 'neu-reisetasche', label: 'Reisetasche', icon: 'luggage', typing: true },
      { value: 'neu-artikel', label: 'Artikel', icon: 'package', typing: true },
    ],
  },
];

/** The keyboard of the list's field „Was fehlt?“ (`SmartComposer`). */
const LIST_FIELD_KEYBOARD = { autoCorrect: true, enterKeyHint: 'done' } as const;

/**
 * "Neu" of the Übersicht (spec 0076, REQ-001): on phones "+" left of the bell with a window from
 * below, wider "Neu ▾" with a menu. Every entry opens the window of its own area over the
 * Übersicht (`NewWindows`); offline the entries are greyed out.
 */
export function NewButton() {
  const { isPhone } = useBreakpoint();
  const online = useOnlineOnly();
  const address = usePageParams('uebersicht');
  const router = useRouter();
  const open = (item: NewItem, typing = false) => {
    if (online.disabled) return;
    // Spec 0168, AC-012 (TS-12): the list's field keeps the keyboard of this tap; it gets the
    // field's suggestions and ✓ from the start, as with a tap into the field.
    if (typing) openKeyboardNow(item === 'neu-posten' ? LIST_FIELD_KEYBOARD : undefined);
    if (item === 'neu-posten') {
      if (isPhone) address.close({ fenster: undefined });
      afterWindowClosed(() =>
        router.navigate({ pathname: '/liste', params: { fenster: 'neu-posten' } }),
      );
    } else if (isPhone) {
      // In place of the menu: closing the window returns to the Übersicht, not to the menu.
      address.replace({ fenster: item });
    } else {
      address.open({ fenster: item });
    }
  };

  if (!isPhone) {
    return (
      <Menu<NewItem>
        trigger="create"
        label="Neu"
        accessibilityLabel="Neu anlegen"
        // Offline the button itself is greyed out and says why (review 03.12., finding 13).
        disabled={online.disabled}
        hint={online.hint}
        options={GROUPS.flatMap((group) =>
          group.options.map((option) => ({
            value: option.value,
            label: option.label,
            group: group.title,
          })),
        )}
        onChange={(item) => open(item)}
        testID="today-new"
      />
    );
  }
  return (
    <>
      {/* The "+" stands in the gaps beside it, so the date keeps its one line (spec 0057, REQ-005). */}
      <View style={{ marginLeft: -12, marginRight: -8 }}>
        <IconButton
          icon="plus"
          label="Neu anlegen"
          disabled={online.disabled}
          hint={online.hint}
          onPress={() => address.open({ fenster: 'neu' })}
          testID="today-new"
        />
      </View>
      {address.params.fenster === 'neu' ? (
        <Sheet
          visible
          size="m"
          title="Neu"
          onClose={() => address.close({ fenster: undefined })}
          testID="today-new-menu"
        >
          {GROUPS.map((group) => (
            <View key={group.title}>
              <GroupLabel>{group.title}</GroupLabel>
              <List>
                {group.options.map((option) => (
                  <ListRow
                    key={option.value}
                    title={option.label}
                    leading={<Icon name={option.icon} size={20} color="muted" />}
                    disabled={online.disabled}
                    onPress={() => open(option.value, option.typing)}
                    testID={`today-new-${option.value}`}
                  />
                ))}
              </List>
            </View>
          ))}
        </Sheet>
      ) : null}
    </>
  );
}

/** The window "Neu" opened, over the Übersicht; it stands in the address (`/?fenster=neu-rezept`). */
export function NewWindows(props: { shown: ISODate }) {
  const address = usePageParams('uebersicht');
  const { fenster } = address.params;
  const today = useToday();
  const household = useHousehold();
  const router = useRouter();
  const openRecipe = useOpenRecipe();
  const openRestaurant = useOpenRestaurant();
  const openActivity = useOpenActivity();
  // "Für Cola gibt es schon einen Dauerposten · Öffnen": that one in the same window.
  const [recurringId, setRecurringId] = useState<Id>();
  // Spec 0237, REQ-005: the activity just created with "Anlegen und einplanen".
  const [planning, setPlanning] = useState<{ id: Id; name: string }>();
  const close = () => {
    setRecurringId(undefined);
    address.close({ fenster: undefined });
  };
  const created = (message: string, open: () => void) =>
    toast.show({ message, actionLabel: 'Öffnen', onAction: open });
  const leaveTo = (href: Href) => {
    close();
    afterWindowClosed(() => router.navigate(href));
  };

  if (planning)
    return (
      <PlanPlaceSheet kind="activity" place={planning} onClose={() => setPlanning(undefined)} />
    );
  if (fenster === 'neu-rezept')
    return (
      <NewRecipeSheet
        visible
        onClose={close}
        onCreated={(id, kind) => {
          // A draft of the AI or the web is not saved yet: its page is where that happens.
          if (unsavedRecipe(id)) afterWindowClosed(() => openRecipe(id));
          else
            created(kind === 'collection' ? 'Sammlung angelegt' : 'Rezept angelegt', () =>
              openRecipe(id),
            );
        }}
        onOpenExisting={(id) => afterWindowClosed(() => openRecipe(id))}
      />
    );
  if (fenster === 'neu-restaurant')
    return (
      <AddRestaurantSheet
        focus="name"
        onClose={close}
        onCreated={(id) => created('Restaurant angelegt', () => openRestaurant(id))}
        onOpenExisting={(id) => afterWindowClosed(() => openRestaurant(id))}
      />
    );
  if (fenster === 'neu-aktivitaet')
    return (
      <ActivityFormSheet
        onClose={close}
        onSaved={(id) => created('Aktivität angelegt', () => openActivity(id))}
        onPlan={
          household.mealSlots.length > 0
            ? (activity) => afterWindowClosed(() => afterSheetLeaves(() => setPlanning(activity)))
            : undefined
        }
        onOpenExisting={(id) => afterWindowClosed(() => openActivity(id))}
      />
    );
  if (fenster === 'neu-eintrag') {
    const slotId = addPresetSlot(household.mealSlots);
    return slotId ? (
      <AddEntrySheet target={{ date: props.shown, slotId, slotChosen: false }} onClose={close} />
    ) : null;
  }
  if (fenster === 'neu-aufgabe') return <NewChoreSheet visible onClose={close} />;
  if (fenster === 'rezeptzutaten') return <PantryCheckSheet fromRecipes onClose={close} />;
  if (fenster === 'aus-kalender')
    return <PantryCheckSheet weekDates={weekDates(today)} onClose={close} />;
  if (fenster === 'neu-dauerposten')
    return (
      <RecurringSheet
        key={recurringId ?? 'new'}
        recurringId={recurringId}
        onClose={close}
        onOpen={setRecurringId}
      />
    );
  if (fenster === 'neu-reise') return <TripSheet onClose={close} />;
  if (fenster === 'neu-reisetasche') {
    // An empty bag is for filling: it opens, as after "+" on "Reisetaschen".
    const openBag = (id: Id) =>
      leaveTo({ pathname: '/reisetaschen', params: { tasche: id, von: 'uebersicht' } });
    return <BagNameSheet onSaved={openBag} onOpenExisting={openBag} onClose={close} />;
  }
  if (fenster === 'neu-artikel')
    return (
      <NewArticleSheet
        onClose={close}
        // As after "+" on "Artikel": the article opens for area and diet.
        onOpen={(id) =>
          leaveTo({ pathname: '/artikel', params: { artikel: id, von: 'uebersicht' } })
        }
      />
    );
  return null;
}
