import {
  commitHeld,
  confirmArticle,
  deleteArticle,
  updateArticle,
  useAreas,
  useArticles,
  useRecipes,
  useRecurringItems,
  useShoppingItems,
} from '@housekeeping/api';
import {
  articleUsage,
  collapseSpaces,
  seriesRuleLabel,
  mergeTargets,
  articleNameExit,
  changedArticleName,
  validateArticleDraft,
  withTypedSynonym,
  type Article,
  type Id,
} from '@housekeeping/core';
import {
  Button,
  ChoiceChips,
  Chip,
  focusAfterChange,
  Icon,
  IconButton,
  List,
  ListRow,
  Notice,
  revealInScrollParent,
  Row,
  SearchOrCreate,
  Sheet,
  Stack,
  Surface,
  SwitchRow,
  Text,
  TextField,
  toast,
  useListDetailClose,
  type SheetAction,
  type SheetActions,
} from '@housekeeping/ui';
import {
  Fragment,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ComponentRef,
  type ReactNode,
  type Ref,
} from 'react';
import { View, type TextInput } from 'react-native';

import { useOpenRecipe } from '@/features/recipes/navigation';
import {
  ChangeProposalNotice,
  PROPOSAL_TITLE,
  type ChangeProposal,
} from '@/features/shell/change-proposal';
import { confirmFirst, discardFirst } from '@/features/shell/confirm-dialog';
import { useHeldSave } from '@/features/shell/held-save';
import { useOnlineOnly } from '@/features/shell/offline';
import { useRecurringForm } from '@/features/recurring/recurring-form';
import { AreaPicker } from '@/features/stores/area-picker';

import { DIET_OPTIONS, RULE_OPTIONS, type RuleChoice } from './labels';
import { errorMessage } from '@/features/shell/error-message';

const EDIT_TITLE = 'Artikel bearbeiten';

const FAILED = 'Das hat nicht geklappt.';
const messageOf = (error: unknown) => errorMessage(error, FAILED);

export interface ArticleEditorProps {
  articleId: Id;
  /** "Fertig" or ✕. */
  onClose: () => void;
  /** "Zusammenführen" with this target: the screen asks first (small window, AC-036). */
  onMerge: (targetId: Id) => void;
  /**
   * Spec 0128, REQ-003: a change the AI Agent proposes – `row` is the article with the proposed
   * values put in. They wait for "Speichern" (decision 3); ✕ saves nothing.
   */
  proposal?: ChangeProposal & { row: Article };
}

/** Spec 0128, decision 3: the fields a tap writes at once, held while a proposal is open. */
type PendingArticle = Pick<Article, 'diet' | 'isPantry' | 'defaultShoppingRule' | 'synonyms'>;

type Step = 'main' | 'area' | 'merge' | 'recurring';

/** A label above a field that is not a TextField. */
function FieldLabel(props: { children: string }) {
  return (
    <Text variant="smallStrong" style={{ marginBottom: 6 }}>
      {props.children}
    </Text>
  );
}

/** "Zusammenführen mit …": the other articles of the household; the article itself never shows. */
function MergeStep(props: {
  article: Article;
  onPick: (targetId: Id) => void;
  inputRef: Ref<ComponentRef<typeof TextInput>>;
}) {
  const articles = useArticles();
  const areas = useAreas();
  const [query, setQuery] = useState('');
  const hits = query.trim() ? mergeTargets(query, props.article.id, articles) : [];
  const areaName = (areaId: Id | undefined) => areas.find((area) => area.id === areaId)?.name;
  return (
    <Stack gap={12}>
      <Text color="muted">
        In welchem Artikel soll „{props.article.name}“ aufgehen? Rezepte, Posten und Synonyme ziehen
        mit.
      </Text>
      <SearchOrCreate
        query={query}
        onQueryChange={setQuery}
        label="Artikel suchen"
        placeholder="Artikel suchen …"
        clearLabel="Suche leeren"
        inputRef={props.inputRef}
        hits={hits.map((match) => ({
          key: match.item.id,
          title: match.item.name,
          detail: match.matchedSynonym ? `auch: ${match.matchedSynonym}` : undefined,
          meta: areaName(match.item.areaId),
        }))}
        onSelect={props.onPick}
        createOptions={[]}
        onCreate={() => {}}
        testID="article-merge-search"
      />
      {query.trim() && hits.length === 0 ? (
        <Text variant="small" color="muted" testID="article-merge-none">
          Kein anderer Artikel passt zu „{query.trim()}“.
        </Text>
      ) : null}
    </Stack>
  );
}

