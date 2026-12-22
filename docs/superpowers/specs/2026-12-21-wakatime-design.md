# WakaTime tracking of planner usage — design (small change)

**Intent:** the owner wants time spent *using* the planner on a course/day tracked in WakaTime (there are no files to track).
**Goals:** time per course (project) and per day (entity) on the owner's existing WakaTime dashboard.
**Non-goals:** tracking time developing this repo's code; hosting-side/multi-user tracking; any in-app time UI.
**Approaches:** (1) server runs `wakatime-cli` (chosen: reuses `~/.wakatime.cfg`, offline queue, no key handling); (2) server calls the WakaTime HTTP API (needs reading the key, no offline queue); (3) browser calls the API (exposes key; rejected).

**Design (my calls):**
- Client posts `POST /api/wakatime/heartbeat { courseId, weekIdx, dayIdx, write }` when a day is opened/selected and on each successful save; throttled client-side (~1 per 30 s).
- Server resolves names and spawns `wakatime-cli --entity "Week N · Day M · <title>" --entity-type app --project "<course name>" --category <designing|planning> --plugin "Course Studio/1.0.0 course-studio-wakatime/1.0.0" [--write]` detached; ignores all failures; no-op if the CLI isn't on PATH (e.g. Docker). Arguments passed as an argv array, never through a shell.
- Category: "designing" for edits, "planning" for browsing. Entity = course-level (`Week N`) when no day is selected.
- Disabled with env `WAKATIME_DISABLED=1`.
- Tests: unit-test the argument builder; heartbeat route returns 204 even with no CLI.
