---
name: sammelzweig
description: Run a larger topic (several specs, e.g. AI-agent steps or a sport phase) on its own collect branch `feat/<topic>` off develop, so several topics can be built in parallel and none half-finished reaches develop or a release. Covers creating the branch, sub-branches and PRs into it, what CI and preview do there, keeping it current, and the final merge into develop. Use when Enrico wants a topic collected ("Sammelzweig", "zentraler Feature-Branch", "erst nach dem Release nach develop"), or when parallel topics must not block a release.
argument-hint: "[topic-slug]"
---

# Collect branch (Sammelzweig)

`develop` stays releasable at any time. A topic that needs several specs before it is worth showing
(or that must wait for a release) collects on `feat/<topic>` instead. Several collect branches can
run at the same time (10.12.2026: `feat/ki-agent`, `feat/sport`).

## 1. Create it

```sh
git fetch origin
git push origin origin/develop:refs/heads/feat/<topic>
```

Record in the specs of the topic (and tell Enrico) which branch collects them and when it goes to
develop (e.g. "after the current release").

## 2. Work on it

- Every spec gets its own branch off the collect branch, named as usual:
  `git switch -c feat/NNNN-slug origin/feat/<topic>` (also `fix/…`, `refactor/…`).
- Its PR targets `feat/<topic>`, conventional title, `Spec: NNNN` in the body. Squash-merge it into
  the collect branch after green checks; the agent may do that itself.
- `checks.yml` runs on PRs into `feat/**` too (same jobs as for develop). There is no branch
  protection on collect branches, so "green" is your job: never merge red.
- Parallel sub-branches of one topic: tell each builder which files the others touch (agent
  instructions, shared sheets, `docs/specs/README.md`); whoever merges second rebases. Keep README
  spec-table rows sorted by number.
- Never reset the shared local database while other agents work; apply new migrations with
  `pnpm exec supabase migration up --local`.

## 3. What you cannot do there

- **No preview.** `preview.yml` delivers only `develop` (the environment allows nothing else). Test
  on the collect branch locally: desktop with Playwright, phone in the iPhone simulator, light and
  dark. Enrico sees it in the preview only after step 5.
- **No release.** Only develop reaches main.

## 4. Keep it current

When develop moves (fixes, a release, the hand-back from main), bring it in before the next
sub-branch starts and before the final merge:

```sh
git switch feat/<topic> && git pull
git merge origin/develop          # resolve, run pnpm check, push
```

Merge, do not rebase, a branch others are building on.

## 5. Into develop

When the topic is complete (and, if agreed, after the release):

1. `git merge origin/develop` into the collect branch, `pnpm format:check && pnpm check && pnpm build:web` green.
2. No full e2e suite here. Enrico wants the full suite only right before a production release
   (`release.yml` runs it anyway). The PR checks and each spec's own e2e files are enough.
3. `gh pr create --base develop --head feat/<topic>` with a conventional title and every
   `Spec: NNNN` of the topic in the body. Merge with **"Create a merge commit"** (allowed on
   develop) so each spec keeps its own squash commit and trailer.
4. Delete the branch, deploy the preview (`gh workflow run preview.yml --ref develop`), give Enrico
   the check list, then pause until he has tested.
