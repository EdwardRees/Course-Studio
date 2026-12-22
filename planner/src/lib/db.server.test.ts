import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import Database from 'better-sqlite3';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import type { Course } from './types.js';

type DbModule = typeof import('./db.server.js');

let dataDir: string;
let coursesDir: string;
let m: DbModule;

const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v));

/** Write a v1 file: a course_data table holding JSON blobs, user_version 0. */
function writeV1(path: string, rows: Record<string, unknown>): void {
	const h = new Database(path);
	h.exec('CREATE TABLE course_data (key TEXT PRIMARY KEY, value TEXT NOT NULL)');
	const ins = h.prepare('INSERT INTO course_data (key, value) VALUES (?, ?)');
	for (const [k, v] of Object.entries(rows)) ins.run(k, JSON.stringify(v));
	h.close();
}

function raw<T>(courseId: string, fn: (h: Database.Database) => T): T {
	const h = new Database(join(coursesDir, `${courseId}.db`));
	try {
		return fn(h);
	} finally {
		h.close();
	}
}

const userVersion = (h: Database.Database) =>
	(h.prepare('PRAGMA user_version').get() as { user_version: number }).user_version;
const tableNames = (h: Database.Database) =>
	(
		h.prepare("SELECT name FROM sqlite_master WHERE type='table' ORDER BY name").all() as Array<{
			name: string;
		}>
	).map((r) => r.name);

function sample(name = 'Intro to CS', code = 'CS101'): Course {
	return {
		name,
		code,
		weeksCount: 2,
		topicBank: [
			{ id: 'a', title: 'Loops' },
			{ id: 'b', title: 'Recursion' },
			{ id: 'c', title: 'Sorting' }
		],
		enduringUnderstandingBank: ['EU'],
		essentialQuestionBank: [],
		weeks: [
			{
				id: 'w1',
				title: 'Week 1',
				days: [
					{
						id: 'd1',
						title: 'Day 1',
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
								id: 'as1',
								type: 'lab',
								title: 'Lab 1',
								expanded: true,
								files: [{ id: 'f1', name: 'main.py', language: 'python', content: 'print(1)\n' }]
							}
						],
						quizzes: [
							{
								id: 'q1',
								title: 'Quiz',
								expanded: false,
								questions: [
									{
										id: 'qq1',
										type: 'multiple-choice',
										prompt: '1+1?',
										options: ['1', '2'],
										correct: 1
									} as unknown as NonNullable<
										Course['weeks'][0]['days'][0]['quizzes']
									>[0]['questions'][0]
								]
							}
						],
						slideLink: 'https://example.com'
					},
					{ id: 'd2', title: 'Day 2', topics: [], assignments: [] }
				],
				essentialQuestions: ['Why?']
			},
			{
				id: 'w2',
				title: 'Week 2',
				days: [{ id: 'd3', title: 'Day 3', topics: [], assignments: [] }]
			}
		]
	};
}

beforeAll(async () => {
	dataDir = mkdtempSync(join(tmpdir(), 'planner-dbserver-'));
	coursesDir = join(dataDir, 'courses');
	// A legacy single-course DB at the data-dir root is renamed to courses/default.db on import.
	writeV1(join(dataDir, 'course.db'), { course: sample('Legacy', 'L1') });
	process.env.PLANNER_DATA_DIR = dataDir;
	vi.resetModules();
	m = await import('./db.server.js');
});

afterAll(() => {
	rmSync(dataDir, { recursive: true, force: true });
	delete process.env.PLANNER_DATA_DIR;
});

