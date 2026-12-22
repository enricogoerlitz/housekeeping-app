import { searchCatalog, type CatalogGroup, type Id } from '@housekeeping/core';
import {
  CreateButton,
  EmptyState,
  List,
  ListRow,
  Row,
  Screen,
  ScreenHeader,
  SearchOrCreate,
  Section,
  Stack,
  Text,
  useBreakpoint,
  type IconName,
  type TabSwipe,
} from '@housekeeping/ui';
import { useMemo, useState, type ReactNode } from 'react';

import { useOnlineOnly } from '@/features/shell/offline';
import { useOriginBack, usePageParams } from '@/lib/url-state';

interface CatalogEntry {
  id: Id;
  name: string;
  aliases: string[];
}

/** What the page edits: an entry, or a new one with the name typed so far. */
export type CatalogEditing = { id: Id } | { newName: string };

/**
 * The tabs „Übungen“ and „Geräte“ of the page „Übungen“ (spec 0130, REQ-003, REQ-004; spec 0152,
 * REQ-003): the household's entries grouped, with „Suchen oder anlegen“ above them — a typed name
 * that exists is a hit, never a second entry; a look-alike asks „Meinst du …?“. Reading and
 * searching work offline; creating and editing need the network. Wider screens reach the page from
 * the sidebar; phones from „Fortschritt“ and „Übung hinzufügen“, with „‹ Fortschritt“ (or where it
 * was opened from) as the way back.
 */
export function CatalogScreen<T extends CatalogEntry>(props: {
  title: string;
  /** „Übung“: for „Übung suchen“, „1 Übung“. */
  singular: string;
  plural: string;
  newLabel: string;
  searchPlaceholder: string;
  emptyIcon: IconName;
  emptyText: string;
  entries: readonly T[];
  groups: CatalogGroup<T>[];
  subtitle: (entry: T) => string;
  renderEditor: (editing: CatalogEditing, close: () => void, open: (id: Id) => void) => ReactNode;
  /** Spec 0134: „Foto“ beside „Gerät anlegen“. */
  headerAction?: ReactNode;
  /** Spec 0134: the Körperteil filter above the groups; `groups` are filtered by the caller. */
  filter?: ReactNode;
  /** Spec 0134: tiles instead of rows. */
  renderItems?: (items: T[], open: (id: Id) => void) => ReactNode;
  /** Windows of the page beside the editor, e.g. „Gerät erkannt“. */
  extra?: (open: (id: Id) => void) => ReactNode;
  /** Spec 0152, REQ-003: the tabs „Übungen · Geräte“ under the title. */
  tabs?: ReactNode;
  /** Spec 0170 (F-06): swiping changes those tabs. */
  swipe?: TabSwipe;
  /** Spec 0152, REQ-005: a tap on an entry opens its page instead of the editor. */
  onOpen?: (id: Id) => void;
  testID: string;
}) {
  const { isPhone } = useBreakpoint();
  const online = useOnlineOnly();
  const { label: backLabel, back } = useOriginBack(
    usePageParams('uebungen').params.von,
    'katalog',
    {
      label: 'Fortschritt',
      href: '/sport/fortschritt',
    },
  );
  const [query, setQuery] = useState('');
  const [editing, setEditing] = useState<CatalogEditing | undefined>();
  const result = useMemo(() => searchCatalog(query, props.entries), [query, props.entries]);
  const name = query.trim();
  const byId = useMemo(
    () => new Map(props.entries.map((entry) => [entry.id, entry])),
    [props.entries],
  );
  const count = (n: number) => `${n} ${n === 1 ? props.singular : props.plural}`;

  const edit = (id: Id) => setEditing({ id });
  const open = props.onOpen ?? edit;
  const header = (
    <ScreenHeader
      title={props.title}
      backLabel={isPhone ? backLabel : undefined}
      onBack={isPhone ? back : undefined}
      right={
        <Row gap={8} align="center">
          {props.headerAction}
          <CreateButton
            label={props.newLabel}
            disabled={online.disabled}
            hint={online.hint}
            onPress={() => setEditing({ newName: name })}
            testID={`${props.testID}-new`}
          />
        </Row>
      }
      testID={`${props.testID}-header`}
    />
  );

  return (
    <Screen testID={props.testID} header={header} tabs={props.tabs} tabSwipe={props.swipe}>
      <Stack gap={16}>
        {online.hint ? (
          <Text variant="small" color="warn" testID={`${props.testID}-offline`}>
            {online.hint}
          </Text>
        ) : null}
        <SearchOrCreate
          query={query}
          onQueryChange={setQuery}
          label={`${props.singular} suchen`}
          placeholder={props.searchPlaceholder}
          clearLabel="Suche leeren"
          hits={result.matches.map(({ item, matchedSynonym }) => ({
            key: item.id,
            title: item.name,
            detail: matchedSynonym ? `auch: ${matchedSynonym}` : props.subtitle(item),
          }))}
          onSelect={open}
          createOptions={result.canCreate ? [{ key: 'new', label: `„${name}“ anlegen` }] : []}
          onCreate={() => setEditing({ newName: name })}
          brake={
            result.similar
              ? {
                  question: `Meinst du ${result.similar.name}?`,
                  acceptLabel: 'Ja',
                  createAnywayLabel: 'Trotzdem neu',
                  onAccept: () => {
                    if (result.similar) open(result.similar.id);
                  },
                }
              : undefined
          }
          createDisabledHint={online.hint}
          testID={`${props.testID}-search`}
        />
        {name ? null : props.entries.length === 0 ? (
          <EmptyState
            icon={props.emptyIcon}
            title={`Noch keine ${props.plural}`}
            text={props.emptyText}
            testID={`${props.testID}-empty`}
          />
        ) : (
          <Stack gap={20}>
            {props.filter}
            <Text variant="small" color="muted" testID={`${props.testID}-count`}>
              {count(props.groups.reduce((sum, group) => sum + group.items.length, 0))}
            </Text>
            {props.groups.map((group) => (
              <Section
                key={group.key}
                title={group.label}
                testID={`${props.testID}-group-${group.key}`}
              >
                {props.renderItems ? (
                  props.renderItems(group.items, open)
                ) : (
                  <List>
                    {group.items.map((entry) => (
                      <ListRow
                        key={entry.id}
                        title={entry.name}
                        subtitle={props.subtitle(entry) || undefined}
                        onPress={() => open(entry.id)}
                        testID={`${props.testID}-row-${entry.id}`}
                      />
                    ))}
                  </List>
                )}
              </Section>
            ))}
          </Stack>
        )}
      </Stack>
      {editing && ('newName' in editing || byId.has(editing.id))
        ? props.renderEditor(editing, () => setEditing(undefined), edit)
        : null}
      {props.extra?.(edit)}
    </Screen>
  );
}
