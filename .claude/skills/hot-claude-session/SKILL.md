---
name: hot-claude-session
description: Pause all running work until a given time (token limit reached) and keep the session's prompt cache warm meanwhile - tell every running subagent to save its state and stop, stop wake-up watchers, then wake every 45 minutes with a short plan until one minute after the given time, and resume everything automatically. Use only when Enrico types /hot-claude-session <time>, e.g. "/hot-claude-session 11 Uhr".
argument-hint: '<HH:MM | HH Uhr>'
disable-model-invocation: true
---

# Keep the session warm while paused (hot-claude-session)

Enrico's token budget runs out and resets at a known time. Until then nothing should cost tokens,
but the prompt cache (lifetime 60 minutes) must not expire, because refilling it costs about 5 % of
the budget. And the session must resume on its own, without Enrico typing anything.

So: pause everything now, wake up every 45 minutes with a very short plan (each wake-up keeps the
cache warm), and at resume time + 1 minute continue the work.

Times are Berlin time (`TZ=Europe/Berlin`). Answer Enrico in German.

## 1. Read the time

- The argument is the resume time: `11`, `11 Uhr`, `11:00`, `1100` all mean `11:00`.
- With no argument, ask for the time. Do not guess it.
- If the time has already passed today, it means tomorrow. Say so in one line.
- Print the current Berlin time and the wake-up times you expect: every 45 minutes from the moment the agents have stopped, and always a last one at resume time + 1 minute.
  - Example: start 08:01, resume time 11:00 → 08:46, 09:31, 10:16, 11:01.

## 2. Pause everything

1. **Subagents.** Use `ListAgents` and your own list of background agents. Send every running agent the message below with `SendMessage`, and note each agent and its task in the state file (step 3):

   > Token limit pause until <HH:MM>. Save your work now:
   > - commit your work in progress to your branch and push it (no merge, never bypass hooks)
   > - note the next step in your spec or under tmp/<spec>/
   > - stop the dev servers, simulators and containers you started
   >
   > Then reply in one line: saved, and your next step. After that, stop and do nothing until I send "weiter".

2. **Background shells.** Stop every shell you started whose ending would wake you before the resume time, for example `gh run watch`, `until` loops and dev servers. Use `TaskStop`.
   - Stop only your own shells.
   - Stopping a watcher does not stop the CI run or deployment it watches.
   - Note each stopped shell and its command in the state file, so you can restart it.

3. **Wait for every agent's confirmation.** The replies arrive as notifications.
   - An agent may not answer within about 5 minutes.
   - Then note it as "nicht bestätigt" in the state file.
   - Go on with step 3 anyway.

## 3. State file

Write `tmp/hot-claude-session/state.md` (git-ignored). It must survive a context compaction. Put in:

- the resume time
- the paused agents: id, task, last reported step
- the stopped shells and their commands
- what happens at resume, in order

## 4. Wait loop

Start the script in the background with `run_in_background: true`. Do not poll it; its exit wakes you.

```sh
.claude/skills/hot-claude-session/scripts/wait-next.sh <HH:MM>
```

- It prints `WAKE <now> next=<HH:MM> final=<HH:MM>` or `FINAL <now>`.
- It never sleeps longer than 45 minutes.
- It wakes at resume time + 1 minute at the latest.
- It checks the wall clock every 30 seconds, so it also works after the Mac has slept.

On **`WAKE`**:

- Output the current plan in at most 8 short lines:
  - what is paused
  - what runs first at resume time
  - what comes next
  - the next wake-up time
- Then start the script again with the same argument.
- Make no other tool calls and read no files. Each wake-up should cost as little as possible.

On **`FINAL`**:

1. Send every paused agent "weiter: continue from your saved state", with `SendMessage`.
2. Restart the stopped shells from the state file.
3. Continue your own plan.
4. Tell Enrico in two or three lines that the work is running again.
5. Delete `tmp/hot-claude-session/state.md`.

## Rules

- Never resume an agent before `FINAL`, even if Enrico's limit seems to be back. If Enrico writes in between, his message comes first; he can end the pause himself ("weiter").
- If Enrico starts the skill again with a new time, stop the running wait script first (`TaskStop`), then use the new time.
- The script only waits. It runs no other command and needs no network access.
