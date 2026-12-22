import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import Database from 'better-sqlite3';
import { mkdtempSync, rmSync, readFileSync, writeFileSync, existsSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import type { Db } from './types';
import type { Course } from '$lib/types';

// Lets a test corrupt what writeCourse stores, to prove verify catches it and rolls back.
const hooks = vi.hoisted(() => ({ corrupt: null as null | ((c: Course) => Course) }));
vi.mock('./course', async (importOriginal) => {
	const actual = await importOriginal<typeof import('./course')>();
	return {
		...actual,
		writeCourse: (db: Db, course: Course) =>
			actual.writeCourse(db, hooks.corrupt ? hooks.corrupt(course) : course)
	};
});

import { readCourse } from './course';
import { getConceptEdges, getConceptNodePositions, getPrerequisites } from './sidekeys';
import { normalizeLegacyCourse, compareCourses, migrateV1ToV2, migrateFile } from './migrate';

const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v));

let dir: string;
let handles: Database.Database[];
let warn: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
	dir = mkdtempSync(join(tmpdir(), 'planner-migrate-'));
	handles = [];
	hooks.corrupt = null;
	warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
});

afterEach(() => {
	for (const h of handles) if (h.open) h.close();
	rmSync(dir, { recursive: true, force: true });
	warn.mockRestore();
});

function open(p: string): Database.Database {
	const h = new Database(p);
	handles.push(h);
	return h;
}

/** Build a v1 file: course_data rows only, user_version 0. Returns the path. */
function makeV1(rows: Record<string, unknown>, name = 'c.db'): string {
	const p = join(dir, name);
	const h = new Database(p);
	h.exec('CREATE TABLE course_data (key TEXT PRIMARY KEY, value TEXT NOT NULL)');
	const ins = h.prepare('INSERT INTO course_data (key, value) VALUES (?, ?)');
	for (const [k, v] of Object.entries(rows))
		ins.run(k, typeof v === 'string' ? v : JSON.stringify(v));
	h.close();
	return p;
}

const userVersion = (db: Db) =>
	(db.prepare('PRAGMA user_version').get() as { user_version: number }).user_version;
const tables = (db: Db) =>
	(
		db.prepare("SELECT name FROM sqlite_master WHERE type='table' ORDER BY name").all() as Array<{
			name: string;
		}>
	).map((r) => r.name);

function modernCourse(): Course {
	return {
		name: 'Intro CS',
		code: 'CS101',
		weeksCount: 2,
		startDate: '2026-01-12',
		meetingDays: [1, 3],
		enduringUnderstandingBank: ['EU'],
		essentialQuestionBank: [],
		holidays: [{ id: 'h1', startDate: '2026-01-19', label: 'MLK' }],
		topicBank: [
			{ id: 'b1', title: 'Loops' },
			{ id: 'b2', title: 'Recursion' }
		],
		weeks: [
			{
				id: 'w1',
				title: 'Week 1',
				enduringUnderstandings: [],
				performanceTasks: '',
				multilingualSupport: { languageDemands: 'x', unitVocabulary: [] },
				days: [
					{
						id: 'd1',
						title: 'Mon',
						topics: [
							{
								id: 't1',
								title: 'Loops',
								done: true,
								expanded: false,
								subtopics: [{ id: 's1', title: 'for', done: false }]
							}
						],
						assignments: [
							{
								id: 'a1',
								type: 'lab',
								title: 'Lab 1',
								expanded: true,
								files: [{ id: 'f1', name: 'main.py', language: 'python', content: 'print(1)\n' }]
							}
						],
						itinerary: [],
						learningObjectives: ['Write a loop'],
						activities: [{ id: 'act1', title: 'TPS', type: 'think-pair-share', duration: '5m' }],
						differentiation: { engagement: 'e', extra: 1 } as never,
						slideLink: 'https://x',
						quizzes: [
							{
								id: 'q1',
								title: 'Quiz',
								expanded: false,
								link: '',
								questions: [
									{
										id: 'qq1',
										type: 'multiple-choice',
										question: '?',
										choices: ['a', 'b'],
										correctIndex: 1
									},
									{ id: 'qq2', type: 'true-false', statement: 's', isTrue: false }
								]
							}
						]
					}
				]
			},
			{ id: 'w2', title: 'Week 2', days: [] }
		]
	};
}

