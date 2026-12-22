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
import type { Db } from './types';
import { syncRows, deleteMissing } from './sync';

type Row = Record<string, unknown>;

const ALL = { where: '1=1', params: [] as unknown[] };

/** Column lists (non-id) per table; table and column names are code constants. */
const COLS = {
	course: [
		'name',
		'code',
		'weeks_count',
		'start_date',
		'meeting_days',
		'enduring_understanding_bank',
		'essential_question_bank',
		'has_holidays'
	],
	holidays: ['start_date', 'end_date', 'label', 'position'],
	topic_bank: ['title', 'position'],
	weeks: [
		'title',
		'position',
		'enduring_understandings',
		'essential_questions',
		'performance_tasks',
		'other_evidence',
		'multilingual_support'
	],
	days: [
		'week_id',
		'position',
		'title',
		'learning_objectives',
		'differentiation',
		'multilingual_support',
		'slide_link',
		'slide_resource_name',
		'has_itinerary',
		'has_activities',
		'has_quizzes'
	],
	topics: ['day_id', 'position', 'title', 'done', 'expanded'],
	subtopics: ['topic_id', 'position', 'title', 'done'],
	activities: ['day_id', 'position', 'title', 'type', 'duration', 'notes'],
	itinerary_items: ['day_id', 'position', 'duration', 'label'],
	quizzes: ['day_id', 'position', 'title', 'link', 'resource_name', 'expanded'],
	questions: ['quiz_id', 'position', 'type', 'data'],
	assignments: ['day_id', 'position', 'type', 'title', 'expanded'],
	assignment_files: ['assignment_id', 'position', 'name', 'language', 'content']
} as const;

type Table = keyof typeof COLS;

/** Upsert order (parents first). Deletes run in the reverse order. */
const TOP_DOWN: Table[] = [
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
	'assignment_files'
];

/** Deterministic JSON (sorted object keys) so key order never causes a spurious write. */
function stableStringify(v: unknown): string {
	return JSON.stringify(v, (_k, val) =>
		val && typeof val === 'object' && !Array.isArray(val)
			? Object.fromEntries(
					Object.keys(val)
						.sort()
						.map((k) => [k, val[k]])
				)
			: val
	);
}

/** JSON column value: undefined (absent) -> NULL. */
const json = (v: unknown): string | null => (v === undefined ? null : stableStringify(v));
/** Optional scalar: undefined -> NULL. */
const opt = (v: unknown): unknown => (v === undefined ? null : v);
const bool = (v: unknown): number => (v ? 1 : 0);