describe('db.server', () => {
	it('uses PLANNER_DATA_DIR', () => {
		expect(m.DATA_DIR).toBe(dataDir);
		expect(m.COURSES_DIR).toBe(coursesDir);
		expect(m.courseCodeDir('x1')).toBe(join(coursesDir, 'x1', 'code'));
	});

	it('getCourse/saveCourse round-trip through files', () => {
		const c = sample();
		m.saveCourse('rt', c);
		expect(m.getCourse('rt')).toEqual(c);
		raw('rt', (h) => {
			expect(userVersion(h)).toBe(2);
			expect(tableNames(h)).not.toContain('course_data');
			expect((h.prepare('SELECT COUNT(*) AS n FROM days').get() as { n: number }).n).toBe(3);
			expect(
				(
					h.prepare('SELECT content FROM assignment_files WHERE id = ?').get('f1') as {
						content: string;
					}
				).content
			).toBe('print(1)\n');
		});
	});

	it('getCourse returns null when there is no course row', () => {
		expect(m.getCourse('nocourse')).toBeNull();
	});

	it('getCourse defaults the banks to [] like the legacy read path', () => {
		const c = sample();
		delete c.enduringUnderstandingBank;
		delete c.essentialQuestionBank;
		m.saveCourse('banks', c);
		const got = m.getCourse('banks')!;
		expect(got.enduringUnderstandingBank).toEqual([]);
		expect(got.essentialQuestionBank).toEqual([]);
		expect(got.topicBank).toHaveLength(3);
	});

	it('saveCourse defaults missing required arrays instead of crashing', () => {
		const c = sample() as unknown as Record<string, unknown>;
		delete c.topicBank;
		const weeks = c.weeks as Array<Record<string, unknown>>;
		const day = (weeks[1].days as Array<Record<string, unknown>>)[0];
		delete day.topics;
		delete day.assignments;
		m.saveCourse('defaults', c as unknown as Course);
		const got = m.getCourse('defaults')!;
		expect(got.topicBank).toEqual([]);
		expect(got.weeks[1].days[0].topics).toEqual([]);
		expect(got.weeks[1].days[0].assignments).toEqual([]);
	});

	it('first open migrates a v1 file and getCourse still returns it', () => {
		const src = sample('Old', 'OLD1') as unknown as Record<string, unknown>;
		// a legacy week shape (no days) is normalized into one day
		(src.weeks as unknown[]).push({ id: 'w3', title: 'Flat', topics: [], assignments: [] });
		const p = join(coursesDir, 'v1course.db');
		writeV1(p, { course: src, prerequisites: ['rt'] });
		const original = readFileSync(p);

		const got = m.getCourse('v1course')!;
		expect(got.name).toBe('Old');
		expect(got.weeks).toHaveLength(3);
		expect(got.weeks[2].days).toHaveLength(1);
		expect(got.weeks[0]).toEqual(sample().weeks[0]);
		expect(m.getPrerequisites('v1course')).toEqual(['rt']);
		expect(readFileSync(`${p}.v1.bak`).equals(original)).toBe(true);
		raw('v1course', (h) => {
			expect(userVersion(h)).toBe(2);
			expect(tableNames(h)).not.toContain('course_data');
		});
	});

	it('renames a legacy data/course.db to courses/default.db and migrates it', () => {
		expect(existsSync(join(dataDir, 'course.db'))).toBe(false);
		expect(m.getCourse('default')!.name).toBe('Legacy');
		expect(existsSync(join(coursesDir, 'default.db.v1.bak'))).toBe(true);
	});

	it('a v1 file that cannot be migrated throws, stays v1 and is not cached', () => {
		const src = sample('Bad', 'BAD');
		src.weeks[1].days = [clone(src.weeks[0].days[0])]; // duplicate day/topic/... ids
		const p = join(coursesDir, 'badv1.db');
		writeV1(p, { course: src });
		const original = readFileSync(p);
		const err = vi.spyOn(console, 'error').mockImplementation(() => {});
		try {
			expect(() => m.getCourse('badv1')).toThrow(/duplicate ids in days: d1/);
			expect(() => m.getCourse('badv1')).toThrow(/duplicate ids/); // retried, not cached
		} finally {
			err.mockRestore();
		}
		expect(readFileSync(p).equals(original)).toBe(true);
		raw('badv1', (h) => expect(userVersion(h)).toBe(0));
		rmSync(p);
		rmSync(`${p}.v1.bak`, { force: true });
	});

	it('saveCourse with duplicate ids throws naming table and ids, and writes nothing', () => {
		const dup = sample();
		dup.weeks[1].days.push(clone(dup.weeks[0].days[1])); // d2 twice
		dup.topicBank.push({ id: 'a', title: 'again' });

		// new course: no file is even created
		expect(() => m.saveCourse('dupnew', dup)).toThrow(/days: d2/);
		expect(() => m.saveCourse('dupnew', dup)).toThrow(/topic_bank: a/);
		expect(existsSync(join(coursesDir, 'dupnew.db'))).toBe(false);

		// existing course: stored content unchanged
		const good = sample();
		m.saveCourse('dupold', good);
		expect(() => m.saveCourse('dupold', dup)).toThrow(/duplicate ids in days: d2/);
		expect(m.getCourse('dupold')).toEqual(good);
	});

	it('moveDay-style read-splice-save keeps content', () => {
		m.saveCourse('mv', sample());
		const course = m.getCourse('mv')!;
		const [day] = course.weeks[0].days.splice(0, 1); // d1 (with topics/files/quiz)
		course.weeks[1].days.splice(1, 0, day);
		m.saveCourse('mv', course);

		const got = m.getCourse('mv')!;
		expect(got.weeks[0].days.map((d) => d.id)).toEqual(['d2']);
		expect(got.weeks[1].days.map((d) => d.id)).toEqual(['d3', 'd1']);
		expect(got.weeks[1].days[1]).toEqual(sample().weeks[0].days[0]);
		expect(got).toEqual(course);
	});

	it('listCourses reads name/code/prerequisites without assembling courses', () => {
		m.saveCourse('lista', sample('List A', 'LA'));
		m.saveCourse('listb', sample('List B', 'LB'));
		m.setPrerequisites('listb', ['lista', 'ghost']);
		// If listCourses assembled the course, readCourse would fail on the missing table.
		raw('listb', (h) => h.exec('DROP TABLE weeks'));
		writeFileSync(join(coursesDir, 'notes.txt'), 'not a db');
		writeFileSync(join(coursesDir, 'lista.db.v1.bak'), 'not a db either');

		const list = m.listCourses();
		expect(list.find((c) => c.id === 'lista')).toEqual({
			id: 'lista',
			name: 'List A',
			code: 'LA',
			prerequisites: []
		});
		expect(list.find((c) => c.id === 'listb')).toEqual({
			id: 'listb',
			name: 'List B',
			code: 'LB',
			prerequisites: ['lista'] // 'ghost' has no file
		});
		expect(list.map((c) => c.id)).toEqual([...list.map((c) => c.id)].sort());
		expect(list.some((c) => c.id.includes('.'))).toBe(false);
		rmSync(join(coursesDir, 'notes.txt'));
		rmSync(join(coursesDir, 'lista.db.v1.bak'));
	});

	it('listCourses lists a v2 file whose weeks table is empty', () => {
		const c = sample('Empty', 'E0');
		c.weeks = [];
		m.saveCourse('emptyweeks', c);
		expect(m.listCourses().find((x) => x.id === 'emptyweeks')).toEqual({
			id: 'emptyweeks',
			name: 'Empty',
			code: 'E0',
			prerequisites: []
		});
	});

	it('listCourses still lists (with empty name/code) and logs a course it cannot open', () => {
		const src = sample('Broken', 'BR');
		src.weeks[1].days = [clone(src.weeks[0].days[0])];
		const p = join(coursesDir, 'brokenlist.db');
		writeV1(p, { course: src }); // migration fails (duplicate ids)
		const q = join(coursesDir, 'corruptlist.db');
		writeFileSync(q, 'this is not a sqlite database, just some bytes'.repeat(100));
		const err = vi.spyOn(console, 'error').mockImplementation(() => {});
		try {
			const list = m.listCourses();
			for (const id of ['brokenlist', 'corruptlist'])
				expect(list.find((c) => c.id === id)).toEqual({
					id,
					name: '',
					code: '',
					prerequisites: []
				});
			expect(list.some((c) => c.id === 'rt')).toBe(true);
			expect(err).toHaveBeenCalledTimes(2);
			// opening it directly still fails loudly rather than serving an empty course
			expect(() => m.getCourse('brokenlist')).toThrow(/brokenlist\.db\.v1\.bak/);
			expect(() => m.getCourse('corruptlist')).toThrow();
		} finally {
			err.mockRestore();
			for (const f of [p, `${p}.v1.bak`, q, `${q}.v1.bak`]) rmSync(f, { force: true });
		}
	});

	it('deleteCourse removes db, bak and dir', () => {
		const p = join(coursesDir, 'gone.db');
		writeV1(p, { course: sample() });
		expect(m.getCourse('gone')).not.toBeNull(); // migrates, creating the .v1.bak
		mkdirSync(m.courseCodeDir('gone'), { recursive: true });
		writeFileSync(`${p}.v1.bak.tmp`, 'stale');
		expect(existsSync(`${p}.v1.bak`)).toBe(true);

		m.deleteCourse('gone');
		expect(existsSync(p)).toBe(false);
		expect(existsSync(`${p}.v1.bak`)).toBe(false);
		expect(existsSync(`${p}.v1.bak.tmp`)).toBe(false);
		expect(existsSync(join(coursesDir, 'gone'))).toBe(false);
		expect(m.listCourses().some((c) => c.id === 'gone')).toBe(false);
	});

	it('prerequisites, concept edges and node positions round-trip', () => {
		m.saveCourse('side', sample());
		m.setPrerequisites('side', ['rt', 'mv', 'rt']);
		expect(m.getPrerequisites('side')).toEqual(['rt', 'mv']);
		m.setConceptEdges('side', [
			{ from: 'a', to: 'b' },
			{ from: 'b', to: 'c' }
		]);
		expect(m.getConceptEdges('side')).toEqual([
			{ from: 'a', to: 'b' },
			{ from: 'b', to: 'c' }
		]);
		m.setConceptNodePositions('side', { a: { x: 1.5, y: -2 }, c: { x: 0, y: 0 } });
		expect(m.getConceptNodePositions('side')).toEqual({ a: { x: 1.5, y: -2 }, c: { x: 0, y: 0 } });
	});

	it('removing a bank topic cascades its edges and position (foreign keys are on)', () => {
		m.saveCourse('fk', sample());
		m.setConceptEdges('fk', [{ from: 'a', to: 'b' }]);
		m.setConceptNodePositions('fk', { b: { x: 1, y: 1 } });
		const c = sample();
		c.topicBank = c.topicBank.filter((t) => t.id !== 'b');
		m.saveCourse('fk', c);
		expect(m.getConceptEdges('fk')).toEqual([]);
		expect(m.getConceptNodePositions('fk')).toEqual({});
	});

	it('setConceptNodePositions drops non-finite or malformed entries instead of throwing', () => {
		m.saveCourse('pos', sample());
		const bad = {
			a: { x: '1', y: 2 },
			b: null,
			c: { x: 3, y: 4 },
			d: { x: Number.NaN, y: 1 },
			e: { x: 1 }
		} as unknown as Record<string, { x: number; y: number }>;
		expect(() => m.setConceptNodePositions('pos', bad)).not.toThrow();
		expect(m.getConceptNodePositions('pos')).toEqual({ c: { x: 3, y: 4 } });
		for (const junk of [null, 'nope', [1, 2], 42])
			expect(() =>
				m.setConceptNodePositions(
					'pos',
					junk as unknown as Record<string, { x: number; y: number }>
				)
			).not.toThrow();
		expect(m.getConceptNodePositions('pos')).toEqual({});
	});

	it('setConceptEdges and setPrerequisites ignore malformed client input', () => {
		m.saveCourse('junk', sample());
		m.setConceptEdges('junk', [
			{ from: 'a', to: 'b' },
			null,
			{ from: 1, to: 'b' }
		] as unknown as Array<{ from: string; to: string }>);
		expect(m.getConceptEdges('junk')).toEqual([{ from: 'a', to: 'b' }]);
		m.setPrerequisites('junk', ['rt', 5, null] as unknown as string[]);
		expect(m.getPrerequisites('junk')).toEqual(['rt']);
		expect(() => m.setConceptEdges('junk', 'x' as unknown as [])).not.toThrow();
		expect(() => m.setPrerequisites('junk', {} as unknown as string[])).not.toThrow();
	});

	it('rejects invalid course ids', () => {
		expect(() => m.getCourse('../etc')).toThrow(/Invalid course ID/);
		expect(typeof m.generateCourseId()).toBe('string');
	});
});
