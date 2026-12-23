// Spec 0216 (review 15, KI-Agent): the recipe page and the agent cards have no component tests, so
// the wiring is read from the source. What a card from "Verlauf" says and shows is tested in core
// (agent-apply.test.ts, agent-card-rows.test.ts: loadedEntryDetail, loadedEntityRefs, proposedLine).
//   node --test apps/app/scripts/agent-0216.test.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const features = path.resolve(here, '../src/features');
const read = (file) => readFileSync(path.join(features, file), 'utf8');

test('AC-008 (K15-02): a recipe that was only a draft when its page opened was not worked out', () => {
  assert.match(
    read('recipes/recipe-detail.tsx'),
    /const \[openedUnfinished\] = useState\(\s*\(\) => !props\.unsaved && isUnfinishedRecipe\(recipe\),?\s*\);/,
  );
});

test('AC-005 to AC-007 (K15-01): the cards from "Verlauf" use the core lines and tiles', () => {
  const proposal = read('ai-agent/agent-proposal-card.tsx');
  assert.match(proposal, /props\.loaded\s*\?\s*loadedEntryDetail\(entry\)/);
  assert.match(proposal, /loadedEntityRefs\(proposal\.actions, data\)/);
  assert.doesNotMatch(proposal, /namedEntity\(/);
  const drafts = read('ai-agent/agent-draft-card.tsx');
  assert.match(drafts, /props\.loaded\s*\?\s*proposedLine\(line\.detail\)/);
  assert.match(drafts, /state\.phase === 'open' && !props\.loaded\s*\?\s*line\.problems\.map/);
});
