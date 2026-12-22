import { describe, it, expect, beforeEach } from 'vitest';
import Database from 'better-sqlite3';
import type { Db } from './types';
import type { Course, Day, Week } from '$lib/types';
import { ensureSchema } from './schema';
import { readCourse, writeCourse } from './course';
import { makeWeek } from '$lib/utils';

let db: Db;
const changes = () => (db.prepare('select total_changes() as c').get() as { c: number }).c;
const count = (t: string) =>
	(db.prepare(`SELECT COUNT(*) AS n FROM ${t}`).get() as { n: number }).n;
const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v));
const roundTrip = (c: Course) => {
	writeCourse(db, c);
	return clone(readCourse(db)) as Course;
};

beforeEach(() => {
	db = new Database(':memory:');
	ensureSchema(db);
});

function fullDay(id: string): Day {
	return {
		id,
		title: `Day ${id}`,
		topics: [
			{
				id: `${id}-t1`,
				title: 'Loops',
				done: true,
				expanded: false,
				subtopics: [
					{ id: `${id}-s1`, title: 'for', done: true },
					{ id: `${id}-s2`, title: 'while', done: false }
				]
			},
			{ id: `${id}-t2`, title: 'Recursion', done: false, expanded: true, subtopics: [] }
		],
		assignments: [
			{
				id: `${id}-a1`,
				type: 'lab',
				title: 'Lab 1',
				expanded: true,
				files: [
					{ id: `${id}-f1`, name: 'main.py', language: 'python', content: 'print(1)\n' },
					{ id: `${id}-f2`, name: 'README.md', language: 'markdown', content: '' }
				]
			}
		],
		itinerary: [
			{ id: `${id}-i1`, duration: '10m', label: 'Warm-up' },
			{ id: `${id}-i2`, duration: '', label: '' }
		],
		learningObjectives: ['Write a loop', 'Trace recursion'],
		activities: [
			{ id: `${id}-act1`, title: 'TPS', type: 'think-pair-share', duration: '5m', notes: 'n' },
			{ id: `${id}-act2`, title: 'Demo', type: 'demo' }
		],
		differentiation: { engagement: 'e', representation: 'r', expression: 'x' },
		multilingualSupport: {
			languageObjectives: ['explain'],
			keyVocabulary: [{ id: 'v1', term: 'loop', definition: 'repeat' }],
			languageScaffolds: 'frames',
			homeLanguageConnections: 'cognates'
		},
		slideLink: 'https://example.com/s',
		slideResourceName: 'slides.pdf',
		quizzes: [
			{
				id: `${id}-q1`,
				title: 'Quiz',
				link: 'https://example.com/q',
				resourceName: 'quiz.pdf',
				expanded: false,
				questions: [
					{
						id: `${id}-qq1`,
						type: 'multiple-choice',
						question: 'Pick',
						codeSnippet: 'x = 1',
						codeLanguage: 'python',
						choices: ['a', 'b'],
						correctIndex: 1
					},
					{
						id: `${id}-qq2`,
						type: 'true-false',
						statement: 'True?',
						isTrue: false,
						explanation: 'because'
					},
					{
						id: `${id}-qq3`,
						type: 'fill-in-blanks',
						question: 'Fill',
						template: 'a ___ b',
						answers: ['x']
					},
					{
						id: `${id}-qq4`,
						type: 'find-the-error',
						question: 'Find',
						code: 'pritn(1)',
						language: 'python',
						explanation: 'typo'
					},
					{
						id: `${id}-qq5`,
						type: 'free-response',
						prompt: 'Write',
						starterCode: 'def f():',
						language: 'python',
						sampleSolution: 'def f(): pass'
					}
				]
			}
		]
	};
}

