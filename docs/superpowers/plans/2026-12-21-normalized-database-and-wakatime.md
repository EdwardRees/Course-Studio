# Normalized Course Database + WakaTime Heartbeats Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the one-JSON-blob-per-course SQLite storage with a relational schema (verified, backed-up, automatic migration), then add WakaTime heartbeats for time spent in the planner per course/day.

**Architecture:** New server-only modules under `planner/src/lib/server/course-db/` take a `Db` handle (so tests use `:memory:`), expose `readCourse` / `writeCourse` (diff-based) / side-key helpers / `migrateV1ToV2`. `db.server.ts` keeps its public API (`getCourse`, `saveCourse`, …) and delegates. WakaTime is a separate small server route that spawns `wakatime-cli`.

**Tech Stack:** SvelteKit 2 / Svelte 5, better-sqlite3 (dev/Docker) and `bun:sqlite` (Tauri sidecar, via `build-server.ts` patching), Vitest `server` project (node), Bun.

**Spec:** `docs/superpowers/specs/2026-12-21-normalized-database-design.md` and `docs/superpowers/specs/2026-12-21-wakatime-design.md`

All paths below are relative to `<repo>/planner/` unless noted. Run commands from there.

## Global Constraints

- `getCourse(id): Course | null` and `saveCourse(id, course)` keep their signatures; the `Course` shape in `src/lib/types.ts` is unchanged. No UI, no new client endpoints (except the WakaTime heartbeat), no change to the `PUT /api/courses/:id` payload.
- Schema version: `PRAGMA user_version = 2` (v1 = legacy blob). Backup file: `<id>.db.v1.bak`, never overwritten.
- Ids are preserved verbatim; `id` is the primary key per table; `position` INTEGER is **non-unique**; every child table has an FK to its parent with `ON DELETE CASCADE`; `PRAGMA foreign_keys = ON`.
- NULL column == property absent in `Course`; empty string/array is stored as-is and must round-trip distinctly from absent.
- **Only use the API subset shared by better-sqlite3 and `bun:sqlite`**: `prepare().run/get/all`, `exec`, `transaction`. Do NOT use `db.pragma()`, `db.backup()` or `.iterate()`; set/read pragmas via `exec('PRAGMA …')` / `prepare('PRAGMA …').get()`.
- Server-only code: never import `course-db/*` or `db.server.ts` from client code.
- No ORM. Prettier style of the repo (tabs).
- Side-key setters never throw on rows referencing missing bank topics: drop and `console.warn`.
- WakaTime: spawn with an argv array (no shell), `--entity=…` style args, ignore all failures, no-op if CLI missing or `WAKATIME_DISABLED=1`; category `designing` (edit) / `planning` (browse); `--entity-type app`; `--plugin "course-studio/1.0.0"`.
- Commit only after tests for the task pass; end commit messages with the co-author trailer given in the session.

## Review Focus

1. Moving a day between weeks (`moveDay`) must not lose the day's content: upserts (new `week_id`) must run before deletes, or the old week's cascade deletes it. Test in Task 3.
2. Fresh/empty courses (`POST /api/courses` makes 15 empty weeks; `[courseId]` page uses `defaultCourse()` when none stored) round-trip to the same shape. Test in Task 3.
3. Large and awkward content: assignment file content > 1 MB, unicode/emoji, CRLF, `'` and `"` characters, strings that look like JSON round-trip byte-identically. Test in Task 3.
4. A killed/failed migration leaves the original file at v1, readable by the backup, and a retry after failure does not overwrite an existing `.v1.bak`. Test in Task 5.
5. WakaTime args from hostile course/day names (leading `-`, quotes, unicode, empty course name) never become flags or break the call. Test in Task 8.

---

## File Structure

- Create `src/lib/server/course-db/types.ts` — `Db` interface (minimal prepare/exec/transaction surface), `SCHEMA_VERSION`.
- Create `src/lib/server/course-db/schema.ts` — DDL + `ensureSchema(db)`.
- Create `src/lib/server/course-db/sync.ts` — generic `syncRows` diff helper.
- Create `src/lib/server/course-db/course.ts` — `readCourse`, `writeCourse`.
- Create `src/lib/server/course-db/sidekeys.ts` — edges / positions / prerequisites.
- Create `src/lib/server/course-db/migrate.ts` — `normalizeLegacyCourse`, `compareCourses`, `migrateV1ToV2`, `migrateFile`.
- Create `scripts/migrate-db.ts` — CLI.
- Modify `src/lib/db.server.ts` — delegate; delete `migrateWeek`/`migrateAssignment`.
- Create `src/lib/server/wakatime.ts`, `src/routes/api/wakatime/heartbeat/+server.ts`, client helper `src/lib/wakatime.ts`.
- Tests next to sources: `*.test.ts` in the same folders (picked up by the `server` Vitest project).
- Modify `README.md`, `<repo>/CLAUDE.md` (Database / data-flow sections).