/**
 * "Artikel bearbeiten" (REQ-006): name, synonyms, area, Vorrat, diet, Standard-Einkaufsregel,
 * "In Rezepten", "Zusammenführen mit …" and "Löschen". The name is saved with "Fertig" (or Enter,
 * or when the field loses focus); every other field at once. Returns the parts, so the same editor
 * fills the medium window on phones and the right column on wide screens.
 */
export function useArticleEditor(props: ArticleEditorProps): {
  title: string;
  body: ReactNode;
  /** The buttons below the body, where there is no window (the right column, the item's step). */
  footer: ReactNode;
  /**
   * A window's head instead (spec 0054, REQ-007): "Fertig" of the main step; "Zurück ·
   * Regelmäßig kaufen · Anlegen" (or "Speichern" of an existing one) of the Dauerposten (I-05,
   * review 0004), with `windowFooter`.
   */
  actions?: SheetActions;
  windowFooter?: ReactNode;
  /** 0 the article, 1 a step in it (spec 0090, REQ-008). */
  step: number;
  /** Spec 0178, REQ-002 (E7-06): a synonym typed and not added; ✕ asks before it goes. */
  typed: boolean;
} {
  const articles = useArticles();
  const areas = useAreas();
  const recipes = useRecipes();
  const items = useShoppingItems();
  const recurringItems = useRecurringItems();
  const online = useOnlineOnly();
  const openRecipe = useOpenRecipe();
  const article = articles.find((candidate) => candidate.id === props.articleId);
  // Spec 0060, REQ-002: at most one Dauerposten per article.
  const recurring = recurringItems.find((item) => item.articleId === props.articleId);

  const [step, setStep] = useState<Step>('main');
  const mergeField = useRef<ComponentRef<typeof TextInput>>(null);
  // Every opening of "Regelmäßig kaufen" starts from what is stored (useRecurringForm `session`).
  const [recurringSession, setRecurringSession] = useState(0);
  const recurringForm = useRecurringForm({
    recurringId: recurring?.id,
    articleId: props.articleId,
    onDone: () => setStep('main'),
    onOpen: () => setStep('recurring'),
    session: recurringSession,
  });
  const { proposal } = props;
  const [name, setName] = useState(proposal?.row.name ?? article?.name ?? '');
  // The name the window opened with or saved last: only a change against it is saved (AC-057).
  const [shownName, setShownName] = useState(article?.name ?? '');
  const [pending, setPending] = useState<PendingArticle | undefined>(() =>
    proposal
      ? {
          diet: proposal.row.diet,
          isPantry: proposal.row.isPantry,
          defaultShoppingRule: proposal.row.defaultShoppingRule,
          synonyms: proposal.row.synonyms,
        }
      : undefined,
  );
  // The proposed area until one is picked in its step, which writes at once.
  const [proposedArea, setProposedArea] = useState(proposal !== undefined);
  const [synonym, setSynonym] = useState('');
  const [synonymError, setSynonymError] = useState<string | undefined>();
  const [error, setError] = useState<string | undefined>();
  // Spec 0215, REQ-006 (D14-04, Y14-02): what went wrong is seen where the window or the column
  // was scrolled to, and holds the focus a disabled "Erneut versuchen" dropped.
  const errorLine = useRef<ComponentRef<typeof View>>(null);
  useEffect(() => {
    if (!error || typeof requestAnimationFrame === 'undefined') return undefined;
    const frame = requestAnimationFrame(() => {
      const node = errorLine.current as unknown;
      revealInScrollParent(node, { align: 'nearest' });
      if (
        typeof document !== 'undefined' &&
        node instanceof HTMLElement &&
        (document.activeElement === null || document.activeElement === document.body)
      ) {
        node.focus({ preventScroll: true });
      }
    });
    return () => cancelAnimationFrame(frame);
  }, [error]);
  // Spec 0203, REQ-018 (O12-02): "Fertig" waits for the server; a lost connection keeps the window
  // open with the typed name, as in "Posten bearbeiten" (spec 0192, REQ-005).
  const held = useHeldSave();
  // A save of the name running now (blur starts it before the tap on "Fertig" arrives).
  const nameSave = useRef<Promise<boolean> | undefined>(undefined);
  const finishing = useRef(false);
  // "Prüfen" in a recipe leads to the next article in the same window (spec 0076, REQ-010).
  const [openedFor, setOpenedFor] = useState(props.articleId);
  if (openedFor !== props.articleId) {
    setOpenedFor(props.articleId);
    setStep('main');
    setRecurringSession((session) => session + 1);
    setName(article?.name ?? '');
    setShownName(article?.name ?? '');
    setSynonym('');
    setSynonymError(undefined);
    setError(undefined);
  }

  if (!article) return { step: 0, title: EDIT_TITLE, body: null, footer: null, typed: false };
  // What the window shows: the stored article, with a proposal's values until "Speichern".
  const shown: Article = {
    ...article,
    ...pending,
    ...(proposal && proposedArea ? { areaId: proposal.row.areaId } : {}),
  };

  const write = (action: () => void): boolean => {
    try {
      action();
      setError(undefined);
      return true;
    } catch (caught) {
      setError(messageOf(caught));
      return false;
    }
  };

  const newName = changedArticleName(shownName, name);
  const nameProblem =
    newName === undefined
      ? undefined
      : validateArticleDraft(
          { id: article.id, name: newName, synonyms: article.synonyms },
          articles,
        ).find((problem) => problem.field === 'name');
  // Blur, Enter and "Fertig" write nothing without a change (AC-057). One save at a time: "Fertig"
  // joins the one the blur started instead of finding the name already "saved".
  const saveName = (): Promise<boolean> => {
    if (newName === undefined) return Promise.resolve(true);
    if (nameProblem) return Promise.resolve(false);
    if (nameSave.current) return nameSave.current;
    setError(undefined);
    const saving = held
      .run(() => commitHeld(() => updateArticle(article.id, { name: newName })), article.name)
      .then((result) => {
        nameSave.current = undefined;
        if (!result.ok) {
          // Spec 0215, REQ-007 (O14-01): offline the offline hint says it, and it goes with the
          // network; as an error it stayed after the network was back.
          if (held.isOpen() && !online.disabled) setError(result.message);
          return false;
        }
        setShownName(newName);
        return true;
      });
    nameSave.current = saving;
    return saving;
  };
  /** Adds the typed synonym; false when it cannot be (the field says why). Nothing typed: true. */
  const addSynonym = (): boolean => {
    if (!collapseSpaces(synonym)) return true;
    const synonyms = withTypedSynonym(shown.synonyms, synonym);
    const [problem] = validateArticleDraft(
      { id: article.id, name: article.name, synonyms },
      articles,
    ).filter((candidate) => candidate.field === 'synonyms');
    if (problem) {
      setSynonymError(problem.message);
      return false;
    }
    if (pending) {
      setPending({ ...pending, synonyms });
      setSynonym('');
      return true;
    }
    if (!write(() => updateArticle(article.id, { synonyms }))) return false;
    setSynonym('');
    return true;
  };
  // Spec 0209, REQ-001 (O13-01): a typed name that cannot reach the server is never dropped
  // silently – "Fertig"/"Erneut versuchen" waits offline, closing asks.
  const nameExit = articleNameExit({
    changed: newName !== undefined,
    offline: online.disabled,
    notSaved: held.notSaved || error !== undefined || nameProblem !== undefined,
  });
  // Spec 0178, REQ-002 (E7-06): "Fertig" takes a typed synonym along, like the name.
  const done = async () => {
    // A second tap while the first waits for the server would add the typed synonym twice.
    if (finishing.current || nameExit.done === 'wait') return;
    finishing.current = true;
    const saved = online.disabled || ((await saveName()) && held.isOpen() && addSynonym());
    finishing.current = false;
    if (saved) props.onClose();
  };
  const removeSynonym = (removed: string) => {
    const synonyms = shown.synonyms.filter((candidate) => candidate !== removed);
    if (pending) setPending({ ...pending, synonyms });
    else write(() => updateArticle(article.id, { synonyms }));
  };
  /** A tap on a field: held while a proposal is open, else written at once. */
  const change = (patch: Partial<PendingArticle>) => {
    if (pending) setPending({ ...pending, ...patch });
    else
      write(() =>
        updateArticle(article.id, {
          ...patch,
          ...('defaultShoppingRule' in patch
            ? { defaultShoppingRule: patch.defaultShoppingRule ?? null }
            : {}),
        }),
      );
  };
  /**
   * Spec 0128, REQ-003: "Speichern" of a proposal – the name and what differs from the stored
   * article in one updateArticle, as the fields would write it one by one.
   */
  const saveProposal = () => {
    if (!proposal || !pending || online.disabled || nameProblem) return;
    // Spec 0178, REQ-002: "Speichern" takes a typed synonym along, as "Fertig" does.
    const typedSynonyms = withTypedSynonym(pending.synonyms, synonym);
    if (typedSynonyms.length > pending.synonyms.length) {
      const [problem] = validateArticleDraft(
        { id: article.id, name: article.name, synonyms: typedSynonyms },
        articles,
      ).filter((candidate) => candidate.field === 'synonyms');
      if (problem) {
        setSynonymError(problem.message);
        return;
      }
    }
    const patch = {
      ...(newName === undefined ? {} : { name: newName }),
      ...(pending.diet === article.diet ? {} : { diet: pending.diet }),
      ...(pending.isPantry === article.isPantry ? {} : { isPantry: pending.isPantry }),
      ...(pending.defaultShoppingRule === article.defaultShoppingRule
        ? {}
        : { defaultShoppingRule: pending.defaultShoppingRule ?? null }),
      ...(JSON.stringify(typedSynonyms) === JSON.stringify(article.synonyms)
        ? {}
        : { synonyms: typedSynonyms }),
      ...(proposedArea && proposal.row.areaId !== article.areaId
        ? { areaId: proposal.row.areaId ?? null }
        : {}),
    };
    if (Object.keys(patch).length > 0 && !write(() => updateArticle(article.id, patch))) return;
    proposal.onSaved();
    props.onClose();
  };

  const usage = articleUsage(article.id, recipes, items);
  // Asks first (spec 0036, Entscheidung 1).
  const remove = () =>
    confirmFirst({
      title: `„${article.name}“ löschen?`,
      // Spec 0060, AC-012: its Dauerposten goes with it.
      message: recurring ? 'Der Dauerposten wird mit gelöscht.' : undefined,
      confirmLabel: 'Löschen',
      onConfirm: () => {
        if (!write(() => deleteArticle(article.id))) return;
        props.onClose();
        toast.show({ message: `„${article.name}“ gelöscht` });
      },
      testID: 'confirm-delete-article',
    });

  const area = areas.find((candidate) => candidate.id === shown.areaId);
  // Text fields and choice chips have no greyed-out look of their own; offline they get one.
  const offlineGrey = online.disabled ? { opacity: 0.45 } : undefined;
  const rule: RuleChoice = shown.defaultShoppingRule ?? 'unset';

  // A typed synonym, or a typed name that would go unsaved (spec 0209, REQ-001), asks first.
  const typed = collapseSpaces(synonym) !== '' || (!proposal && nameExit.closeAsks);
  // A step's head says "‹ Zurück" top left, as every window's head does (spec 0090, REQ-008).
  const stepBack: SheetAction = {
    label: 'Zurück',
    icon: 'chevron-left',
    onPress: () => setStep('main'),
    testID: 'article-step-back',
  };
  if (step === 'area') {
    return {
      step: 1,
      typed,
      title: `Bereich für ${article.name}`,
      body: (
        <AreaPicker
          articleId={article.id}
          currentAreaId={shown.areaId}
          onPicked={() => {
            setProposedArea(false);
            setStep('main');
          }}
          testID="article-area"
        />
      ),
      footer: (
        <Button
          label="Zurück"
          icon="chevron-left"
          variant="secondary"
          onPress={() => setStep('main')}
          testID="article-step-back"
        />
      ),
      actions: { cancel: stepBack },
    };
  }
  if (step === 'recurring') {
    const back = stepBack;
    const remove = recurringForm.remove ? (
      <Button {...recurringForm.remove} variant="ghost" />
    ) : null;
    return {
      step: 1,
      typed,
      title: recurring ? 'Dauerposten bearbeiten' : 'Regelmäßig kaufen',
      body: recurringForm.body,
      footer: (
        <Row gap={10} wrap style={{ justifyContent: 'flex-end' }}>
          <Button {...back} variant="secondary" />
          {remove}
          <Button {...recurringForm.save} />
        </Row>
      ),
      actions: { primary: recurringForm.save, cancel: back },
      windowFooter: remove,
    };
  }
  if (step === 'merge') {
    return {
      step: 1,
      typed,
      title: `${article.name} zusammenführen mit …`,
      body: (
        <MergeStep
          article={article}
          inputRef={mergeField}
          onPick={(targetId) => {
            setStep('main');
            props.onMerge(targetId);
          }}
        />
      ),
      footer: (
        <Button
          label="Zurück"
          icon="chevron-left"
          variant="secondary"
          onPress={() => setStep('main')}
          testID="article-step-back"
        />
      ),
      actions: { cancel: stepBack },
    };
  }

  const body = (
    <Stack gap={18}>
      {proposal ? (
        <View style={{ gap: 10 }}>
          <Text variant="cardTitle" numberOfLines={2} testID="article-proposal-title">
            {article.name}
          </Text>
          <ChangeProposalNotice proposal={proposal} testID="article-proposal" />
        </View>
      ) : null}
      {article.needsReview && !proposal ? (
        <Notice
          icon="circle-alert"
          text="Neu aus Rezepten – stimmen Name, Bereich und Ernährung?"
          action={
            <Button
              label="Passt so"
              variant="link"
              size="sm"
              disabled={online.disabled}
              hint={online.hint}
              onPress={() => write(() => confirmArticle(article.id))}
              testID="article-confirm"
            />
          }
          testID="article-needs-review"
        />
      ) : null}
      {/* Spec 0209, REQ-002 (O13-02): what went wrong stands at the top, where one looks, and
          replaces the offline hint: one sentence, not two. */}
      {error ? (
        <View
          ref={errorLine}
          accessibilityRole="alert"
          {...({ tabIndex: -1 } as object)}
          style={{ outlineWidth: 0 }}
        >
          <Text variant="small" color="warn" testID="article-error">
            {error}
          </Text>
        </View>
      ) : online.hint ? (
        <Text variant="small" color="warn" testID="article-offline-hint">
          {online.hint}
        </Text>
      ) : null}
      <View style={offlineGrey}>
        <TextField
          label="Name"
          value={name}
          onChangeText={(value) => {
            setName(value);
            setError(undefined);
            held.clearNotSaved();
          }}
          // A proposal saves its name with "Speichern" (spec 0128, decision 3).
          onSubmitEditing={() => (proposal ? undefined : void saveName())}
          onBlur={() => (proposal ? undefined : void saveName())}
          returnKeyType="done"
          editable={!online.disabled}
          error={nameProblem?.message}
          testID="article-name"
        />
        {nameProblem?.kind === 'taken' ? (
          <View style={{ alignSelf: 'flex-start' }}>
            <Button
              label="Zusammenführen …"
              variant="link"
              size="sm"
              disabled={online.disabled}
              hint={online.hint}
              onPress={() => props.onMerge(nameProblem.existing.id)}
              testID="article-name-merge"
            />
          </View>
        ) : null}
      </View>

      <View>
        <FieldLabel>Synonyme</FieldLabel>
        {shown.synonyms.length > 0 ? (
          <Row wrap gap={8} style={{ marginBottom: 8 }}>
            {shown.synonyms.map((entry, index) => (
              <Chip
                key={entry}
                label={entry}
                removable
                disabled={online.disabled}
                accessibilityLabel={`${entry} entfernen`}
                onPress={() => removeSynonym(entry)}
                testID={`article-synonym-${index}`}
              />
            ))}
          </Row>
        ) : null}
        <View style={offlineGrey}>
          <TextField
            accessibilityLabel="Synonym hinzufügen"
            placeholder="Synonym hinzufügen, z. B. Karotten"
            value={synonym}
            onChangeText={(value) => {
              setSynonym(value);
              setSynonymError(undefined);
            }}
            onSubmitEditing={addSynonym}
            blurOnSubmit={false}
            returnKeyType="done"
            editable={!online.disabled}
            error={synonymError}
            hint={synonymError ? undefined : 'Andere Namen, unter denen die Suche ihn findet'}
            right={
              synonym.trim() ? (
                <IconButton
                  icon="plus"
                  label="Synonym hinzufügen"
                  keepsField
                  size={36}
                  disabled={online.disabled}
                  onPress={addSynonym}
                  testID="article-synonym-add"
                />
              ) : undefined
            }
            testID="article-synonym-input"
          />
        </View>
      </View>

      <View style={{ gap: 4 }}>
        <List>
          <ListRow
            title="Bereich"
            trailing={
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, flexShrink: 1 }}>
                <Text color="muted" numberOfLines={1} testID="article-area-name">
                  {area?.name ?? 'Ohne Bereich'}
                </Text>
                <Icon name="chevron-right" size={18} color="muted" />
              </View>
            }
            accessibilityLabel={`Bereich: ${area?.name ?? 'Ohne Bereich'}`}
            disabled={online.disabled}
            onPress={() => setStep('area')}
            testID="article-area"
          />
        </List>
        <SwitchRow
          label="Vorrat"
          description="Im Vorratscheck zuerst abgewählt"
          value={shown.isPantry}
          disabled={online.disabled}
          onValueChange={(isPantry) => change({ isPantry })}
          testID="article-pantry"
        />
        {/* Spec 0060, REQ-002: "Regelmäßig kaufen ›" or the rhythm of its Dauerposten. */}
        <List>
          <ListRow
            title={recurring ? 'Regelmäßig' : 'Regelmäßig kaufen'}
            trailing={
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, flexShrink: 1 }}>
                {recurring ? (
                  <Text color="muted" numberOfLines={1} testID="article-recurring-rule">
                    {recurring.paused
                      ? 'pausiert'
                      : seriesRuleLabel(recurring.rule, recurring.startsOn)}
                  </Text>
                ) : null}
                <Icon name="chevron-right" size={18} color="muted" />
              </View>
            }
            accessibilityLabel={
              recurring
                ? `Regelmäßig: ${
                    recurring.paused
                      ? 'pausiert'
                      : seriesRuleLabel(recurring.rule, recurring.startsOn)
                  }`
                : 'Regelmäßig kaufen'
            }
            onPress={() => {
              setRecurringSession((session) => session + 1);
              setStep('recurring');
            }}
            testID="article-recurring"
          />
        </List>
      </View>

      <View style={offlineGrey} pointerEvents={online.disabled ? 'none' : 'auto'}>
        <FieldLabel>Ernährung</FieldLabel>
        <ChoiceChips
          label="Ernährung"
          options={DIET_OPTIONS}
          value={shown.diet}
          onChange={(diet) => {
            if (!online.disabled) change({ diet });
          }}
          testID="article-diet"
        />
      </View>

      <View style={offlineGrey} pointerEvents={online.disabled ? 'none' : 'auto'}>
        <FieldLabel>Standard-Einkaufsregel</FieldLabel>
        <ChoiceChips<RuleChoice>
          label="Standard-Einkaufsregel"
          options={RULE_OPTIONS}
          value={rule}
          onChange={(choice) => {
            if (online.disabled || choice === 'unset') return;
            change({ defaultShoppingRule: choice });
          }}
          testID="article-rule"
        />
        <Text variant="small" color="muted" style={{ marginTop: 6 }}>
          {rule === 'unset'
            ? 'Noch nicht festgelegt – neue Zutaten richten sich nach ihrer Menge.'
            : 'Wird für neue Zutaten im Rezept vorgeschlagen.'}
        </Text>
      </View>

      <View testID="article-recipes">
        <FieldLabel>In Rezepten</FieldLabel>
        {usage.recipes.length === 0 ? (
          <Text color="muted">In keinem Rezept</Text>
        ) : (
          <Row wrap gap={4}>
            {usage.recipes.map((recipe) => (
              <Button
                key={recipe.id}
                label={recipe.title}
                variant="link"
                size="sm"
                onPress={() => {
                  props.onClose();
                  openRecipe(recipe.id);
                }}
                testID={`article-recipe-${recipe.id}`}
              />
            ))}
          </Row>
        )}
      </View>

      {proposal ? null : (
        <View style={{ gap: 8 }}>
          <Row wrap gap={10}>
            <Button
              label="Zusammenführen mit …"
              icon="layers"
              variant="secondary"
              disabled={online.disabled}
              hint={online.hint}
              // The search takes the cursor within the tap (code review 03.12.; spec 0055, REQ-001).
              onPress={() =>
                focusAfterChange(
                  () => setStep('merge'),
                  () => mergeField.current,
                )
              }
              testID="article-merge"
            />
            <Button
              label="Löschen"
              icon="trash"
              variant="ghost"
              disabled={online.disabled || !usage.canDelete}
              hint={online.hint ?? usage.deleteBlockedReason}
              onPress={remove}
              testID="article-delete"
            />
          </Row>
          {usage.deleteBlockedReason ? (
            <Text variant="small" color="muted" testID="article-delete-reason">
              {usage.deleteBlockedReason}
            </Text>
          ) : null}
        </View>
      )}
    </Stack>
  );

  const doneAction: SheetAction = proposal
    ? {
        label: 'Speichern',
        icon: 'check',
        disabled: online.disabled || nameProblem !== undefined,
        hint: online.hint,
        onPress: saveProposal,
        testID: 'article-proposal-save',
      }
    : {
        label: held.notSaved ? 'Erneut versuchen' : 'Fertig',
        disabled: nameExit.done === 'wait' || (!online.disabled && nameProblem !== undefined),
        hint: nameExit.done === 'wait' ? online.hint : undefined,
        onPress: done,
        testID: 'article-done',
      };
  return {
    step: 0,
    title: proposal ? PROPOSAL_TITLE : EDIT_TITLE,
    body,
    footer: (
      <Row gap={10} style={{ justifyContent: 'flex-end' }}>
        <Button {...doneAction} />
      </Row>
    ),
    // Spec 0183, REQ-001 (F9-05): every field writes at once and the name when its field is
    // left, so closing keeps the changes like "Fertig": no "Abbrechen" that seems to drop them
    // (as in "Eintrag bearbeiten"). A proposal saves only with "Speichern" and keeps it.
    actions: proposal ? { primary: doneAction } : { cancel: null, primary: doneAction },
    typed,
  };
}

