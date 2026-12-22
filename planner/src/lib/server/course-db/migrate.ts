import { copyFileSync, existsSync, linkSync, renameSync, rmSync, statSync } from 'fs';
import type {
	Activity,
	Assignment,
	AssignmentFile,
	BankTopic,
	Course,
	Day,
	Holiday,
	ItineraryItem,
	Quiz,
	QuizQuestion,
	Subtopic,
	Topic,
	Week
} from '$lib/types';
import { langExt } from '$lib/utils';
import type { Db } from './types';
import { SCHEMA_VERSION, createTables } from './schema';
import { readCourse, writeCourse } from './course';
import {
	getConceptEdges,
	getConceptNodePositions,
	getPrerequisites,
	setConceptEdges,
	setConceptNodePositions,
	setPrerequisites
} from './sidekeys';

export interface MigrationResult {
	migrated: boolean;
	counts: Record<string, number>;
	dropped: string[];
}

type Obj = Record<string, unknown>;

const isObj = (v: unknown): v is Obj => !!v && typeof v === 'object' && !Array.isArray(v);
const absent = (v: unknown): v is null | undefined => v === null || v === undefined;
const join = (path: string, key: string) => (path ? `${path}.${key}` : key);
const uid = () => Math.random().toString(36).slice(2, 10);

/**
 * Rebuilds every object from its known keys only (the v2 tables can't store anything
 * else), so whatever is discarded is listed in `dropped` instead of failing verify.
 * Values are coerced to exactly the shape readCourse returns.
 */
class Normalizer {
	dropped: string[] = [];

	/** Report keys of `o` not in `known`. */
	extra(o: Obj, known: readonly string[], path: string): void {
		for (const k of Object.keys(o)) if (!known.includes(k)) this.dropped.push(join(path, k));
	}

	/** Required text column: missing -> default (a fill, not a drop). */
	str(o: Obj, key: string, path: string, def = ''): string {
		const v = o[key];
		if (typeof v === 'string') return v;
		if (typeof v === 'number' || typeof v === 'boolean') return String(v);
		if (!absent(v)) this.dropped.push(join(path, key));
		return def;
	}

	/** Optional text column: copied only when a string (as the legacy normalizer did). */
	optStr(o: Obj, key: string, target: Obj, path: string): void {
		const v = o[key];
		if (typeof v === 'string') target[key] = v;
		else if (!absent(v)) this.dropped.push(join(path, key));
	}

	/** Optional JSON column, kept whole when it passes `ok`. */
	optJson(o: Obj, key: string, target: Obj, path: string, ok: (v: unknown) => boolean): void {
		const v = o[key];
		if (absent(v)) return;
		if (ok(v)) target[key] = v;
		else this.dropped.push(join(path, key));
	}

	/** Ids stay as given; anything non-string is left for the id check to reject loudly. */
	id(o: Obj): string {
		const v = o.id;
		return (typeof v === 'number' ? String(v) : v) as string;
	}

	/** Array of objects; missing -> []; non-object items are dropped. */
	list<T>(v: unknown, path: string, fn: (o: Obj, path: string) => T): T[] {
		if (absent(v)) return [];
		if (!Array.isArray(v)) {
			this.dropped.push(path);
			return [];
		}
		const out: T[] = [];
		v.forEach((item, i) => {
			const p = `${path}[${i}]`;
			if (isObj(item)) out.push(fn(item, p));
			else this.dropped.push(p);
		});
		return out;
	}

	subtopic = (s: Obj, path: string): Subtopic => {
		this.extra(s, ['id', 'title', 'done'], path);
		return { id: this.id(s), title: this.str(s, 'title', path), done: !!s.done };
	};

	topic = (t: Obj, path: string): Topic => {
		this.extra(t, ['id', 'title', 'done', 'expanded', 'subtopics'], path);
		return {
			id: this.id(t),
			title: this.str(t, 'title', path),
			done: !!t.done,
			expanded: !!t.expanded,
			subtopics: this.list(t.subtopics, join(path, 'subtopics'), this.subtopic)
		};
	};