---

### Task 1: Schema and Db interface

**Files:** Create `src/lib/server/course-db/types.ts`, `schema.ts`; Test `schema.test.ts`.

**Interfaces:**
- Produces: `interface Db { exec(sql: string): void; prepare(sql: string): Stmt; transaction<T>(fn: () => T): () => T }` where `Stmt` has `run(...p): {changes:number}`, `get(...p): unknown`, `all(...p): unknown[]`; `const SCHEMA_VERSION = 2`; `createTables(db: Db): void` (DDL only, `CREATE TABLE IF NOT EXISTS`; no pragmas, safe to call inside a transaction) and `ensureSchema(db: Db): void` (idempotent: `exec('PRAGMA foreign_keys = ON')`, then in one transaction `createTables` + `PRAGMA user_version = 2`). Callers that open a DB must run `PRAGMA foreign_keys = ON` themselves outside any transaction; it is a no-op inside one.
- Tables/columns exactly as the spec's Schema section: `course`, `holidays`, `topic_bank`, `weeks`, `days`, `topics`, `subtopics`, `activities`, `itinerary_items`, `quizzes`, `questions(id, quiz_id, position, type, data)`, `assignments`, `assignment_files`, `concept_edges(from_topic, to_topic)`, `concept_node_positions(topic_id, x, y)`, `prerequisites(course_id, position)`. One deliberate choice: **week-level `multilingual_support` is a single JSON column** (not two columns) for fidelity of absent vs `{}`.

- [ ] **Step 1: Write failing tests** in `schema.test.ts` using `new Database(':memory:')` from better-sqlite3: `creates all tables and sets user_version 2`; `ensureSchema is idempotent`; `deleting a week cascades to days, topics, subtopics, quizzes, questions, assignments, assignment_files`; `deleting a topic_bank row cascades to concept_edges and concept_node_positions`.
- [ ] **Step 2:** Run `npx vitest run src/lib/server/course-db/schema.test.ts` → FAIL (module missing).
- [ ] **Step 3:** Implement `schema.ts` per Interfaces.
- [ ] **Step 4:** Re-run → PASS.
- [ ] **Step 5:** `git add src/lib/server/course-db && git commit -m "feat(db): v2 relational schema"`.

### Task 2: Generic diff helper

**Files:** Create `sync.ts`; Test `sync.test.ts`.

**Interfaces:**
- Produces: `syncRows(db: Db, table: string, columns: string[], scope: {where: string; params: unknown[]}, incoming: Array<Record<string, unknown>>): {inserted:number; updated:number; deleted:number}` — loads the existing row for each incoming `id` **from the whole table (not limited to scope — a row may have moved to a new parent)**, upserts rows whose column values differ (or are missing), **does not delete**; `scope` is accepted for signature symmetry but only `deleteMissing` uses it; and `deleteMissing(db, table, scope, keepIds: string[]): number`. Split on purpose so the caller can run all upserts before any deletes (Review Focus 1). Values compared after normalizing (`number`/`string`/`null`; booleans as 0/1).
- Consumes: `Db` from Task 1.

- [ ] **Step 1: Failing tests** against a toy table: `identical rows -> zero changes (compare via select total_changes() before/after)`; `one changed column -> one update`; `new id -> insert`; `deleteMissing removes only rows in scope not in keepIds`; `a row moved to a different parent via the scope-less upsert path updates parent column`.
- [ ] **Step 2:** Run → FAIL. **Step 3:** Implement. **Step 4:** PASS. **Step 5:** commit `feat(db): diff-sync helper`.

### Task 3: readCourse / writeCourse

**Files:** Create `course.ts`; Test `course.test.ts`.

**Interfaces:**
- Consumes: `Db`, `ensureSchema`, `syncRows`, `deleteMissing`, `Course` types.
- Produces: `readCourse(db: Db): Course | null` (null when `course` table has no row; arrays ordered by `position`; absent optionals omitted, not `undefined`-valued keys); `writeCourse(db: Db, course: Course): void` (single `db.transaction`; phase 1 upserts top-down — course row, holidays, topic_bank, weeks, days, topics, subtopics, activities, itinerary, quizzes, questions, assignments, files; phase 2 deletes missing bottom-up by scope. Positions are the array indices. `questions.data` is JSON of the question minus `id`/`type`. JSON columns: week `enduring_understandings`, `essential_questions`, `multilingual_support`; day `learning_objectives`, `differentiation`, `multilingual_support`; course `meeting_days`, both banks.)