/** "Artikel bearbeiten" on phones: a medium window (AC-028). */
export function ArticleSheet(
  props: ArticleEditorProps & {
    visible: boolean;
    /** In place of "Artikel bearbeiten" while several are checked: "Artikel 1 von 3". */
    title?: string;
  },
) {
  const editor = useArticleEditor(props);
  return (
    <Sheet
      visible={props.visible}
      size="m"
      title={(editor.title === EDIT_TITLE && props.title) || editor.title}
      onClose={() => discardFirst(editor.typed, props.onClose)}
      footer={editor.actions ? editor.windowFooter : editor.footer}
      actions={editor.actions}
      step={editor.step}
      // "Artikel 2 von 3" starts at the top (spec 0107, REQ-005).
      contentKey={props.articleId}
      testID="article-sheet"
    >
      {/* Fresh fields for the next article: its switch does not slide over from the last one. */}
      <Fragment key={props.articleId}>{editor.body}</Fragment>
    </Sheet>
  );
}

/** "Artikel bearbeiten" in the right column of "Liste und Detail" (AC-025). */
export function ArticlePanel(
  props: ArticleEditorProps & {
    /**
     * Spec 0215, REQ-005 (Y14-02): set while it shows; another row chosen in the list leaves
     * through it, so a typed name asks "Änderungen verwerfen?" as ✕ does.
     */
    leaveRef?: { current: ((then: () => void) => void) | undefined };
  },
) {
  const editor = useArticleEditor(props);
  const close = () => discardFirst(editor.typed, props.onClose);
  const { leaveRef } = props;
  const typed = editor.typed;
  useLayoutEffect(() => {
    if (!leaveRef) return undefined;
    leaveRef.current = (then) => discardFirst(typed, then);
    return () => {
      leaveRef.current = undefined;
    };
  }, [leaveRef, typed]);
  const closeRef = useListDetailClose(close);
  return (
    <Surface testID="article-panel" padding={20} style={{ gap: 18 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <Text
          variant="heading"
          heading
          style={{ flex: 1, minWidth: 0 }}
          testID="article-panel-title"
        >
          {editor.title}
        </Text>
        <IconButton
          ref={closeRef}
          icon="x"
          label="Schließen"
          onPress={close}
          testID="article-panel-close"
        />
      </View>
      {editor.body}
      {editor.footer}
    </Surface>
  );
}
