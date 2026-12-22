/**
 * Smoke test of the course-db modules on bun:sqlite (the driver the Tauri sidecar uses after
 * build-server.ts rewrites better-sqlite3 imports). Run: `bun run smoke:bun`.
 * Exits non-zero on any mismatch.
 */
import { Database } from 'bun:sqlite';
import { mkdtempSync, readFileSync, existsSync, rmSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import type { Course } from '../src/lib/types';
import type { Db } from '../src/lib/server/course-db/types';
import { ensureSchema } from '../src/lib/server/course-db/schema';
import { readCourse, writeCourse } from '../src/lib/server/course-db/course';
import { compareCourses, migrateFile } from '../src/lib/server/course-db/migrate';
import * as side from '../src/lib/server/course-db/sidekeys';

let failures = 0;
function check(label: string, ok: boolean, detail?: unknown): void {
	if (ok) console.log(`ok   ${label}`);
	else {
		failures++;
		console.log(`FAIL ${label}${detail === undefined ? '' : `: ${JSON.stringify(detail)}`}`);
	}
}
function step(label: string, fn: () => void): void {
	try {
		fn();
	} catch (e) {
		failures++;
		console.log(`FAIL ${label} threw: ${e instanceof Error ? e.stack : e}`);
	}
}

const dir = mkdtempSync(join(tmpdir(), 'planner-bun-smoke-'));
const handles: Database[] = [];
const open = (p: string) => {
	const h = new Database(p);
	handles.push(h);
	return h;
};
const asDb = (h: Database) => h as unknown as Db;
const userVersion = (h: Database) =>
	(h.prepare('PRAGMA user_version').get() as { user_version: number }).user_version;
const tables = (h: Database) =>
	(
		h.prepare("SELECT name FROM sqlite_master WHERE type='table' ORDER BY name").all() as Array<{
			name: string;
		}>
	).map((r) => r.name);

function course(): Course {
	return {
		name: 'Smoke',
		code: 'SMK1',
		weeksCount: 2,
		topicBank: [
			{ id: 'a', title: 'A' },
			{ id: 'b', title: 'B' }
		],
		enduringUnderstandingBank: ['eu'],
		essentialQuestionBank: [],
		holidays: [{ id: 'h1', startDate: '2026-11-26', label: 'Thanksgiving' }],
		weeks: [
			{
				id: 'w1',
				title: 'W1',
				essentialQuestions: ['q?'],
				days: [
					{
						id: 'd1',
						title: 'D1',
						topics: [
							{
								id: 't1',
								title: 'T',
								done: true,
								expanded: false,
								subtopics: [{ id: 's1', title: 'S', done: false }]
							}
						],
						assignments: [
							{
								id: 'as1',
								type: 'lab',
								title: 'Lab',
								expanded: true,
								files: [{ id: 'f1', name: 'm.py', language: 'python', content: 'print(1)\n' }]
							}
						],
						itinerary: [],
						activities: [{ id: 'ac1', title: 'Warmup', type: 'discussion', duration: '5m' }],
						quizzes: [
							{
								id: 'q1',
								title: 'Quiz',
								expanded: false,
								questions: [
									{ id: 'qq1', type: 'short-answer', prompt: 'Why?' } as unknown as NonNullable<
										Course['weeks'][0]['days'][0]['quizzes']
									>[0]['questions'][0]
								]
							}
						]
					}
				]
			},
			{ id: 'w2', title: 'W2', days: [{ id: 'd2', title: 'D2', topics: [], assignments: [] }] }
		]
	};
}

function writeV1(p: string, rows: Record<string, unknown>): void {
	const h = new Database(p);
	h.exec('CREATE TABLE course_data (key TEXT PRIMARY KEY, value TEXT NOT NULL)');
	const ins = h.prepare('INSERT INTO course_data (key, value) VALUES (?, ?)');
	for (const [k, v] of Object.entries(rows)) ins.run(k, JSON.stringify(v));
	h.close();
}

const v1Rows = {
	course: course(),
	prerequisites: ['other'],
	concept_edges: [{ from: 'a', to: 'b' }],
	concept_node_positions: { a: { x: 1, y: 2 }, b: { x: 3.5, y: -4 } }
};

// 1. migrateFile on a v1 blob DB
step('migrate v1 file', () => {
	const p = join(dir, 'v1.db');
	writeV1(p, v1Rows);
	const original = readFileSync(p);
	let h: Database | undefined;
	const res = migrateFile(p, (x) => asDb((h = open(x))));
	check('migrated flag', res.migrated === true, res);
	check('dropped is empty', res.dropped.length === 0, res.dropped);
	check('counts.assignment_files = 1', res.counts.assignment_files === 1, res.counts);
	check('.v1.bak is byte-identical', readFileSync(`${p}.v1.bak`).equals(original));
	h!.exec('PRAGMA foreign_keys = ON');
	check('user_version = 2', userVersion(h!) === 2);
	check('course_data dropped', !tables(h!).includes('course_data'), tables(h!));
	const got = readCourse(asDb(h!));
	check(
		'readCourse matches source',
		!!got && compareCourses(course(), got).length === 0,
		got && compareCourses(course(), got)
	);
	check('prerequisites', JSON.stringify(side.getPrerequisites(asDb(h!))) === '["other"]');
	check(
		'concept edges',
		JSON.stringify(side.getConceptEdges(asDb(h!))) === '[{"from":"a","to":"b"}]'
	);
	check(
		'node positions',
		JSON.stringify(side.getConceptNodePositions(asDb(h!))) ===
			'{"a":{"x":1,"y":2},"b":{"x":3.5,"y":-4}}'
	);

	// already-v2: a second migrateFile is a no-op
	const again = migrateFile(p, (x) => asDb(open(x)));
	check('second migrateFile is a no-op', again.migrated === false);

	// writeCourse diff-save: move d1 to week 2, drop topic b (cascades its edge/position)
	const c = got!;
	const [d1] = c.weeks[0].days.splice(0, 1);
	c.weeks[1].days.push(d1);
	c.topicBank = c.topicBank.filter((t) => t.id !== 'b');
	writeCourse(asDb(h!), c);
	const after = readCourse(asDb(h!));
	check(
		'writeCourse round-trip',
		!!after && compareCourses(c, after).length === 0,
		after && compareCourses(c, after)
	);
	check('FK cascade removed edge', side.getConceptEdges(asDb(h!)).length === 0);
	check(
		'FK cascade removed position',
		Object.keys(side.getConceptNodePositions(asDb(h!))).join() === 'a'
	);

	// sidekey setters
	side.setPrerequisites(asDb(h!), ['x', 'y', 'x']);
	check('setPrerequisites dedups', JSON.stringify(side.getPrerequisites(asDb(h!))) === '["x","y"]');
	side.setConceptNodePositions(asDb(h!), { a: { x: 9, y: 9 } });
	check(
		'setConceptNodePositions',
		JSON.stringify(side.getConceptNodePositions(asDb(h!))) === '{"a":{"x":9,"y":9}}'
	);
});

// 2. Injected failure on the last statement of the migration transaction: full rollback.
step('injected-failure rollback', () => {
	const p = join(dir, 'fail.db');
	writeV1(p, v1Rows);
	const original = readFileSync(p);
	let h: Database | undefined;
	const failing = (x: string): Db => {
		h = open(x);
		const real = h;
		return {
			exec(sql: string) {
				if (sql.includes('DROP TABLE IF EXISTS course_data')) throw new Error('injected failure');
				real.exec(sql);
			},
			prepare: (sql: string) => real.prepare(sql) as unknown as ReturnType<Db['prepare']>,
			transaction: <T>(fn: () => T) => real.transaction(fn) as unknown as () => T
		};
	};
	let err: unknown;
	try {
		migrateFile(p, failing);
	} catch (e) {
		err = e;
	}
	check(
		'migrateFile threw',
		err instanceof Error && /injected failure/.test(err.message),
		String(err)
	);
	check('user_version still 0', userVersion(h!) === 0);
	check('only course_data remains', JSON.stringify(tables(h!)) === '["course_data"]', tables(h!));
	h!.close();
	check('file byte-identical after rollback', readFileSync(p).equals(original));
	check('.v1.bak exists', existsSync(`${p}.v1.bak`));
});

// 3. Nested transaction rollback in writeCourse on a fresh (ensureSchema) DB.
step('writeCourse rollback inside an outer transaction', () => {
	const h = open(join(dir, 'fresh.db'));
	ensureSchema(asDb(h));
	check('fresh user_version = 2', userVersion(h) === 2);
	check('fresh readCourse null', readCourse(asDb(h)) === null);
	writeCourse(asDb(h), course());
	const before = readCourse(asDb(h));
	try {
		h.transaction(() => {
			const c = course();
			c.name = 'changed';
			c.weeks = [];
			writeCourse(asDb(h), c);
			throw new Error('abort');
		})();
	} catch {
		// expected
	}
	const after = readCourse(asDb(h));
	check(
		'outer rollback undoes nested writeCourse',
		!!after && !!before && compareCourses(before, after).length === 0
	);
});

for (const h of handles) h.close();
rmSync(dir, { recursive: true, force: true });
console.log(failures ? `\n${failures} failure(s)` : '\nall bun:sqlite smoke checks passed');
process.exit(failures ? 1 : 0);