	file = (f: Obj, path: string): AssignmentFile => {
		this.extra(f, ['id', 'name', 'language', 'content'], path);
		return {
			id: this.id(f),
			name: this.str(f, 'name', path),
			language: this.str(f, 'language', path, 'text'),
			content: this.str(f, 'content', path)
		};
	};

	/** Legacy `migrateAssignment`, plus key whitelisting. */
	assignment = (a: Obj, path: string): Assignment => {
		const type = this.str(a, 'type', path, 'in-class') as Assignment['type'];
		if (Array.isArray(a.files)) {
			this.extra(a, ['id', 'type', 'title', 'files', 'expanded'], path);
			return {
				id: this.id(a),
				type,
				title: this.str(a, 'title', path),
				files: this.list(a.files, join(path, 'files'), this.file),
				expanded: !!a.expanded
			};
		}
		this.extra(a, ['id', 'type', 'title', 'files', 'expanded', 'spec', 'code', 'language'], path);
		if (!absent(a.files)) this.dropped.push(join(path, 'files'));

		const files: AssignmentFile[] = [];
		const slugOf = (fallback: string) =>
			typeof a.title === 'string' && a.title
				? a.title
						.toLowerCase()
						.replace(/[^a-z0-9]+/g, '_')
						.replace(/^_|_$/g, '')
				: fallback;
		if (typeof a.spec === 'string' && a.spec) {
			files.push({
				id: uid(),
				name: `${slugOf('readme')}.md`,
				language: 'markdown',
				content: a.spec
			});
		}
		if (typeof a.code === 'string' && a.code) {
			const lang = typeof a.language === 'string' ? a.language : 'python';
			files.push({
				id: uid(),
				name: `${slugOf('assignment')}.${langExt(lang)}`,
				language: lang,
				content: a.code
			});
		}
		return {
			id: this.id(a),
			type,
			title: this.str(a, 'title', path),
			files,
			expanded: !!(a.expanded ?? true)
		};
	};

	activity = (a: Obj, path: string): Activity => {
		this.extra(a, ['id', 'title', 'type', 'duration', 'notes'], path);
		const out: Activity = {
			id: this.id(a),
			title: this.str(a, 'title', path),
			type: this.str(a, 'type', path)
		};
		this.optStr(a, 'duration', out as unknown as Obj, path);
		this.optStr(a, 'notes', out as unknown as Obj, path);
		return out;
	};

	itineraryItem = (i: Obj, path: string): ItineraryItem => {
		this.extra(i, ['id', 'duration', 'label'], path);
		return {
			id: this.id(i),
			duration: this.str(i, 'duration', path),
			label: this.str(i, 'label', path)
		};
	};

	/** Question bodies are stored whole as JSON, so extra keys survive and are not dropped. */
	question = (q: Obj, path: string): QuizQuestion =>
		({ ...q, id: this.id(q), type: this.str(q, 'type', path) }) as unknown as QuizQuestion;

	quiz = (q: Obj, path: string): Quiz => {
		this.extra(q, ['id', 'title', 'questions', 'link', 'resourceName', 'expanded'], path);
		const out: Quiz = {
			id: this.id(q),
			title: this.str(q, 'title', path),
			questions: this.list(q.questions, join(path, 'questions'), this.question),
			expanded: !!q.expanded
		};
		this.optStr(q, 'link', out as unknown as Obj, path);
		this.optStr(q, 'resourceName', out as unknown as Obj, path);
		return out;
	};

