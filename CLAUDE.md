# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Commands

All commands run from the `planner/` directory:

```bash
bun dev       # Start dev server
bun run build     # Production build
bun run check     # Type-check (svelte-kit sync && svelte-check)
bun run lint      # Check formatting (prettier)
bun run format    # Auto-format (prettier)
bun run test      # Run all tests (vitest --run)
bun run migrate:db [--dir <path>] [--dry-run]  # Migrate course DBs v1 -> v2 (runs under Bun)
bun run smoke:bun # Smoke-test the course-db modules on bun:sqlite
```

Tests use Vitest with two projects: `browser` (Playwright/Chromium) and `node`. Run a single test file with `npx vitest run path/to/file`.

## Architecture

**Stack:** SvelteKit 2 + Svelte 5 (runes mode), Vite, Tailwind CSS 4, TypeScript strict, SQLite via better-sqlite3, CodeMirror 6.

**State model:** The entire app state is a single `Course` object (defined in `src/lib/types.ts`). The main page (`src/routes/[courseId]/+page.svelte`) loads it from the server, holds it in `$state`, and debounce-saves (600ms) to `PUT /api/courses/{id}` on every change. There is no other client-side store.

**Data flow:**
- `+page.server.ts` — initial SSR load, calls `db.server.ts`
- `src/routes/api/courses/[courseId]/+server.ts` — GET/PUT/DELETE for a course (also writes code files, see File sync)
- `src/routes/api/wakatime/heartbeat/+server.ts` — POST; fire-and-forget WakaTime heartbeat (course = project, `Week N · Day M · title` = entity) via `src/lib/server/wakatime.ts`; always 204; `WAKATIME_DISABLED=1` turns it off; `WAKATIME_CLI` overrides the `wakatime-cli` path (else `~/.wakatime/`, Homebrew, `/usr/local/bin`, then `PATH`); requests must be `application/json`
- `src/lib/db.server.ts` — thin server-only wrapper (never import on the client): opens/caches one SQLite handle per course, auto-migrates on first open, and delegates to `src/lib/server/course-db/*`

**Database:** One file per course, `data/courses/<id>.db` (`PLANNER_DATA_DIR` overrides `data/`), schema version 2 (`PRAGMA user_version`). Relational tables: course, weeks, days, topics, subtopics, activities, itinerary items, quizzes, questions, assignments, assignment files, topic bank, holidays, plus concept edges/positions and prerequisites. Modules in `src/lib/server/course-db/`: `schema` (DDL), `course` (`readCourse`/`writeCourse`), `sync` (diff-save: only changed rows are written, in one transaction), `sidekeys` (prerequisites/concept map), `migrate` (v1 -> v2). The old single `course_data` JSON row is v1; `migrateFile` backs it up to `<id>.db.v1.bak`, migrates, and verifies, leaving the file at v1 on failure. Manual rollback: stop the app, `mv <id>.db.v1.bak <id>.db`. `db.server.ts` keeps the `better-sqlite3` default import because `build-server.ts` rewrites it to `bun:sqlite` for the Tauri sidecar.

**File sync:** On every PUT, the course route writes each assignment's code files to `data/courses/<id>/code/{assignmentId}_{slug}/` (`courseCodeDir`). Existing directories are cleared before rewriting, so these files always mirror the database.

**Type hierarchy:**
```
Course
  └── Week[]
        └── Day[]
              ├── Topic[] → Subtopic[]
              ├── Assignment[] → AssignmentFile[]
              └── Quiz[] → QuizQuestion[]
```

Assignment files have a `language` field selecting from ~18 supported languages (python, cpp, java, typescript, go, rust, etc.).

**Components** (`src/lib/components/`):
- `Sidebar.svelte` — course metadata, week list, topic bank
- `WeekView.svelte` — selected week's topics and assignments (drag-to-reorder)
- `CourseOverview.svelte` — all-weeks grid with coverage stats
- `TopicItem.svelte` / `Subtopic.svelte` — topic tree nodes
- `AssignmentCard.svelte` — multi-file assignment with inline editor
- `CodeEditor.svelte` — CodeMirror 6 wrapper with language switching and dark theme

**Progress utilities** (`src/lib/utils.ts`): `topicState()` and `weekProgress()` derive completion status from the topic/subtopic tree; used by both the sidebar and overview.

**Styling:** Dark warm-brown palette defined as CSS custom properties in `src/app.css`. IBM Plex font stack. 280px sidebar + 1fr main content via CSS grid.
