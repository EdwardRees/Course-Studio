# Normalized course database — design

Status: draft for approval. Scope: `planner/` (SvelteKit + better-sqlite3).

## Intent and why
Each course lives in its own SQLite file (`data/courses/<id>.db`). Today the table `course_data(key, value)` holds the entire `Course` as one JSON blob under key `course`, plus separate JSON rows for `prerequisites`, `concept_edges`, `concept_node_positions`. The owner (a CS instructor building course material) believes this is flawed: nothing is queryable, one assignment-file edit rewrites the whole course (largest course: 1.8 MB blob, 3 assignment files > 50 KB), and cross-references (concept edges -> topic bank) are bare id strings with no integrity. They want a properly relational schema: one row per lesson (day), quizzes/assignments/topics in their own tables, topic flow tracked relationally. Existing data must be migrated.

## Goals
- Relational schema in each per-course `.db` replacing the JSON blob.
- `getCourse(id): Course | null` and `saveCourse(id, course)` keep their current signatures and the exact `Course` shape (`src/lib/types.ts`), so UI, exports, slides, concept map, `moveDay` are untouched.
- `saveCourse` diffs against stored rows and writes only changed rows, inside one transaction.
- Safe, automatic, verified migration of every existing `.db`.
- Concept edges and prerequisites get real foreign keys.

## Non-goals
- No UI changes, no new endpoints, no change to the whole-course `PUT /api/courses/:id` payload.
- No per-week/per-entity client saves (option C) — a possible later follow-up, which this schema must not block.
- Slide HTML files (`courses/<id>/slides/week-W-day-D.html`), images, resources and the `code/` sync stay filesystem-based and positional as today.
- No move away from SQLite / better-sqlite3; no ORM.

## Anti-goals (failure even if it "works")
- Any data loss or silent change in a migrated course (a round-trip difference, reordered items, dropped optional fields).
- Migration that leaves a course half-converted.
- Divergence between what the UI saved and what `getCourse` returns.

## Constraints
- `Course` JSON shape includes optional fields; `undefined` vs absent vs empty must round-trip faithfully (exports/UI may branch on them).
- Ids (`id` strings on weeks, days, topics, quizzes, assignments, files, etc.) are client-generated and must be preserved: code-sync dirs use assignment ids; the concept map uses bank topic ids.
- Array order is meaningful everywhere -> explicit `position` columns.
- Existing legacy shapes are already normalized by `migrateWeek`/`migrateAssignment` in `db.server.ts` on read; migration must run that logic over the blob first.
- Run on Bun/Node (dev, Tauri sidecar built by `build-server.ts`, Docker). Server-only code in `db.server.ts`.

## Approaches considered
- **A. Keep whole-course save, normalize underneath and diff on the server. (chosen)** Same API; server compares incoming course to rows and upserts/deletes the differences in a transaction. Trade-off: browser still uploads the full course per save.
- B. Per-entity endpoints with client patching. Cleanest end state but a rewrite of `+page.svelte` and most components' save logic; high risk, little visible gain.
- C. Client sends only the changed week. Fixes payload size; deferred as a follow-up on top of A.

## Design

### Schema (per course DB, `PRAGMA user_version = 2`; v1 = legacy blob)
Scalar fields become columns; `id` TEXT primary key; every child has `ON DELETE CASCADE` FK to its parent and an INTEGER `position`.

- `course` (single row): name, code, weeks_count, start_date, meeting_days (JSON int array), plus ordered banks `enduring_understanding_bank`, `essential_question_bank` (JSON string arrays — see JSON columns).
- `holidays`: id, start_date, end_date, label, position.
- `topic_bank`: id, title, position.
- `weeks`: id, title, position, enduring_understandings (JSON), essential_questions (JSON), performance_tasks, other_evidence, language_demands, unit_vocabulary (JSON).
- `days` (one row per lesson): id, week_id, position, title, learning_objectives (JSON), differentiation (JSON: engagement/representation/expression), multilingual_support (JSON), slide_link, slide_resource_name.
- `topics`: id, day_id, position, title, done, expanded. `subtopics`: id, topic_id, position, title, done. (Topical flow = ordered topics per day, ordered days per week/course.)
- `activities`: id, day_id, position, title, type, duration, notes. `itinerary_items`: id, day_id, position, duration, label.
- `quizzes`: id, day_id, position, title, link, resource_name, expanded. `questions`: id, quiz_id, position, type, plus JSON `data` column holding the type-specific fields (5 question variants differ too much for one wide table; `type` is a column so it is filterable).
- `assignments`: id, day_id, position, type, title, expanded. `assignment_files`: id, assignment_id, position, name, language, content.
- `concept_edges`: from_topic, to_topic, both FK -> `topic_bank(id)` ON DELETE CASCADE (replaces JSON row). `concept_node_positions`: topic_id FK, x, y. `prerequisites`: prerequisite course id (text; cross-file, so no FK).
- Small nested objects/lists of strings (objectives, UDL fields, vocab) are JSON columns on purpose: never queried independently, always edited as a unit.
- Optional-field fidelity: nullable columns; NULL == property absent. Empty array/string stored as-is and distinguished from NULL.