	day = (d: Obj, path: string): Day => {
		this.extra(
			d,
			[
				'id',
				'title',
				'topics',
				'assignments',
				'itinerary',
				'learningObjectives',
				'activities',
				'differentiation',
				'multilingualSupport',
				'slideLink',
				'slideResourceName',
				'quizzes'
			],
			path
		);
		const day: Day = {
			id: this.id(d),
			title: this.str(d, 'title', path),
			topics: this.list(d.topics, join(path, 'topics'), this.topic),
			assignments: this.list(d.assignments, join(path, 'assignments'), this.assignment)
		};
		const o = day as unknown as Obj;
		const isObjLike = (v: unknown) => !!v && typeof v === 'object';
		if (Array.isArray(d.itinerary))
			day.itinerary = this.list(d.itinerary, join(path, 'itinerary'), this.itineraryItem);
		else if (!absent(d.itinerary)) this.dropped.push(join(path, 'itinerary'));
		this.optJson(d, 'learningObjectives', o, path, Array.isArray);
		if (Array.isArray(d.activities))
			day.activities = this.list(d.activities, join(path, 'activities'), this.activity);
		else if (!absent(d.activities)) this.dropped.push(join(path, 'activities'));
		this.optJson(d, 'differentiation', o, path, isObjLike);
		this.optJson(d, 'multilingualSupport', o, path, isObjLike);
		this.optStr(d, 'slideLink', o, path);
		this.optStr(d, 'slideResourceName', o, path);
		if (Array.isArray(d.quizzes))
			day.quizzes = this.list(d.quizzes, join(path, 'quizzes'), this.quiz);
		else if (!absent(d.quizzes)) this.dropped.push(join(path, 'quizzes'));
		return day;
	};

	/** Legacy `migrateWeek`: a week without `days` becomes one day holding its topics/assignments. */
	week = (w: Obj, path: string): Week => {
		if (Array.isArray(w.days)) {
			this.extra(
				w,
				[
					'id',
					'title',
					'days',
					'enduringUnderstandings',
					'essentialQuestions',
					'performanceTasks',
					'otherEvidence',
					'multilingualSupport'
				],
				path
			);
			const week: Week = {
				id: this.id(w),
				title: this.str(w, 'title', path),
				days: this.list(w.days, join(path, 'days'), this.day)
			};
			const o = week as unknown as Obj;
			this.optJson(w, 'enduringUnderstandings', o, path, Array.isArray);
			this.optJson(w, 'essentialQuestions', o, path, Array.isArray);
			this.optStr(w, 'performanceTasks', o, path);
			this.optStr(w, 'otherEvidence', o, path);
			this.optJson(w, 'multilingualSupport', o, path, (v) => !!v && typeof v === 'object');
			return week;
		}
		this.extra(w, ['id', 'title', 'days', 'topics', 'assignments'], path);
		if (!absent(w.days)) this.dropped.push(join(path, 'days'));
		const day: Day = {
			id: uid(),
			title: '',
			topics: this.list(w.topics, join(path, 'topics'), this.topic),
			assignments: this.list(w.assignments, join(path, 'assignments'), this.assignment)
		};
		return { id: this.id(w), title: this.str(w, 'title', path), days: [day] };
	};

	holiday = (h: Obj, path: string): Holiday => {
		this.extra(h, ['id', 'startDate', 'endDate', 'label'], path);
		const out: Holiday = {
			id: this.id(h),
			startDate: this.str(h, 'startDate', path),
			label: this.str(h, 'label', path)
		};
		this.optStr(h, 'endDate', out as unknown as Obj, path);
		return out;
	};

	bankTopic = (b: Obj, path: string): BankTopic => {
		this.extra(b, ['id', 'title'], path);
		return { id: this.id(b), title: this.str(b, 'title', path) };
	};

	/** Bank arrays default to [] (as the legacy getCourse did). */
	bank(c: Obj, key: string): unknown[] {
		const v = c[key];
		if (Array.isArray(v)) return v;
		if (!absent(v)) this.dropped.push(key);
		return [];
	}