function fullCourse(): Course {
	return {
		name: 'Intro CS',
		code: 'CS 110',
		weeksCount: 2,
		weeks: [
			{
				id: 'w1',
				title: 'Week 1',
				days: [fullDay('d1'), fullDay('d2')],
				enduringUnderstandings: ['EU1'],
				essentialQuestions: ['EQ1', 'EQ2'],
				performanceTasks: 'PT',
				otherEvidence: 'OE',
				multilingualSupport: {
					languageDemands: 'LD',
					unitVocabulary: [{ id: 'uv1', term: 't', definition: 'd' }]
				}
			},
			{ id: 'w2', title: 'Week 2', days: [fullDay('d3')] }
		],
		topicBank: [
			{ id: 'b1', title: 'Loops' },
			{ id: 'b2', title: 'Recursion' }
		],
		enduringUnderstandingBank: ['EU1', 'EU2'],
		essentialQuestionBank: ['EQ1'],
		startDate: '2026-01-12',
		meetingDays: [1, 3],
		holidays: [
			{ id: 'h1', startDate: '2026-03-09', endDate: '2026-03-13', label: 'Spring break' },
			{ id: 'h2', startDate: '2026-01-19', label: 'MLK' }
		]
	};
}

function minimalCourse(): Course {
	return {
		name: '',
		code: '',
		weeksCount: 1,
		weeks: [{ id: 'w1', title: '', days: [{ id: 'd1', title: '', topics: [], assignments: [] }] }],
		topicBank: []
	};
}

const firstDay = (c: Course | null) => c!.weeks[0].days[0];