describe('compareCourses', () => {
	it('reports an array length difference even when the extra elements are null', () => {
		const a = modernCourse();
		const b = clone(a);
		(b.meetingDays as unknown as Array<number | null>).push(null);
		expect(compareCourses(a, b)).toEqual(['meetingDays']);
		expect(compareCourses(b, a)).toEqual(['meetingDays']);
	});

	it('is key-order-insensitive and treats null like absent', () => {
		const a = modernCourse();
		const b = clone(a) as unknown as Record<string, unknown>;
		const reordered = Object.fromEntries(Object.entries(b).reverse()) as unknown as Course;
		expect(compareCourses(a, reordered)).toEqual([]);
		const withNull = { ...clone(a), startDate: null } as unknown as Course;
		const without = clone(a);
		delete without.startDate;
		expect(compareCourses(withNull, without)).toEqual([]);
	});

	it('distinguishes [] / "" / false / 0 from absent, and reports paths', () => {
		const a = modernCourse();
		const b = clone(a);
		delete b.weeks[0].enduringUnderstandings;
		delete b.weeks[0].performanceTasks;
		b.weeks[0].days[0].topics[0].done = false;
		b.weeks[0].days[0].assignments[0].files[0].content = 'changed';
		const diffs = compareCourses(a, b);
		expect(diffs).toEqual(
			expect.arrayContaining([
				'weeks[0].enduringUnderstandings',
				'weeks[0].performanceTasks',
				'weeks[0].days[0].topics[0].done',
				'weeks[0].days[0].assignments[0].files[0].content'
			])
		);
		expect(diffs).toHaveLength(4);
		const c = clone(a);
		c.weeksCount = 0;
		expect(compareCourses(a, c)).toEqual(['weeksCount']);
	});
});

describe('normalizeLegacyCourse', () => {
	it('legacy week without days and legacy spec/code assignment are normalized', () => {
		const raw = {
			name: 'Old',
			code: 'X1',
			weeksCount: 1,
			weeks: [
				{
					id: 'w1',
					title: 'W',
					topics: [{ id: 't1', title: 'T', done: false, expanded: true, subtopics: [] }],
					assignments: [
						{
							id: 'a1',
							type: 'lab',
							title: 'Hello World!',
							spec: '# Do it',
							code: 'int main(){}',
							language: 'cpp'
						}
					]
				}
			]
		};
		const { course, dropped } = normalizeLegacyCourse(raw);
		expect(dropped).toEqual([]);
		expect(course.topicBank).toEqual([]);
		expect(course.enduringUnderstandingBank).toEqual([]);
		expect(course.essentialQuestionBank).toEqual([]);
		const week = course.weeks[0];
		expect(week.days).toHaveLength(1);
		const day = week.days[0];
		expect(typeof day.id).toBe('string');
		expect(day.id.length).toBeGreaterThan(0);
		expect(day.title).toBe('');
		expect(day.topics).toEqual(raw.weeks[0].topics);
		const a = day.assignments[0];
		expect(a).toMatchObject({ id: 'a1', type: 'lab', title: 'Hello World!', expanded: true });
		expect(a.files.map((f) => [f.name, f.language, f.content])).toEqual([
			['hello_world.md', 'markdown', '# Do it'],
			['hello_world.cpp', 'cpp', 'int main(){}']
		]);
	});

	it('fills missing required arrays/fields with defaults without reporting them as dropped', () => {
		const { course, dropped } = normalizeLegacyCourse({
			name: 'N',
			code: 'C',
			weeksCount: 1,
			weeks: [
				{
					id: 'w1',
					title: 'W',
					days: [
						{
							id: 'd1',
							topics: [{ id: 't1', title: 'T' }],
							assignments: [
								{
									id: 'a1',
									type: 'lab',
									title: 'A',
									files: [{ id: 'f1', name: 'x.py', language: 'python', content: '' }]
								}
							]
						}
					]
				}
			]
		});
		expect(dropped).toEqual([]);
		const day = course.weeks[0].days[0];
		expect(day.title).toBe('');
		expect(day.topics[0]).toEqual({
			id: 't1',
			title: 'T',
			done: false,
			expanded: false,
			subtopics: []
		});
		expect(day.assignments[0].expanded).toBe(false);
	});

	it('unknown keys are reported in dropped', () => {
		const c = modernCourse() as unknown as Record<string, any>;
		c.legacyFlag = true;
		c.weeks[0].days[0].foo = 1;
		c.weeks[0].days[0].topics[0].subtopics[0].bar = 'x';
		c.weeks[0].days[0].assignments[0].spec = 'stale';
		c.weeks[0].days[0].assignments[0].files[0].baz = 2;
		const { course, dropped } = normalizeLegacyCourse(c);
		expect(dropped.sort()).toEqual(
			[
				'legacyFlag',
				'weeks[0].days[0].foo',
				'weeks[0].days[0].topics[0].subtopics[0].bar',
				'weeks[0].days[0].assignments[0].spec',
				'weeks[0].days[0].assignments[0].files[0].baz'
			].sort()
		);
		// JSON-column payloads keep their extra keys
		expect(course.weeks[0].days[0].differentiation).toEqual({ engagement: 'e', extra: 1 });
		expect('foo' in course.weeks[0].days[0]).toBe(false);
	});
});

