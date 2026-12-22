// Keep this exact default-import form: build-server.ts rewrites it to bun:sqlite for the
// Tauri sidecar. Use only API both drivers share (new Database, exec, prepare, transaction,
// close) and treat `.get()` results as falsy-when-missing (bun returns null).
import Database from 'better-sqlite3';
import { existsSync, mkdirSync, readdirSync, renameSync, rmSync, statSync } from 'fs';
import { join } from 'path';
import type { Course, CourseInfo } from './types.js';
import type { Db } from './server/course-db/types.js';
import { ensureSchema } from './server/course-db/schema.js';
import { readCourse, writeCourse } from './server/course-db/course.js';
import { checkIds, migrateFile } from './server/course-db/migrate.js';
import * as side from './server/course-db/sidekeys.js';

const DATA_DIR = process.env.PLANNER_DATA_DIR ?? join(process.cwd(), 'data');
const COURSES_DIR = join(DATA_DIR, 'courses');

if (!existsSync(COURSES_DIR)) mkdirSync(COURSES_DIR, { recursive: true });

// Auto-migrate legacy single-course data into courses/default
const legacyDb = join(DATA_DIR, 'course.db');
const legacyCode = join(DATA_DIR, 'code');
const defaultDb = join(COURSES_DIR, 'default.db');
const defaultCodeDir = join(COURSES_DIR, 'default', 'code');

if (existsSync(legacyDb) && !existsSync(defaultDb)) {
	renameSync(legacyDb, defaultDb);
}
if (existsSync(legacyCode) && !existsSync(defaultCodeDir)) {
	mkdirSync(join(COURSES_DIR, 'default'), { recursive: true });
	renameSync(legacyCode, defaultCodeDir);
}

type Handle = Db & { close(): void };

const dbCache = new Map<string, Handle>();

const COURSE_ID = /^[a-z0-9][a-z0-9_-]*$/;

function validateCourseId(id: string): void {
	if (!COURSE_ID.test(id)) throw new Error(`Invalid course ID: ${id}`);
}

const dbPath = (courseId: string) => join(COURSES_DIR, `${courseId}.db`);

/**
 * Open (and cache) a course DB. A new or empty file gets the v2 schema; an existing file is
 * migrated from v1 first if needed (backed up to `<id>.db.v1.bak`). A failed migration
 * throws and is not cached, so the next call retries.
 */
function getDb(courseId: string): Handle {
	validateCourseId(courseId);
	const cached = dbCache.get(courseId);
	if (cached) return cached;
	const path = dbPath(courseId);
	let db: Handle | undefined;
	if (!existsSync(path) || statSync(path).size === 0) {
		db = new Database(path) as unknown as Handle;
		try {
			ensureSchema(db);
		} catch (e) {
			db.close();
			throw e;
		}
	} else {
		try {
			// Raw open: migrateFile must see the file as it is (no schema created first).
			migrateFile(path, (p) => (db = new Database(p) as unknown as Handle));
			// Outside any transaction, or it is a no-op.
			db!.exec('PRAGMA foreign_keys = ON');
		} catch (e) {
			db?.close();
			throw e;
		}
	}
	dbCache.set(courseId, db!);
	return db!;
}

const isObj = (v: unknown): v is Record<string, unknown> =>
	!!v && typeof v === 'object' && !Array.isArray(v);

/** Fill required arrays a client may omit (writeCourse would crash on them). Mutates `course`. */
function withDefaults(course: Course): Course {
	course.topicBank ??= [];
	course.weeks ??= [];
	for (const w of course.weeks) {
		w.days ??= [];
		for (const d of w.days) {
			d.topics ??= [];
			d.assignments ??= [];
			for (const t of d.topics) t.subtopics ??= [];
			for (const a of d.assignments) a.files ??= [];
			for (const q of d.quizzes ?? []) q.questions ??= [];
		}
	}
	return course;
}

export function getPrerequisites(courseId: string): string[] {
	return side.getPrerequisites(getDb(courseId));
}