- [ ] **Step 1: Failing tests** (`:memory:` DB). Fixtures built inline:
  - `round-trips a fully populated course` — every optional field present, all five question types, holidays, banks (assert `toEqual(original)` after `JSON.parse(JSON.stringify(...))` of the result).
  - `round-trips a minimal course` (only required fields) and `round-trips makeWeek() x15 with empty topicBank` (Review Focus 2); assert optional keys are absent (`'itinerary' in day === false`).
  - `distinguishes empty from absent` (`learningObjectives: []` stays `[]`; missing stays missing; `multilingualSupport: {}` stays `{}`).
  - `preserves array order` for weeks, days, topics, subtopics, files, questions after a reorder + re-save.
  - `re-saving an unchanged course changes zero rows` (`total_changes` delta 0).
  - `editing one file's content changes exactly one row`.
  - `moving a day to another week keeps its topics/assignments/quizzes` (Review Focus 1).
  - `removing a quiz/week/file deletes its descendants`.
  - `round-trips awkward content` (> 1 MB string, emoji, CRLF, quotes, JSON-looking text) (Review Focus 3).
  - `readCourse returns null on an empty db`.
- [ ] **Step 2:** `npx vitest run src/lib/server/course-db/course.test.ts` → FAIL. **Step 3:** Implement. **Step 4:** PASS. **Step 5:** commit `feat(db): read/write normalized course`.

### Task 4: Side keys

**Files:** Create `sidekeys.ts`; Test `sidekeys.test.ts`.

**Interfaces:**
- Produces: `getConceptEdges(db): Array<{from:string;to:string}>`, `setConceptEdges(db, edges): void`, `getConceptNodePositions(db): Record<string,{x:number;y:number}>`, `setConceptNodePositions(db, p): void`, `getPrerequisites(db): string[]`, `setPrerequisites(db, ids: string[]): void`. Setters replace the whole set in a transaction; edges/positions whose topic id is not in `topic_bank` are dropped with `console.warn`; prerequisite order preserved via `position`.

- [ ] **Step 1: Failing tests:** `edges round-trip in order`; `edge to a missing bank topic is dropped, not thrown`; `positions round-trip`; `deleting a bank topic via writeCourse removes its edges and positions`; `prerequisites round-trip in order`.
- [ ] **Steps 2–5** as before; commit `feat(db): concept edges, positions, prerequisites tables`.

### Task 5: Migration

**Files:** Create `migrate.ts`; Test `migrate.test.ts`.

**Interfaces:**
- Produces:
  - `normalizeLegacyCourse(raw: unknown): { course: Course; dropped: string[] }` — move the logic of `migrateWeek`/`migrateAssignment` from `db.server.ts` here verbatim, plus `topicBank ??= []`, bank defaults; `dropped` lists unknown keys discarded (e.g. `"weeks[2].days[1].foo"`).
  - `compareCourses(a: Course, b: Course): string[]` — list of differing paths, key-order-insensitive, absent ≡ absent, `[]` ≠ absent.
  - `migrateV1ToV2(db: Db): { migrated: boolean; counts: Record<string,number>; dropped: string[] }` — no-op if `user_version >= 2`; in **one transaction** (before it: `exec('PRAGMA foreign_keys = ON')`; inside it call `createTables`, never `ensureSchema`, so a rollback leaves no v2 tables and `user_version` untouched): read legacy `course_data` rows, normalize, `writeCourse`, copy `prerequisites`/`concept_edges`/`concept_node_positions` through the Task 4 setters, then `readCourse` and `compareCourses` against the normalized source; non-empty diff or duplicate ids within a table → throw `Error` (transaction rolls back; message names the diffs/duplicates); on success drop `course_data` and set `user_version = 2`. A DB with no `course` row becomes an empty v2 DB.
  - `migrateFile(dbPath: string, open: (p:string)=>Db): {...same result}` — if the file is v1: `copyFileSync` to `<dbPath>.v1.bak` **only if that file doesn't exist**, then `migrateV1ToV2`; on error rethrow with the course path and backup path in the message.
- Consumes: Tasks 1, 3, 4.