	course(c: Obj): Course {
		this.extra(
			c,
			[
				'name',
				'code',
				'weeksCount',
				'weeks',
				'topicBank',
				'enduringUnderstandingBank',
				'essentialQuestionBank',
				'startDate',
				'meetingDays',
				'holidays'
			],
			''
		);
		const weeks = this.list(c.weeks, 'weeks', this.week);
		let weeksCount = weeks.length;
		if (typeof c.weeksCount === 'number' && Number.isFinite(c.weeksCount))
			weeksCount = c.weeksCount;
		else if (!absent(c.weeksCount)) this.dropped.push('weeksCount');
		const course: Course = {
			name: this.str(c, 'name', ''),
			code: this.str(c, 'code', ''),
			weeksCount,
			weeks,
			topicBank: this.list(c.topicBank, 'topicBank', this.bankTopic),
			enduringUnderstandingBank: this.bank(c, 'enduringUnderstandingBank') as string[],
			essentialQuestionBank: this.bank(c, 'essentialQuestionBank') as string[]
		};
		const o = course as unknown as Obj;
		this.optStr(c, 'startDate', o, '');
		this.optJson(c, 'meetingDays', o, '', Array.isArray);
		if (Array.isArray(c.holidays))
			course.holidays = this.list(c.holidays, 'holidays', this.holiday);
		else if (!absent(c.holidays)) this.dropped.push('holidays');
		return course;
	}
}

/**
 * Legacy blob -> Course in exactly the shape the v2 read path returns. `dropped` lists
 * discarded keys/values by path; filled defaults for missing required fields are not drops.
 */
export function normalizeLegacyCourse(raw: unknown): { course: Course; dropped: string[] } {
	// Plain JSON copy: no aliasing with the input, no undefined values.
	const plain = JSON.parse(JSON.stringify(raw ?? null)) as unknown;
	if (!isObj(plain)) throw new Error('Legacy course blob is not an object');
	const n = new Normalizer();
	const course = n.course(plain);
	return { course, dropped: n.dropped };
}

function diff(a: unknown, b: unknown, path: string, out: string[]): void {
	if (absent(a) && absent(b)) return;
	if (absent(a) || absent(b)) {
		out.push(path);
		return;
	}
	if (Array.isArray(a) || Array.isArray(b)) {
		if (!Array.isArray(a) || !Array.isArray(b)) {
			out.push(path);
			return;
		}
		if (a.length !== b.length) out.push(path);
		for (let i = 0; i < Math.min(a.length, b.length); i++) diff(a[i], b[i], `${path}[${i}]`, out);
		return;
	}
	if (typeof a === 'object' || typeof b === 'object') {
		if (typeof a !== 'object' || typeof b !== 'object') {
			out.push(path);
			return;
		}
		const ao = a as Obj;
		const bo = b as Obj;
		for (const k of new Set([...Object.keys(ao), ...Object.keys(bo)]))
			diff(ao[k], bo[k], join(path, k), out);
		return;
	}
	if (a !== b && !(Number.isNaN(a) && Number.isNaN(b))) out.push(path);
}

/** Differing paths; key order ignored; null ≡ undefined ≡ absent; `[]`/`''`/`0`/`false` are values. */
export function compareCourses(a: Course, b: Course): string[] {
	const out: string[] = [];
	diff(a, b, '', out);
	return out;
}