function flatten(course: Course): Record<Table, Row[]> {
	const rows = Object.fromEntries(TOP_DOWN.map((t) => [t, [] as Row[]])) as Record<Table, Row[]>;

	rows.course.push({
		id: 1,
		name: course.name,
		code: course.code,
		weeks_count: course.weeksCount,
		start_date: opt(course.startDate),
		meeting_days: json(course.meetingDays),
		enduring_understanding_bank: json(course.enduringUnderstandingBank),
		essential_question_bank: json(course.essentialQuestionBank),
		has_holidays: bool(course.holidays !== undefined)
	});
	(course.holidays ?? []).forEach((h, position) =>
		rows.holidays.push({
			id: h.id,
			start_date: h.startDate,
			end_date: opt(h.endDate),
			label: h.label,
			position
		})
	);
	course.topicBank.forEach((b, position) =>
		rows.topic_bank.push({ id: b.id, title: b.title, position })
	);

	course.weeks.forEach((w, position) => {
		rows.weeks.push({
			id: w.id,
			title: w.title,
			position,
			enduring_understandings: json(w.enduringUnderstandings),
			essential_questions: json(w.essentialQuestions),
			performance_tasks: opt(w.performanceTasks),
			other_evidence: opt(w.otherEvidence),
			multilingual_support: json(w.multilingualSupport)
		});
		w.days.forEach((d, position) => {
			rows.days.push({
				id: d.id,
				week_id: w.id,
				position,
				title: d.title,
				learning_objectives: json(d.learningObjectives),
				differentiation: json(d.differentiation),
				multilingual_support: json(d.multilingualSupport),
				slide_link: opt(d.slideLink),
				slide_resource_name: opt(d.slideResourceName),
				has_itinerary: bool(d.itinerary !== undefined),
				has_activities: bool(d.activities !== undefined),
				has_quizzes: bool(d.quizzes !== undefined)
			});
			d.topics.forEach((t, position) => {
				rows.topics.push({
					id: t.id,
					day_id: d.id,
					position,
					title: t.title,
					done: bool(t.done),
					expanded: bool(t.expanded)
				});
				t.subtopics.forEach((s, position) =>
					rows.subtopics.push({
						id: s.id,
						topic_id: t.id,
						position,
						title: s.title,
						done: bool(s.done)
					})
				);
			});
			(d.activities ?? []).forEach((a, position) =>
				rows.activities.push({
					id: a.id,
					day_id: d.id,
					position,
					title: a.title,
					type: a.type,
					duration: opt(a.duration),
					notes: opt(a.notes)
				})
			);
			(d.itinerary ?? []).forEach((i, position) =>
				rows.itinerary_items.push({
					id: i.id,
					day_id: d.id,
					position,
					duration: i.duration,
					label: i.label
				})
			);
			(d.quizzes ?? []).forEach((q, position) => {
				rows.quizzes.push({
					id: q.id,
					day_id: d.id,
					position,
					title: q.title,
					link: opt(q.link),
					resource_name: opt(q.resourceName),
					expanded: bool(q.expanded)
				});
				q.questions.forEach((qq, position) => {
					const { id, type, ...data } = qq;
					rows.questions.push({ id, quiz_id: q.id, position, type, data: stableStringify(data) });
				});
			});
			d.assignments.forEach((a, position) => {
				rows.assignments.push({
					id: a.id,
					day_id: d.id,
					position,
					type: a.type,
					title: a.title,
					expanded: bool(a.expanded)
				});
				a.files.forEach((f, position) =>
					rows.assignment_files.push({
						id: f.id,
						assignment_id: a.id,
						position,
						name: f.name,
						language: f.language,
						content: f.content
					})
				);
			});
		});
	});
	return rows;
}

/**
 * Diff-save the course: one transaction; all upserts top-down (so a child moved to a
 * new parent is re-parented before any cascade), then deletes of missing rows bottom-up.
 * Unchanged rows are not written.
 */
export function writeCourse(db: Db, course: Course): void {
	const rows = flatten(course);
	db.transaction(() => {
		for (const t of TOP_DOWN) syncRows(db, t, [...COLS[t]], ALL, rows[t]);
		for (const t of [...TOP_DOWN].reverse()) {
			if (t === 'course') continue;
			deleteMissing(
				db,
				t,
				ALL,
				rows[t].map((r) => r.id as string)
			);
		}
	})();
}

/** Group rows (already ordered by position) by a parent key. */
function groupBy(rows: Row[], key: string): Map<unknown, Row[]> {
	const m = new Map<unknown, Row[]>();
	for (const r of rows) {
		const list = m.get(r[key]);
		if (list) list.push(r);
		else m.set(r[key], [r]);
	}
	return m;
}

/** Set `obj[key]` only when the column is non-null (absent optionals stay absent). */
function setOpt(obj: Record<string, unknown>, key: string, v: unknown, parse = false): void {
	if (v === null || v === undefined) return;
	obj[key] = parse ? JSON.parse(v as string) : v;
}