describe('migrateV1ToV2', () => {
	it('migrates a v1 file and getCourse equals the normalized blob', () => {
		const src = modernCourse();
		const db = open(makeV1({ course: src }));
		const res = migrateV1ToV2(db);
		expect(res.migrated).toBe(true);
		expect(res.dropped).toEqual([]);
		expect(res.counts).toMatchObject({ weeks: 2, days: 1, questions: 2, assignment_files: 1 });
		expect(userVersion(db)).toBe(2);
		expect(tables(db)).not.toContain('course_data');
		const read = readCourse(db)!;
		expect(compareCourses(read, normalizeLegacyCourse(src).course)).toEqual([]);
		expect(clone(read)).toEqual(clone(normalizeLegacyCourse(src).course));
	});

	it('side keys are migrated', () => {
		const db = open(
			makeV1({
				course: modernCourse(),
				prerequisites: ['cs0', 'cs0', 'math1', 7],
				concept_edges: [{ from: 'b1', to: 'b2' }, { from: 'b1', to: 'gone' }, { from: 'b2' }],
				concept_node_positions: {
					b1: { x: 1.5, y: -2 },
					b2: { x: null, y: 3 },
					gone: { x: 0, y: 0 }
				}
			})
		);
		const res = migrateV1ToV2(db);
		expect(getPrerequisites(db)).toEqual(['cs0', 'math1']);
		expect(getConceptEdges(db)).toEqual([{ from: 'b1', to: 'b2' }]);
		expect(getConceptNodePositions(db)).toEqual({ b1: { x: 1.5, y: -2 } });
		expect(res.counts).toMatchObject({
			prerequisites: 2,
			concept_edges: 1,
			concept_node_positions: 1
		});
		expect(res.dropped).toEqual(
			expect.arrayContaining([
				'prerequisites[3]',
				'concept_edges[1]',
				'concept_edges[2]',
				'concept_node_positions.b2',
				'concept_node_positions.gone'
			])
		);
		expect(warn).toHaveBeenCalled();
	});

	it('duplicate ids -> throws naming table and ids, db still v1 and unchanged', () => {
		const src = modernCourse();
		src.weeks[1].days = [clone(src.weeks[0].days[0])]; // duplicates d1, t1, s1, a1, f1, ...
		src.weeks[1].days[0].id = 'd2';
		const db = open(makeV1({ course: src }));
		expect(() => migrateV1ToV2(db)).toThrow(/topics.*t1/s);
		expect(() => migrateV1ToV2(db)).toThrow(/assignment_files.*f1/s);
		expect(userVersion(db)).toBe(0);
		expect(tables(db)).toEqual(['course_data']);
	});

	it('missing ids -> throws, db still v1', () => {
		const src = modernCourse() as unknown as Record<string, any>;
		delete src.weeks[0].days[0].topics[0].id;
		const db = open(makeV1({ course: src }));
		expect(() => migrateV1ToV2(db)).toThrow(/topics/);
		expect(userVersion(db)).toBe(0);
		expect(tables(db)).toEqual(['course_data']);
	});

	it('unparseable course blob -> throws, db still v1', () => {
		const db = open(makeV1({ course: '{not json' }));
		expect(() => migrateV1ToV2(db)).toThrow(/course/);
		expect(userVersion(db)).toBe(0);
		expect(tables(db)).toEqual(['course_data']);
	});

	it('injected compare mismatch (mock writeCourse dropping a field) -> throws and rolls back', () => {
		const src = modernCourse();
		const p = makeV1({ course: src, prerequisites: ['cs0'] });
		const before = readFileSync(p);
		hooks.corrupt = (c) => {
			const bad = clone(c);
			delete bad.weeks[0].performanceTasks;
			return bad;
		};
		const db = open(p);
		expect(() => migrateV1ToV2(db)).toThrow(/weeks\[0\]\.performanceTasks/);
		expect(userVersion(db)).toBe(0);
		expect(tables(db)).toEqual(['course_data']);
		const row = db.prepare("SELECT value FROM course_data WHERE key='course'").get() as {
			value: string;
		};
		expect(row.value).toBe(JSON.stringify(src));
		(db as Database.Database).close();
		expect(readFileSync(p).equals(before)).toBe(true);
	});

	it('already-v2 is a no-op', () => {
		const db = open(makeV1({ course: modernCourse() }));
		migrateV1ToV2(db);
		const before = readCourse(db);
		const res = migrateV1ToV2(db);
		expect(res).toEqual({ migrated: false, counts: {}, dropped: [] });
		expect(readCourse(db)).toEqual(before);
	});

	it('empty v1 db -> empty v2', () => {
		const p = join(dir, 'empty.db');
		const db = open(p); // brand-new file, no course_data table at all
		const res = migrateV1ToV2(db);
		expect(res.migrated).toBe(true);
		expect(userVersion(db)).toBe(2);
		expect(readCourse(db)).toBeNull();
		expect(tables(db)).toContain('weeks');

		const db2 = open(makeV1({}, 'norow.db')); // course_data table but no course row
		migrateV1ToV2(db2);
		expect(userVersion(db2)).toBe(2);
		expect(readCourse(db2)).toBeNull();
		expect(tables(db2)).not.toContain('course_data');
	});

	it('unknown course_data keys and unknown course keys are reported in dropped', () => {
		const c = modernCourse() as unknown as Record<string, unknown>;
		c.oldThing = 1;
		const db = open(makeV1({ course: c, theme: 'dark' }));
		const res = migrateV1ToV2(db);
		expect(res.dropped).toEqual(expect.arrayContaining(['course_data.theme', 'oldThing']));
	});

	it('migrates a realistic large course (>1 MB of file content) quickly', () => {
		const big = 'x'.repeat(20_000) + '\n';
		const src = modernCourse();
		src.weeks = Array.from({ length: 15 }, (_, w) => ({
			id: `w${w}`,
			title: `Week ${w}`,
			days: Array.from({ length: 3 }, (_, d) => ({
				id: `w${w}d${d}`,
				title: `Day ${d}`,
				topics: Array.from({ length: 4 }, (_, t) => ({
					id: `w${w}d${d}t${t}`,
					title: `Topic ${t}`,
					done: t % 2 === 0,
					expanded: false,
					subtopics: [{ id: `w${w}d${d}t${t}s`, title: 'sub', done: true }]
				})),
				assignments: Array.from({ length: 2 }, (_, a) => ({
					id: `w${w}d${d}a${a}`,
					type: 'lab' as const,
					title: `A ${a}`,
					expanded: true,
					files: Array.from({ length: 3 }, (_, f) => ({
						id: `w${w}d${d}a${a}f${f}`,
						name: `f${f}.py`,
						language: 'python',
						content: big
					}))
				}))
			}))
		}));
		const p = makeV1({ course: src });
		expect(readFileSync(p).length).toBeGreaterThan(1_000_000);
		const db = open(p);
		const t0 = performance.now();
		const res = migrateV1ToV2(db);
		const ms = performance.now() - t0;
		expect(res.counts.assignment_files).toBe(15 * 3 * 2 * 3);
		expect(compareCourses(readCourse(db)!, normalizeLegacyCourse(src).course)).toEqual([]);
		expect(ms).toBeLessThan(5000);
	});
});