- [ ] **Step 1: Failing tests** (temp dirs via `fs.mkdtempSync`, v1 DBs built by inserting `course_data` rows): `migrates a v1 file and getCourse equals the normalized blob`; `legacy week without days and legacy spec/code assignment are normalized`; `side keys are migrated`; `creates .v1.bak with original bytes`; `does not overwrite an existing .v1.bak` (Review Focus 4); `duplicate ids -> throws, file still v1 and unchanged`; `injected compare mismatch (mock writeCourse dropping a field) -> throws and rolls back`; `already-v2 is a no-op`; `unknown keys are reported in dropped`; `empty v1 db -> empty v2`.
- [ ] **Steps 2–5:** run `npx vitest run src/lib/server/course-db/migrate.test.ts`; commit `feat(db): verified v1->v2 migration`.

### Task 6: Integrate into db.server.ts

**Files:** Modify `src/lib/db.server.ts`; Test `src/lib/db.server.test.ts` (set `process.env.PLANNER_DATA_DIR` to a temp dir **before** a dynamic `await import('./db.server.js')`).

**Interfaces:** public exports unchanged (`getCourse`, `saveCourse`, `listCourses`, `deleteCourse`, `getPrerequisites`, `setPrerequisites`, `getConceptEdges`, `setConceptEdges`, `getConceptNodePositions`, `setConceptNodePositions`, `generateCourseId`, `courseCodeDir`, `DATA_DIR`, `COURSES_DIR`). `getDb` runs `migrateFile` on first open of each file, then caches. `listCourses` reads only `name`/`code` from the `course` table and skips non-`.db` files (so `.bak` is ignored). `deleteCourse` also removes `<id>.db.v1.bak`. `getCourse` returns `null` when no course row. Keep the legacy `course.db`→`courses/default` rename block.

- [ ] **Step 1: Failing tests:** `getCourse/saveCourse round-trip through files`; `first open migrates a v1 file and getCourse still returns it`; `listCourses returns name/code/prerequisites without assembling courses` (spy: no `weeks` read — assert via a v2 file whose weeks table is empty still lists correctly); `deleteCourse removes db, bak and dir`; `moveDay-style read-splice-save keeps content`.
- [ ] **Step 2:** FAIL. **Step 3:** Implement; delete `migrateWeek`, `migrateAssignment`, `course_data` creation. **Step 4:** `npx vitest run --project server` PASS and `bun run check` shows no new errors. **Step 5:** commit `refactor(db): back db.server.ts with normalized tables`.
- [ ] **Step 6:** Verify the Tauri path: `bun run build` succeeds and `grep -c "pragma(" build/server -r` returns 0 (no better-sqlite3-only calls in built chunks).

### Task 7: CLI, dry run on real data, docs

**Files:** Create `scripts/migrate-db.ts`; Modify `package.json` (`"migrate:db": "bun run scripts/migrate-db.ts"`), `README.md`, `../CLAUDE.md`.

**Interfaces:** `bun run migrate:db [--dir <path>] [--dry-run]` — default dir `data/courses`; processes each `*.db`; `--dry-run` migrates a temp copy and deletes it; prints per course: id, row counts, dropped keys, `ok|FAILED: …`; exit code 1 if any failed. Uses the same `migrateFile` (no logic duplicated).

- [ ] **Step 1:** Implement the script (no unit test; `migrateFile` is already covered in Task 5 and Step 2 exercises the CLI on real data).
- [ ] **Step 2: Dry run on real data:** `cp -R data/courses /private/tmp/claude-501/s/131967987886/scratchpad/courses-copy && bun run migrate:db --dir <that copy> --dry-run` → all six courses print `ok`, including `0ks56pvo` (1.8 MB). Record counts in the commit message.
- [ ] **Step 3: Real run on a second copy, then boot the app against it:** `PLANNER_DATA_DIR=<copy-parent> bun dev`, open each course in the browser, confirm identical content and that an edit persists (query the `assignment_files` table with `sqlite3`).
- [ ] **Step 4: Docs:** README gets "Database" + rollback (`mv <id>.db.v1.bak <id>.db` while app stopped) + `migrate:db`; CLAUDE.md Database/Data-flow/Commands sections updated (multi-course files, relational tables, diff-save).
- [ ] **Step 5:** commit `feat(db): migrate:db CLI and docs`. **Do not run the migration against the real `data/` directory without telling the user** — the app migrates on first open, and the `.v1.bak` files are the safety net.

### Task 8: WakaTime server side

**Files:** Create `src/lib/server/wakatime.ts`, `src/routes/api/wakatime/heartbeat/+server.ts`; Test `src/lib/server/wakatime.test.ts`.