export function readCourse(db: Db): Course | null {
	const c = db.prepare('SELECT * FROM course WHERE id = 1').get() as Row | undefined;
	if (!c) return null;
	const all = (t: Table) =>
		db.prepare(`SELECT * FROM ${t} ORDER BY position, rowid`).all() as Row[];

	const subtopics = groupBy(all('subtopics'), 'topic_id');
	const topics = groupBy(all('topics'), 'day_id');
	const activities = groupBy(all('activities'), 'day_id');
	const itinerary = groupBy(all('itinerary_items'), 'day_id');
	const questions = groupBy(all('questions'), 'quiz_id');
	const quizzes = groupBy(all('quizzes'), 'day_id');
	const files = groupBy(all('assignment_files'), 'assignment_id');
	const assignments = groupBy(all('assignments'), 'day_id');
	const days = groupBy(all('days'), 'week_id');

	const readDay = (r: Row): Day => {
		const id = r.id as string;
		const day: Day = {
			id,
			title: r.title as string,
			topics: (topics.get(id) ?? []).map(
				(t): Topic => ({
					id: t.id as string,
					title: t.title as string,
					done: !!t.done,
					expanded: !!t.expanded,
					subtopics: (subtopics.get(t.id) ?? []).map(
						(s): Subtopic => ({ id: s.id as string, title: s.title as string, done: !!s.done })
					)
				})
			),
			assignments: (assignments.get(id) ?? []).map(
				(a): Assignment => ({
					id: a.id as string,
					type: a.type as Assignment['type'],
					title: a.title as string,
					files: (files.get(a.id) ?? []).map(
						(f): AssignmentFile => ({
							id: f.id as string,
							name: f.name as string,
							language: f.language as string,
							content: f.content as string
						})
					),
					expanded: !!a.expanded
				})
			)
		};
		const o = day as unknown as Record<string, unknown>;
		if (r.has_itinerary)
			day.itinerary = (itinerary.get(id) ?? []).map(
				(i): ItineraryItem => ({
					id: i.id as string,
					duration: i.duration as string,
					label: i.label as string
				})
			);
		setOpt(o, 'learningObjectives', r.learning_objectives, true);
		if (r.has_activities)
			day.activities = (activities.get(id) ?? []).map((a): Activity => {
				const act: Activity = {
					id: a.id as string,
					title: a.title as string,
					type: a.type as string
				};
				setOpt(act as unknown as Record<string, unknown>, 'duration', a.duration);
				setOpt(act as unknown as Record<string, unknown>, 'notes', a.notes);
				return act;
			});
		setOpt(o, 'differentiation', r.differentiation, true);
		setOpt(o, 'multilingualSupport', r.multilingual_support, true);
		setOpt(o, 'slideLink', r.slide_link);
		setOpt(o, 'slideResourceName', r.slide_resource_name);
		if (r.has_quizzes)
			day.quizzes = (quizzes.get(id) ?? []).map((q): Quiz => {
				const quiz: Quiz = {
					id: q.id as string,
					title: q.title as string,
					questions: (questions.get(q.id) ?? []).map(
						(qq) =>
							({
								...JSON.parse(qq.data as string),
								id: qq.id,
								type: qq.type
							}) as QuizQuestion
					),
					expanded: !!q.expanded
				};
				setOpt(quiz as unknown as Record<string, unknown>, 'link', q.link);
				setOpt(quiz as unknown as Record<string, unknown>, 'resourceName', q.resource_name);
				return quiz;
			});
		return day;
	};

	const weeks = all('weeks').map((w): Week => {
		const week: Week = {
			id: w.id as string,
			title: w.title as string,
			days: (days.get(w.id) ?? []).map(readDay)
		};
		const o = week as unknown as Record<string, unknown>;
		setOpt(o, 'enduringUnderstandings', w.enduring_understandings, true);
		setOpt(o, 'essentialQuestions', w.essential_questions, true);
		setOpt(o, 'performanceTasks', w.performance_tasks);
		setOpt(o, 'otherEvidence', w.other_evidence);
		setOpt(o, 'multilingualSupport', w.multilingual_support, true);
		return week;
	});

	const course: Course = {
		name: c.name as string,
		code: c.code as string,
		weeksCount: c.weeks_count as number,
		weeks,
		topicBank: all('topic_bank').map(
			(b): BankTopic => ({ id: b.id as string, title: b.title as string })
		)
	};
	const o = course as unknown as Record<string, unknown>;
	setOpt(o, 'enduringUnderstandingBank', c.enduring_understanding_bank, true);
	setOpt(o, 'essentialQuestionBank', c.essential_question_bank, true);
	setOpt(o, 'startDate', c.start_date);
	setOpt(o, 'meetingDays', c.meeting_days, true);
	if (c.has_holidays)
		course.holidays = all('holidays').map((h): Holiday => {
			const hol: Holiday = {
				id: h.id as string,
				startDate: h.start_date as string,
				label: h.label as string
			};
			setOpt(hol as unknown as Record<string, unknown>, 'endDate', h.end_date);
			return hol;
		});
	return course;
}