describe('migrateFile', () => {
	it('replaces a stale .v1.bak.tmp and publishes a byte-identical .v1.bak', () => {
		const p = makeV1({ course: modernCourse() });
		const original = readFileSync(p);
		writeFileSync(`${p}.v1.bak.tmp`, 'partial junk from a crashed copy');
		migrateFile(p, open);
		expect(readFileSync(`${p}.v1.bak`).equals(original)).toBe(true);
		expect(existsSync(`${p}.v1.bak.tmp`)).toBe(false);
	});

	it('an existing complete .v1.bak is never overwritten, even with a stale .tmp present', () => {
		const p = makeV1({ course: modernCourse() });
		writeFileSync(`${p}.v1.bak`, 'older backup');
		writeFileSync(`${p}.v1.bak.tmp`, 'stale');
		migrateFile(p, open);
		expect(readFileSync(`${p}.v1.bak`, 'utf8')).toBe('older backup');
		expect(existsSync(`${p}.v1.bak.tmp`)).toBe(false);
	});

	it('warns with db path, backup path and the dropped list when keys are dropped', () => {
		const c = modernCourse() as unknown as Record<string, unknown>;
		c.oldThing = 1;
		const p = makeV1({ course: c });
		const res = migrateFile(p, open);
		expect(res.dropped).toEqual(['oldThing']);
		const msgs: string[] = warn.mock.calls.map((args: unknown[]) => args.join(' '));
		const hit = msgs.find((m) => m.includes(p) && m.includes(`${p}.v1.bak`));
		expect(hit).toBeDefined();
		expect(hit).toContain('oldThing');
	});

	it('does not warn about dropped keys when nothing is dropped', () => {
		const p = makeV1({ course: modernCourse() });
		migrateFile(p, open);
		expect(warn).not.toHaveBeenCalled();
	});

	it('creates .v1.bak with original bytes', () => {
		const p = makeV1({ course: modernCourse() });
		const original = readFileSync(p);
		const res = migrateFile(p, open);
		expect(res.migrated).toBe(true);
		expect(readFileSync(`${p}.v1.bak`).equals(original)).toBe(true);
		const db = open(p);
		expect(userVersion(db)).toBe(2);
	});

	it('does not overwrite an existing .v1.bak', () => {
		const p = makeV1({ course: modernCourse() });
		writeFileSync(`${p}.v1.bak`, 'older backup');
		migrateFile(p, open);
		expect(readFileSync(`${p}.v1.bak`, 'utf8')).toBe('older backup');
	});

	it('already-v2 file: no-op, no backup made', () => {
		const p = makeV1({ course: modernCourse() });
		migrateV1ToV2(open(p));
		const res = migrateFile(p, open);
		expect(res.migrated).toBe(false);
		expect(existsSync(`${p}.v1.bak`)).toBe(false);
	});

	it('already-v2 file that still has a course_data table throws', () => {
		const p = makeV1({ course: modernCourse() });
		const h = open(p);
		migrateV1ToV2(h);
		h.exec('CREATE TABLE course_data (key TEXT PRIMARY KEY, value TEXT NOT NULL)');
		expect(() => migrateFile(p, open)).toThrow(/course_data/);
	});

	it('duplicate ids -> throws with db and backup path, file still v1 and unchanged', () => {
		const src = modernCourse();
		src.weeks[1].days = [clone(src.weeks[0].days[0])];
		const p = makeV1({ course: src });
		const original = readFileSync(p);
		let err: Error | undefined;
		try {
			migrateFile(p, open);
		} catch (e) {
			err = e as Error;
		}
		expect(err).toBeDefined();
		expect(err!.message).toContain(p);
		expect(err!.message).toContain(`${p}.v1.bak`);
		expect(err!.message).toMatch(/days.*d1/s);
		for (const h of handles) h.close();
		expect(readFileSync(p).equals(original)).toBe(true);
		expect(readFileSync(`${p}.v1.bak`).equals(original)).toBe(true);
		const db = open(p);
		expect(userVersion(db)).toBe(0);
		expect(tables(db)).toEqual(['course_data']);
	});
});