/** Every v2 table's ids, by walking the course exactly as writeCourse flattens it. */
function idsByTable(course: Course): Record<string, Array<{ id: unknown; path: string }>> {
	const t: Record<string, Array<{ id: unknown; path: string }>> = {
		holidays: [],
		topic_bank: [],
		weeks: [],
		days: [],
		topics: [],
		subtopics: [],
		activities: [],
		itinerary_items: [],
		quizzes: [],
		questions: [],
		assignments: [],
		assignment_files: []
	};
	(course.holidays ?? []).forEach((h, i) => t.holidays.push({ id: h.id, path: `holidays[${i}]` }));
	course.topicBank.forEach((b, i) => t.topic_bank.push({ id: b.id, path: `topicBank[${i}]` }));
	course.weeks.forEach((w, wi) => {
		const wp = `weeks[${wi}]`;
		t.weeks.push({ id: w.id, path: wp });
		w.days.forEach((d, di) => {
			const dp = `${wp}.days[${di}]`;
			t.days.push({ id: d.id, path: dp });
			d.topics.forEach((x, i) => {
				t.topics.push({ id: x.id, path: `${dp}.topics[${i}]` });
				x.subtopics.forEach((s, j) =>
					t.subtopics.push({ id: s.id, path: `${dp}.topics[${i}].subtopics[${j}]` })
				);
			});
			(d.activities ?? []).forEach((x, i) =>
				t.activities.push({ id: x.id, path: `${dp}.activities[${i}]` })
			);
			(d.itinerary ?? []).forEach((x, i) =>
				t.itinerary_items.push({ id: x.id, path: `${dp}.itinerary[${i}]` })
			);
			(d.quizzes ?? []).forEach((q, i) => {
				t.quizzes.push({ id: q.id, path: `${dp}.quizzes[${i}]` });
				q.questions.forEach((x, j) =>
					t.questions.push({ id: x.id, path: `${dp}.quizzes[${i}].questions[${j}]` })
				);
			});
			d.assignments.forEach((a, i) => {
				t.assignments.push({ id: a.id, path: `${dp}.assignments[${i}]` });
				a.files.forEach((f, j) =>
					t.assignment_files.push({ id: f.id, path: `${dp}.assignments[${i}].files[${j}]` })
				);
			});
		});
	});
	return t;
}

/**
 * Throws if any table would get a missing or duplicate id (writeCourse would silently merge).
 * `context` starts the message, e.g. "Cannot migrate course".
 */
export function checkIds(course: Course, context = 'Cannot migrate course'): void {
	const problems: string[] = [];
	for (const [table, entries] of Object.entries(idsByTable(course))) {
		const missing = entries.filter((e) => typeof e.id !== 'string').map((e) => e.path);
		if (missing.length) problems.push(`missing ids in ${table}: ${missing.join(', ')}`);
		const seen = new Set<string>();
		const dups = new Set<string>();
		for (const e of entries) {
			if (typeof e.id !== 'string') continue;
			if (seen.has(e.id)) dups.add(e.id);
			seen.add(e.id);
		}
		if (dups.size) problems.push(`duplicate ids in ${table}: ${[...dups].join(', ')}`);
	}
	if (problems.length) throw new Error(`${context}: ${problems.join('; ')}`);
}

const userVersion = (db: Db) =>
	(db.prepare('PRAGMA user_version').get() as { user_version: number }).user_version;

const hasCourseData = (db: Db) =>
	!!db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'course_data'").get();

/** A v2 file must not still hold the v1 blob: that means a half-done or hand-edited file. */
function assertNoLegacyTable(db: Db, label: string): void {
	if (hasCourseData(db))
		throw new Error(
			`Course database ${label} is marked v${userVersion(db)} but still has a v1 course_data ` +
				`table; refusing to open it. Restore it from its .v1.bak or remove the course_data table.`
		);
}

const COUNTED = [
	'course',
	'holidays',
	'topic_bank',
	'weeks',
	'days',
	'topics',
	'subtopics',
	'activities',
	'itinerary_items',
	'quizzes',
	'questions',
	'assignments',
	'assignment_files',
	'concept_edges',
	'concept_node_positions',
	'prerequisites'
];

const SIDE_KEYS = ['course', 'prerequisites', 'concept_edges', 'concept_node_positions'];

/** Parse a side-key JSON value; unparseable -> reported and treated as absent. */
function parseSide(raw: string | undefined, key: string, dropped: string[]): unknown {
	if (raw === undefined) return undefined;
	try {
		return JSON.parse(raw);
	} catch {
		console.warn(`Dropping ${key}: value is not valid JSON`);
		dropped.push(`${key} (invalid JSON)`);
		return undefined;
	}
}

/**
 * Convert a v1 (`course_data` blob) DB to the v2 tables in one transaction, verifying the
 * result against the normalized blob before committing. On any failure nothing changes.
 */