export function setPrerequisites(courseId: string, prereqs: string[]): void {
	const ids = Array.isArray(prereqs) ? prereqs.filter((p) => typeof p === 'string') : [];
	side.setPrerequisites(getDb(courseId), ids);
}

export function listCourses(): CourseInfo[] {
	if (!existsSync(COURSES_DIR)) return [];
	const ids = readdirSync(COURSES_DIR)
		.filter((f) => f.endsWith('.db'))
		.map((f) => f.slice(0, -3))
		.filter((id) => COURSE_ID.test(id));
	const validIds = new Set(ids);
	const out: CourseInfo[] = [];
	for (const id of ids) {
		try {
			const db = getDb(id);
			const row = db.prepare('SELECT name, code FROM course WHERE id = 1').get() as
				| { name: string; code: string }
				| null
				| undefined;
			const prerequisites = side.getPrerequisites(db).filter((p) => validIds.has(p));
			out.push({ id, name: row?.name ?? '', code: row?.code ?? '', prerequisites });
		} catch (e) {
			// One unreadable course (failed migration, corrupt file) must not break the listing,
			// nor vanish from it: list it blank; opening it makes getCourse throw loudly.
			console.error(`Course ${id} could not be opened; listing it without name/code:`, e);
			out.push({ id, name: '', code: '', prerequisites: [] });
		}
	}
	return out.sort((a, b) => a.id.localeCompare(b.id));
}

export function getCourse(courseId: string): Course | null {
	const course = readCourse(getDb(courseId));
	if (!course) return null;
	course.topicBank ??= [];
	course.enduringUnderstandingBank ??= [];
	course.essentialQuestionBank ??= [];
	return course;
}

export function saveCourse(courseId: string, course: Course): void {
	validateCourseId(courseId);
	withDefaults(course);
	// Before opening: writeCourse would silently merge duplicate ids (data loss).
	checkIds(course, `Cannot save course ${courseId}`);
	writeCourse(getDb(courseId), course);
}

export function deleteCourse(courseId: string): void {
	validateCourseId(courseId);
	const db = dbCache.get(courseId);
	if (db) {
		db.close();
		dbCache.delete(courseId);
	}
	const path = dbPath(courseId);
	for (const suffix of ['', '-wal', '-shm', '-journal', '.v1.bak', '.v1.bak.tmp'])
		rmSync(`${path}${suffix}`, { force: true });
	const courseDir = join(COURSES_DIR, courseId);
	if (existsSync(courseDir)) rmSync(courseDir, { recursive: true, force: true });
}

export function getConceptEdges(courseId: string): Array<{ from: string; to: string }> {
	return side.getConceptEdges(getDb(courseId));
}

export function setConceptEdges(
	courseId: string,
	edges: Array<{ from: string; to: string }>
): void {
	const clean = (Array.isArray(edges) ? edges : []).filter(
		(e) => isObj(e) && typeof e.from === 'string' && typeof e.to === 'string'
	);
	side.setConceptEdges(getDb(courseId), clean);
}

export function getConceptNodePositions(
	courseId: string
): Record<string, { x: number; y: number }> {
	return side.getConceptNodePositions(getDb(courseId));
}

export function setConceptNodePositions(
	courseId: string,
	positions: Record<string, { x: number; y: number }>
): void {
	// Client JSON: keep only entries with finite numeric x/y (NOT NULL REAL columns).
	const clean: Record<string, { x: number; y: number }> = {};
	if (isObj(positions))
		for (const [topicId, p] of Object.entries(positions)) {
			if (isObj(p) && Number.isFinite(p.x) && Number.isFinite(p.y))
				clean[topicId] = { x: p.x as number, y: p.y as number };
			else console.warn(`Dropping node position for ${topicId}: x/y are not finite numbers`);
		}
	side.setConceptNodePositions(getDb(courseId), clean);
}

export function generateCourseId(): string {
	return Math.random().toString(36).slice(2, 10);
}

export function courseCodeDir(courseId: string): string {
	return join(COURSES_DIR, courseId, 'code');
}

export { DATA_DIR, COURSES_DIR };
