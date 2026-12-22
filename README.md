# Course Studio

A full-featured course development tool for instructors. What began as a personal planning aid has grown to include assignment preparation, slideshow creation (with RevealJS previews), Understanding by Design (UbD) practices with Essential Questions and Enduring Understandings, and Universal Design for Learning (UDL) practices for differentiated instruction.

Lesson plan elements — itinerary, learning objectives, exercises, and activities — are all editable inline. Lesson plans are exportable as PDFs. The entire course can be exported to HTML for sharing. Multilingual course development is supported throughout.

## Tech Stack

- TypeScript · Svelte 5 (runes mode) · SvelteKit 2
- Tailwind CSS 4
- RevealJS (slide previews)
- CodeMirror 6 (inline code editing)
- SQLite via better-sqlite3
- Tauri 2 (desktop GUI)

---

## Running the App

### Web (Docker Compose) — recommended for most users

Requires [Docker](https://docs.docker.com/get-docker/) with Compose.

```bash
# from the repo root
docker compose up --build
```

The app is available at <http://localhost:3000>. Course data is persisted in a Docker volume (`course_data`). To stop:

```bash
docker compose down
```

### Web (local development)

Requires [Bun](https://bun.sh).

```bash
bun install
bun dev          # http://localhost:5173
```

### Desktop GUI (Tauri)

Requires [Bun](https://bun.sh), [Rust](https://rustup.rs), and the [Tauri prerequisites](https://tauri.app/start/prerequisites/) for your OS.

```bash
# Development (hot-reload)
bun run tauri:dev

# Production build (creates a native installer in src-tauri/target/release/bundle/)
bun run tauri:build
```

The desktop app stores course data at:
- **macOS:** `~/Library/Application Support/net.byteeducation.coursestudio/`

---

## mise task runner

If you use [mise](https://mise.jdx.dev), a `mise.toml` at the repo root defines all common tasks:

```bash
mise run dev              # local dev server
mise run build            # production web build
mise run check            # svelte-check type check
mise run test             # run all tests
mise run format           # Prettier auto-format
mise run lint             # Prettier format check

mise run docker:up        # build image + start via Docker Compose
mise run docker:up:detach # same, but in background
mise run docker:down      # stop containers
mise run docker:logs      # tail container logs

mise run tauri:dev        # Tauri dev mode
mise run tauri:build      # Tauri production build
```

---

## Development commands

| Command | Description |
|---|---|
| `bun dev` | Start dev server |
| `bun run build` | Production web build |
| `bun run check` | Type-check (svelte-check) |
| `bun run lint` | Check formatting (Prettier) |
| `bun run format` | Auto-format (Prettier) |
| `bun run test` | Run all tests (Vitest) |
| `bun run migrate:db` | Migrate course databases to the relational schema (see Database) |
| `bun run smoke:bun` | Smoke-test the database modules on `bun:sqlite` |
| `bun run tauri:dev` | Tauri desktop dev mode |
| `bun run tauri:build` | Tauri desktop production build |

---

## Database

Each course lives in its own SQLite file, `data/courses/<id>.db`. Content is stored in relational tables (course, weeks, days, topics, subtopics, activities, itinerary items, quizzes, questions, assignments, assignment files, topic bank, holidays, concept-map edges and positions, prerequisites) rather than as one JSON blob, and saves only write the rows that changed.

Older databases (the single `course_data` JSON row) are migrated automatically the first time the app opens them. Before migrating, the original file is copied to `<id>.db.v1.bak`; an existing backup is never overwritten. The migration is verified and runs in one transaction, so a failure leaves the file at its old version.

**Rollback:** stop the app, then `mv <id>.db.v1.bak <id>.db` (delete any `<id>.db-wal` / `<id>.db-shm` beside it).

To migrate ahead of time, or to check a migration without touching your data (run from `planner/`):

```bash
bun run migrate:db --dry-run                 # migrates temporary copies of data/courses/*.db, then deletes them
bun run migrate:db                           # migrates data/courses/*.db in place (with .v1.bak backups)
bun run migrate:db --dir /path/to/courses    # use another directory
```

For each course it prints row counts per table, any values that could not be stored (dropped), and `ok` or `FAILED: <message>`; the exit code is 1 if any course failed.

**Desktop app data.** The Tauri app stores its data in `~/Library/Application Support/net.byteeducation.coursestudio/courses` (the Tauri app data dir). To dry-run a migration there:

```bash
bun run migrate:db --dir "$HOME/Library/Application Support/net.byteeducation.coursestudio/courses" --dry-run
```

Rollback there is the same: with the app stopped, `mv <id>.db.v1.bak <id>.db`.

**Warning:** do not open migrated data with an older build. The old code recreates a `course_data` table and autosaves a blank course into it; the new code then refuses the file (`assertNoLegacyTable`). Recovery is to restore the `.v1.bak` (or manually drop the `course_data` table). Deleting a course also deletes its `.v1.bak`.

---

## WakaTime

Course Studio can report time spent in the planner to [WakaTime](https://wakatime.com). The app sends a heartbeat to `POST /api/wakatime/heartbeat` when you open a week or day and after each successful save, throttled to one every 30 seconds (switching week or day sends immediately). The server runs `wakatime-cli` in the background.

- **Project** is the course name.
- **Entity** is `Week N · Day M · <day title>` (or `Week N`, or the course name when nothing is selected).
- **Category** is `designing` for heartbeats sent after a save (marked `--write`) and `planning` for heartbeats sent when you browse.

Requires `wakatime-cli` and an API key in `~/.wakatime.cfg`. If either is missing, tracking silently does nothing. Set `WAKATIME_DISABLED=1` in the server environment to turn it off.

The CLI is located in this order (a desktop app launched from Finder has a minimal `PATH`, so the bare name often is not enough):

1. `WAKATIME_CLI` environment variable, if set and non-empty
2. `~/.wakatime/wakatime-cli`
3. `/opt/homebrew/bin/wakatime-cli`
4. `/usr/local/bin/wakatime-cli`
5. `wakatime-cli` from `PATH`

---

## Image Uploads

In the slides section, images can be uploaded and referenced via:

```
/api/courses/{courseId}/images/{filename}
```