### Read path
`getCourse` assembles the `Course` from rows (ordered by `position`), producing the same object `getCourse` returns today. It no longer needs `migrateWeek` after migration, but the legacy-blob normalization stays in the migrator.

### Write path
`saveCourse(id, course)`: one transaction; for each table, load existing ids for the scope, upsert rows that differ (compare column values), delete rows missing from the incoming course, and rewrite `position`. Unchanged assignment files are not touched. `moveDay` (read -> splice -> save) continues to work through this path, including moving a day across weeks (same day id, new `week_id`/`position`).

Dangling references: when a bank topic is deleted, edges/positions cascade-delete (today they are orphaned silently — accepted improvement).

### Migration
- On first `getDb()` of a file with `user_version < 2`: copy `<id>.db` to `<id>.db.v1.bak` (never overwritten), build the v2 tables, parse the blob through legacy normalization, insert, migrate the three side-keys, then **verify**: rebuild the course via the v2 read path and deep-compare to the normalized source blob (key-order-insensitive, undefined/absent handled). Any mismatch or error -> roll back the transaction (the file stays at v1, untouched) and fail loudly with an error naming the course and the backup; never serve partial data. The old blob read path is removed after this change, so a failed course is unavailable until fixed rather than served in a half state.
- Also provide `bun run migrate:db [--dry-run]` that runs the same logic over all of `data/courses/*.db`, printing per-course counts and verification result. I run it against **copies** of the six existing DBs (including the 1.8 MB one) before it touches real data.
- Courses with no `course` row (empty file) are initialized to empty v2.
- Stray `data/courses.db` at the data root is not a course DB; left alone.

### Testing
Vitest node project: round-trip fixtures (all five question types, legacy `spec/code` assignment, week without `days`, every optional field present/absent, empty arrays), diff-save behaviour (only changed rows written; reorder; delete; cross-week day move), cascade on bank-topic delete, migration verify-failure rollback. Plus the dry-run over copies of the real data.

## Calls made after review (marked as mine)
- **Day topics are independent copies of bank topics** (verified: `addTopicFromBank` in `WeekView.svelte` copies the title under a new id). No FK between `topics` and `topic_bank`.
- **Legacy shapes:** the six current DBs contain no legacy weeks/assignments and no duplicate ids (checked read-only). Migration still runs the legacy normalizer; verify compares against the *normalized* blob, and any unknown/dropped keys are listed in the migration output rather than failing. Random ids generated for legacy items are generated once per successful run (a rolled-back run writes nothing).
- **Id uniqueness:** `id` is the primary key per table. If a blob has duplicate ids within a table, migration fails loudly listing them (no auto-repair, since ids name code-sync dirs).
- **`position` is non-unique** (no UNIQUE (parent, position)); diff-save rewrites positions freely, so reorders and cross-week moves can't trip constraints.
- **Side-key setters** (`setConceptEdges`, `setConceptNodePositions`, `setPrerequisites`) silently drop rows whose topic isn't in `topic_bank` (logged), never throw; the concept map loads the saved course, so valid edges aren't affected.
- **Deployment/rollback:** the data dir must already be writable for SQLite, so the `.v1.bak` copy is safe in Tauri/Docker. An older app binary can't read v2; rollback = stop app, rename `<id>.db.v1.bak` back to `<id>.db`. Documented in the README. `listCourses` reads only name/code from the `course` table; `.bak` files are ignored by listing and removed by `deleteCourse`.

## Left to the builder
Exact column types/indices, SQL helper structure, whether to hash rows or compare columns for diffing, the CLI script's location, `listCourses` perf (should read only name/code, not assemble the course), and update of `CLAUDE.md`'s database/data-flow sections.

## To verify while planning
Whether day topics reference bank topics by id or are independent copies (assumed independent: no FK between `topics` and `topic_bank`).