export function migrateV1ToV2(db: Db): MigrationResult {
	if (userVersion(db) >= SCHEMA_VERSION) {
		assertNoLegacyTable(db, '(open handle)');
		return { migrated: false, counts: {}, dropped: [] };
	}

	const hasLegacy = hasCourseData(db);
	const legacy = new Map<string, string>();
	if (hasLegacy)
		for (const r of db.prepare('SELECT key, value FROM course_data').all() as Array<{
			key: string;
			value: string;
		}>)
			legacy.set(r.key, r.value);

	const dropped: string[] = [];
	for (const k of legacy.keys()) if (!SIDE_KEYS.includes(k)) dropped.push(`course_data.${k}`);

	// Normalize outside the transaction (pure); a bad blob throws before anything is touched.
	let course: Course | null = null;
	const rawCourse = legacy.get('course');
	if (rawCourse !== undefined) {
		let parsed: unknown;
		try {
			parsed = JSON.parse(rawCourse);
		} catch (e) {
			throw new Error(`Cannot migrate course: the 'course' blob is not valid JSON (${e})`);
		}
		const n = normalizeLegacyCourse(parsed);
		course = n.course;
		dropped.push(...n.dropped);
		checkIds(course);
	}
	const bank = new Set((course?.topicBank ?? []).map((b) => b.id));

	const prereqRaw = parseSide(legacy.get('prerequisites'), 'prerequisites', dropped);
	const prerequisites: string[] = [];
	if (Array.isArray(prereqRaw))
		prereqRaw.forEach((p, i) => {
			if (typeof p === 'string') prerequisites.push(p);
			else {
				console.warn(`Dropping prerequisites[${i}]: not a string`);
				dropped.push(`prerequisites[${i}]`);
			}
		});
	else if (!absent(prereqRaw)) dropped.push('prerequisites');

	const edgesRaw = parseSide(legacy.get('concept_edges'), 'concept_edges', dropped);
	const edges: Array<{ from: string; to: string }> = [];
	if (Array.isArray(edgesRaw))
		edgesRaw.forEach((e, i) => {
			if (isObj(e) && typeof e.from === 'string' && typeof e.to === 'string') {
				edges.push({ from: e.from, to: e.to });
				// the setter drops (and warns about) edges to topics not in the bank
				if (!bank.has(e.from) || !bank.has(e.to)) dropped.push(`concept_edges[${i}]`);
			} else {
				console.warn(`Dropping concept_edges[${i}]: malformed edge`);
				dropped.push(`concept_edges[${i}]`);
			}
		});
	else if (!absent(edgesRaw)) dropped.push('concept_edges');

	const posRaw = parseSide(legacy.get('concept_node_positions'), 'concept_node_positions', dropped);
	const positions: Record<string, { x: number; y: number }> = {};
	if (isObj(posRaw))
		for (const [topicId, p] of Object.entries(posRaw)) {
			const path = `concept_node_positions.${topicId}`;
			if (
				isObj(p) &&
				typeof p.x === 'number' &&
				typeof p.y === 'number' &&
				Number.isFinite(p.x) &&
				Number.isFinite(p.y)
			) {
				positions[topicId] = { x: p.x, y: p.y };
				if (!bank.has(topicId)) dropped.push(path);
			} else {
				console.warn(`Dropping ${path}: x/y are not finite numbers`);
				dropped.push(path);
			}
		}
	else if (!absent(posRaw)) dropped.push('concept_node_positions');

	const expectEdges = new Set(
		edges.filter((e) => bank.has(e.from) && bank.has(e.to)).map((e) => `${e.from}\u0000${e.to}`)
	).size;
	const expectPositions = Object.keys(positions).filter((id) => bank.has(id)).length;
	const expectPrereqs = new Set(prerequisites).size;

	const counts: Record<string, number> = {};
	// Pragma is a no-op inside a transaction, so it must come first.
	db.exec('PRAGMA foreign_keys = ON');
	db.transaction(() => {
		createTables(db);
		if (course) writeCourse(db, course);
		setPrerequisites(db, prerequisites);
		setConceptEdges(db, edges);
		setConceptNodePositions(db, positions);

		const read = readCourse(db);
		if (course) {
			if (!read) throw new Error('Migration verify failed: course row missing after write');
			const diffs = compareCourses(course, read);
			if (diffs.length)
				throw new Error(
					`Migration verify failed: ${diffs.length} difference(s): ${diffs.slice(0, 20).join(', ')}${diffs.length > 20 ? ', ...' : ''}`
				);
		} else if (read) throw new Error('Migration verify failed: unexpected course row');
		const sideDiffs: string[] = [];
		if (getPrerequisites(db).length !== expectPrereqs) sideDiffs.push('prerequisites');
		if (getConceptEdges(db).length !== expectEdges) sideDiffs.push('concept_edges');
		if (Object.keys(getConceptNodePositions(db)).length !== expectPositions)
			sideDiffs.push('concept_node_positions');
		if (sideDiffs.length)
			throw new Error(`Migration verify failed: side keys differ: ${sideDiffs.join(', ')}`);

		for (const t of COUNTED)
			counts[t] = (db.prepare(`SELECT COUNT(*) AS n FROM ${t}`).get() as { n: number }).n;

		db.exec('DROP TABLE IF EXISTS course_data');
		db.exec(`PRAGMA user_version = ${SCHEMA_VERSION}`);
	})();
	return { migrated: true, counts, dropped };
}