describe('readCourse / writeCourse', () => {
	it('readCourse returns null on an empty db', () => {
		expect(readCourse(db)).toBeNull();
	});

	it('round-trips a fully populated course', () => {
		const c = fullCourse();
		expect(roundTrip(c)).toEqual(c);
		expect(count('questions')).toBe(15);
	});

	it('round-trips a minimal course with optional keys absent', () => {
		const c = minimalCourse();
		const out = roundTrip(c);
		expect(out).toEqual(c);
		const raw = readCourse(db)!;
		for (const k of [
			'enduringUnderstandingBank',
			'essentialQuestionBank',
			'startDate',
			'meetingDays',
			'holidays'
		])
			expect(k in raw).toBe(false);
		for (const k of [
			'enduringUnderstandings',
			'essentialQuestions',
			'performanceTasks',
			'otherEvidence',
			'multilingualSupport'
		])
			expect(k in raw.weeks[0]).toBe(false);
		const day = raw.weeks[0].days[0];
		for (const k of [
			'itinerary',
			'learningObjectives',
			'activities',
			'differentiation',
			'multilingualSupport',
			'slideLink',
			'slideResourceName',
			'quizzes'
		])
			expect(k in day).toBe(false);
	});

	it('round-trips makeWeek() x15 with empty topicBank', () => {
		const c: Course = {
			name: '',
			code: '',
			weeksCount: 15,
			weeks: Array.from({ length: 15 }, makeWeek),
			topicBank: []
		};
		const out = roundTrip(c);
		expect(out).toEqual(c);
		expect(Object.keys(readCourse(db)!).sort()).toEqual(Object.keys(c).sort());
		const day = readCourse(db)!.weeks[14].days[1];
		expect(Object.keys(day).sort()).toEqual(['assignments', 'id', 'title', 'topics']);
	});

	it('round-trips a course with weeks: []', () => {
		const c: Course = { name: 'x', code: 'y', weeksCount: 0, weeks: [], topicBank: [] };
		expect(roundTrip(c)).toEqual(c);
	});

	it('distinguishes empty from absent', () => {
		const c = minimalCourse();
		c.holidays = [];
		c.meetingDays = [];
		c.enduringUnderstandingBank = [];
		c.startDate = '';
		c.weeks[0].multilingualSupport = {};
		c.weeks[0].essentialQuestions = [];
		c.weeks[0].performanceTasks = '';
		const d = c.weeks[0].days[0];
		d.learningObjectives = [];
		d.multilingualSupport = {};
		d.differentiation = {};
		d.itinerary = [];
		d.activities = [];
		d.quizzes = [{ id: 'q', title: '', questions: [], expanded: false }];
		d.slideLink = '';
		c.weeks[0].days.push({ id: 'd2', title: '', topics: [], assignments: [], quizzes: [] });
		const out = roundTrip(c);
		expect(out).toEqual(c);
		const raw = readCourse(db)!;
		expect(raw.holidays).toEqual([]);
		expect(raw.weeks[0].days[0].itinerary).toEqual([]);
		expect(raw.weeks[0].days[0].learningObjectives).toEqual([]);
		expect(raw.weeks[0].days[0].multilingualSupport).toEqual({});
		expect(raw.weeks[0].days[1].quizzes).toEqual([]);
		expect('itinerary' in raw.weeks[0].days[1]).toBe(false);
		expect('essentialQuestionBank' in raw).toBe(false);

		// and back to absent again
		delete c.holidays;
		delete d.itinerary;
		delete d.quizzes;
		delete d.learningObjectives;
		const out2 = roundTrip(c);
		expect(out2).toEqual(c);
		expect('holidays' in out2).toBe(false);
		expect('itinerary' in out2.weeks[0].days[0]).toBe(false);
		expect(count('quizzes')).toBe(0);
	});

	it('preserves array order after a reorder + re-save', () => {
		const c = fullCourse();
		writeCourse(db, c);
		c.weeks.reverse();
		c.weeks[1].days.reverse();
		const d = c.weeks[1].days[0];
		d.topics.reverse();
		d.topics[1].subtopics.reverse();
		d.assignments[0].files.reverse();
		d.quizzes![0].questions.reverse();
		c.topicBank.reverse();
		c.holidays!.reverse();
		d.itinerary!.reverse();
		d.activities!.reverse();
		expect(roundTrip(c)).toEqual(c);
	});

	it('re-saving an unchanged course changes zero rows', () => {
		const c = fullCourse();
		writeCourse(db, c);
		let before = changes();
		writeCourse(db, c);
		expect(changes() - before).toBe(0);
		const loaded = readCourse(db)!;
		before = changes();
		writeCourse(db, loaded);
		expect(changes() - before).toBe(0);
	});

	it("editing one file's content changes exactly one row", () => {
		const c = fullCourse();
		writeCourse(db, c);
		c.weeks[1].days[0].assignments[0].files[1].content = 'changed';
		const before = changes();
		writeCourse(db, c);
		expect(changes() - before).toBe(1);
		expect(clone(readCourse(db))).toEqual(c);
	});

	it('moving a day to another week keeps its topics/assignments/quizzes', () => {
		const c = fullCourse();
		writeCourse(db, c);
		const [moved] = c.weeks[0].days.splice(0, 1);
		c.weeks[1].days.unshift(moved);
		expect(roundTrip(c)).toEqual(c);
		// and moving to a week that is deleted in the same save
		// w1: [d2], w2: [d1, d3] -> w1: [d2, d1, d3]; w2 removed
		const all = c.weeks[1].days;
		c.weeks[0].days.push(...all);
		c.weeks.splice(1, 1);
		const before = changes();
		writeCourse(db, c);
		// exactly: d1 + d3 re-parented (2 updates) and w2 deleted (1); nothing cascaded/re-inserted
		expect(changes() - before).toBe(3);
		expect(clone(readCourse(db))).toEqual(c);
		expect(count('days')).toBe(3);
		expect(count('assignment_files')).toBe(6);
		expect(count('questions')).toBe(15);
	});

	it('removing a quiz/week/file deletes its descendants', () => {
		const c = fullCourse();
		writeCourse(db, c);
		c.weeks[0].days[0].quizzes = [];
		expect(roundTrip(c)).toEqual(c);
		expect(count('quizzes')).toBe(2);
		expect(count('questions')).toBe(10);

		c.weeks[0].days[1].assignments[0].files.splice(0, 1);
		expect(roundTrip(c)).toEqual(c);
		expect(count('assignment_files')).toBe(5);

		c.weeks.splice(0, 1);
		expect(roundTrip(c)).toEqual(c);
		expect(count('weeks')).toBe(1);
		expect(count('days')).toBe(1);
		expect(count('topics')).toBe(2);
		expect(count('subtopics')).toBe(2);
		expect(count('assignments')).toBe(1);
		expect(count('assignment_files')).toBe(2);
		expect(count('quizzes')).toBe(1);
		expect(count('questions')).toBe(5);
		expect(count('activities')).toBe(2);
		expect(count('itinerary_items')).toBe(2);

		c.topicBank = [];
		delete c.holidays;
		expect(roundTrip(c)).toEqual(c);
		expect(count('topic_bank')).toBe(0);
		expect(count('holidays')).toBe(0);
	});

	it('round-trips awkward content', () => {
		const c = fullCourse();
		const big = 'x'.repeat(1_100_000) + '\u00e9';
		const awkward = [
			big,
			'emoji 😀👩‍💻 and 中文',
			'line1\r\nline2\r\n',
			`it's "quoted" \\ backslash`,
			'{"looks":"like json"}',
			'[1,2,3]',
			'null',
			'123',
			'true',
			''
		];
		const files = c.weeks[0].days[0].assignments[0].files;
		files.length = 0;
		awkward.forEach((content, i) =>
			files.push({ id: `aw${i}`, name: content.slice(0, 50), language: 'text', content })
		);
		c.name = '{"name":1}';
		c.weeks[0].title = 'null';
		c.weeks[0].days[0].learningObjectives = ['😀', 'a\r\nb', '"q"'];
		c.weeks[0].days[0].topics[0].title = '123';
		const out = roundTrip(c);
		expect(out).toEqual(c);
		const raw = readCourse(db)!;
		const outFiles = raw.weeks[0].days[0].assignments[0].files;
		awkward.forEach((s, i) => {
			expect(typeof outFiles[i].content).toBe('string');
			expect(outFiles[i].content === s).toBe(true);
		});
		expect(raw.name).toBe('{"name":1}');
		expect(raw.weeks[0].title).toBe('null');
		expect(raw.weeks[0].days[0].topics[0].title).toBe('123');
	});

	it('key order does not matter on read', () => {
		const c = fullCourse();
		const scrambled = JSON.parse(
			JSON.stringify(c, (_k, v) =>
				v && typeof v === 'object' && !Array.isArray(v)
					? Object.fromEntries(Object.entries(v).reverse())
					: v
			)
		) as Course;
		writeCourse(db, scrambled);
		expect(clone(readCourse(db))).toEqual(c);
		// a scrambled re-save of the same content writes nothing
		const before = changes();
		writeCourse(db, c);
		expect(changes() - before).toBe(0);
	});

	it('rolls back the whole write on failure', () => {
		const c = fullCourse();
		writeCourse(db, c);
		const bad = clone(c);
		bad.name = 'renamed';
		(bad.weeks[1] as Week).title = null as unknown as string; // NOT NULL violation
		expect(() => writeCourse(db, bad)).toThrow();
		expect(clone(readCourse(db))).toEqual(c);
	});

	it('question data cannot override the id/type columns', () => {
		const c = fullCourse();
		writeCourse(db, c);
		db.prepare(
			'INSERT INTO questions (id, quiz_id, position, type, data) VALUES (?, ?, ?, ?, ?)'
		).run(
			'q-real',
			(db.prepare('SELECT id FROM quizzes LIMIT 1').get() as { id: string }).id,
			99,
			'real-type',
			JSON.stringify({ id: 'evil', type: 'evil', prompt: 'p' })
		);
		const qs = readCourse(db)!.weeks.flatMap((w) =>
			w.days.flatMap((d) => (d.quizzes ?? []).flatMap((q) => q.questions))
		);
		const q = qs.find((x) => x.id === 'q-real') as unknown as Record<string, unknown> | undefined;
		expect(q).toBeTruthy();
		expect(q?.type).toBe('real-type');
		expect(qs.some((x) => x.id === 'evil')).toBe(false);
	});
});