**Interfaces:**
- Produces: `buildHeartbeatArgs(i: {courseName: string; weekIdx?: number; dayIdx?: number; dayTitle?: string; write: boolean}): string[]` → `['--entity=<entity>','--entity-type=app','--project=<course name or "Untitled course">','--category=designing|planning','--plugin=course-studio/1.0.0', ...(write?['--write']:[])]`; entity = `Week N · Day M · <title>` (1-based, title omitted when empty), `Week N` when no day, course name when neither. `sendHeartbeat(args: string[]): void` — `spawn('wakatime-cli', args, {detached:true, stdio:'ignore'}).unref()`, swallowing `error` events; returns immediately; no-op when `WAKATIME_DISABLED === '1'`.
- Route `POST /api/wakatime/heartbeat` body `{courseId, weekIdx?, dayIdx?, write?}`; validates courseId like other routes; resolves course name and day title via `getCourse`; always responds `204` (including unknown course, missing CLI).

- [ ] **Step 1: Failing tests:** `entity is "Week 3 · Day 2 · Loops"` for idx 2/1; `week-only entity`; `empty course name -> "Untitled course"`; `names beginning with "-" or containing quotes/unicode stay inside a single --key=value arg` (Review Focus 5); `write adds --write and category designing, otherwise planning`; `sendHeartbeat does not throw when the binary is missing` (set `PATH` to empty dir); `WAKATIME_DISABLED=1 spawns nothing` (inject spawn via optional 2nd param).
- [ ] **Step 2–4:** implement; `npx vitest run src/lib/server/wakatime.test.ts` PASS.
- [ ] **Step 5:** smoke test: with real CLI, `curl -X POST localhost:3211/api/wakatime/heartbeat -H 'content-type: application/json' -d '{"courseId":"<id>","weekIdx":0,"dayIdx":0,"write":false}'` → 204, and `tail ~/.wakatime/wakatime.log` shows the heartbeat. Commit `feat(wakatime): heartbeat route`.

### Task 9: WakaTime client side

**Files:** Create `src/lib/wakatime.ts`; Modify `src/routes/[courseId]/+page.svelte`, `src/lib/components/WeekView.svelte` (add optional prop `onActiveDayChange?: (dayIdx: number) => void`, called in an `$effect` when `activeDayIdx` changes); Test `src/lib/wakatime.test.ts`.

**Interfaces:**
- Produces: `createHeartbeat(courseId: string, send?: (body: object) => void, now?: () => number): (ctx: {weekIdx?: number; dayIdx?: number; write: boolean}) => void` — throttles to at most one send per 30 s per `write` value, but always sends immediately when `weekIdx`/`dayIdx` differ from the last sent; default `send` is `fetch('/api/wakatime/heartbeat', {method:'POST', …})` with errors swallowed.
- Page: call with `write:false` when the active week/day changes, with `write:true` after each successful save in `scheduleSave`.

- [ ] **Step 1: Failing tests (fake clock):** `second call within 30s is dropped`; `call after 30s is sent`; `changing day sends immediately`; `write and browse throttle independently`; `send rejection is swallowed`.
- [ ] **Steps 2–4:** implement and wire; `npx vitest run src/lib/wakatime.test.ts` PASS; `bun run check` clean.
- [ ] **Step 5:** manual check in the browser: open a course, select Week 2 / Day 3, edit a title, confirm two heartbeats in `~/.wakatime/wakatime.log` with the expected entity and project; then check the WakaTime dashboard later. Commit `feat(wakatime): client heartbeats`.

### Task 10: Final verification

- [ ] `npx vitest run --project server`, `bun run check`, `bun run lint` (format touched files with `bunx prettier --write`), `bun run build`: all pass. Report any pre-existing failures separately.
- [ ] Update `CLAUDE.md` Commands/Architecture for `migrate:db` and WakaTime (env `WAKATIME_DISABLED`).

---

## Self-review

- Spec coverage: schema (T1), diff save (T2–3), side keys with FKs (T4), backup/verify/rollback/dup-ids/dropped keys (T5), unchanged API + `listCourses`/`deleteCourse` bak handling (T6), CLI + dry run on real copies + README rollback + CLAUDE.md (T7), WakaTime (T8–9). Option C is deliberately absent.
- Spec deviation to flag to the user: week-level multilingual support stored as one JSON column.
- Type names consistent: `Db`, `syncRows`/`deleteMissing`, `readCourse`/`writeCourse`, `migrateV1ToV2`/`migrateFile`, `buildHeartbeatArgs`/`sendHeartbeat`, `createHeartbeat`.