/**
 * Write `<dbPath>.v1.bak` unless one already exists. The copy goes to `<bak>.tmp` first
 * (a stale one from a crashed run is discarded), is size-checked, then published with
 * `linkSync`, which fails rather than overwrite, so a partial copy can never pose as the backup.
 */
function writeBackup(dbPath: string, bak: string): void {
	const tmp = `${bak}.tmp`;
	rmSync(tmp, { force: true });
	if (existsSync(bak)) return;
	if (!existsSync(dbPath) || statSync(dbPath).size === 0) return; // nothing to back up
	try {
		copyFileSync(dbPath, tmp);
		const want = statSync(dbPath).size;
		const got = statSync(tmp).size;
		if (got !== want) throw new Error(`backup copy is incomplete (${got} of ${want} bytes)`);
		try {
			linkSync(tmp, bak);
		} catch (e) {
			// No hard links on this filesystem: fall back to check-then-rename.
			if ((e as NodeJS.ErrnoException).code === 'EEXIST') throw e;
			if (existsSync(bak)) throw new Error(`backup ${bak} appeared during migration`);
			renameSync(tmp, bak);
		}
	} finally {
		rmSync(tmp, { force: true });
	}
}

/**
 * Migrate a course DB file in place if it is still v1, first backing it up to
 * `<dbPath>.v1.bak` (never overwriting an existing backup). The caller owns the handle
 * returned by `open` (it may be shared/cached), so it is not closed here.
 */
export function migrateFile(dbPath: string, open: (p: string) => Db): MigrationResult {
	const db = open(dbPath);
	if (userVersion(db) >= SCHEMA_VERSION) {
		assertNoLegacyTable(db, dbPath);
		return { migrated: false, counts: {}, dropped: [] };
	}
	const bak = `${dbPath}.v1.bak`;
	let result: MigrationResult;
	try {
		// Fold any WAL content into the main file so the copy is complete.
		try {
			db.exec('PRAGMA wal_checkpoint(TRUNCATE)');
		} catch {
			// not in WAL mode / not supported: nothing to fold
		}
		writeBackup(dbPath, bak);
		result = migrateV1ToV2(db);
	} catch (e) {
		const msg = e instanceof Error ? e.message : String(e);
		throw new Error(
			`Migrating course database ${dbPath} failed; it was left at v1 (backup: ${bak}): ${msg}`,
			{ cause: e }
		);
	}
	if (result.dropped.length)
		console.warn(
			`Migrated course database ${dbPath} to v2; ${result.dropped.length} value(s) could not be ` +
				`stored and were dropped (originals are in ${bak}): ${result.dropped.join(', ')}`
		);
	return result;
}
