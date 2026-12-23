---
paths:
  - 'packages/api/**'
  - 'packages/core/**'
  - 'supabase/**'
---

# Sync

The concept is in `docs/architecture/sync.md` (ADR-0008). These rules must never be violated.

- **Reads come from the local cache.** UI code reads reactively from the cache in `packages/api`.
  It never awaits a network request to show data.
- **Three online-only reads:** the version check; the messages of a KI-Agent chat, loaded
  through `ai-agent` from Foundry, while the chat list (`ai_chats`) is cached and synced
  (ADR-0018); and the agent's search by meaning with its status (`search-embeddings`, vectors in
  `private.search_embeddings`, never synced, ADR-0022).
  Notices behind the bell are derived from the
  cache by `dueNotices` in `packages/core` (ADR-0017); the acknowledged ones live in the member's
  own synced row of `notification_settings`, readable only by herself and written only through
  `acknowledge_notices`.
- The version check reads `/version.json` (`cache: 'no-store'`, never from the service worker
  cache) and `public.min_app_version()` online, at start and on returning to the foreground
  (ADR-0015). Without network it does nothing: no hint, no error, no lock. Below the minimum
  version, write commands are disabled as when offline and the offline queue is held; reads and the
  delta sync continue.
- **Writes are online.** They go straight to Supabase (API or RPC), followed by a delta sync. When
  offline, write actions are disabled with a clear hint. They are never queued silently.
- **Offline writes exist only in store mode, for packing and for trainings**: check/uncheck ("checking wins"),
  "not here", add item, assign area (ADR-0008 addendum); starting the household's Einkaufsgang,
  "ein andermal" and back, ending it ("Einkauf beenden", or "Fertig" with nothing left open; spec
  0108, spec 0119, ADR-0008 addendum 2026-12-10);
  packing / unpacking a packing item, also
  "Alles einpacken" and "Für die Rückreise zurücksetzen" (ADR-0013, "checking wins" via
  `pack_seq`); saving and deleting a training in Sport, the whole document with an id from the
  device and the state it was built on: a state another device saved meanwhile is merged by exercise
  and set id (`mergeWorkouts` in core), the later change of the same set wins and the losing device
  says so; an entry without a base goes the old way (last edited wins as a whole); what was
  trained keeps its day when the plan moved meanwhile (spec 0229); deleting the
  training wins except "Rückgängig" (ADR-0024 with its addendum, specs 0111 and 0223; trainings go
  through the queue online too). They go through the offline queue, one RPC per action; a
  contiguous run of packing entries of one household goes as one `set_packing_items_packed` call.
  A refused training stays on the device as rejected; other refused entries are dropped. A training
  whose pull before merging keeps failing is skipped until a pull works; it never holds up the rest
  (spec 0228). Adding
  another offline write needs a spec and an ADR addendum.
- **Multi-row actions are one RPC in one transaction.** No client-side sequences of writes that
  can stop halfway.
- **Every synced table has a server-set `updated_at`** (trigger) and a delete trigger into
  `deleted_records`. Without both, the delta sync silently misses changes.
- **The cursor advances only after a sync step fully succeeded**, and every delta query overlaps by
  the safety window. Applying the same row twice must be harmless (upsert).
- **The cache is disposable.** Changing its shape bumps the cache version and triggers a full load.
  Never migrate cache data in place.
- **Realtime is only a signal** that triggers the normal delta sync. Never apply realtime payloads
  to the cache directly.
- **Sync and merge logic are pure functions in `packages/core`** with unit tests. `packages/api`
  only does I/O.
- **Sign-out clears the cache and the offline queue** (after a warning with the number of unsent
  changes). After an `await`, check `ctx.cleared` before touching the device storage or pulling: both
  may belong to the next person by then (spec 0228).
