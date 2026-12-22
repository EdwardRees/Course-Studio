import type { Topic, Week, Day, Course, Holiday } from './types.js';

export function uid(): string {
	return Math.random().toString(36).slice(2, 10);
}

export function topicState(topic: Topic): 'done' | 'partial' | 'open' {
	const subs = topic.subtopics ?? [];
	if (subs.length === 0) return topic.done ? 'done' : 'open';
	const doneCount = subs.filter((s) => s.done).length;
	if (doneCount === 0 && !topic.done) return 'open';
	if (doneCount === subs.length || topic.done) return 'done';
	return 'partial';
}

export function weekProgress(week: Week): { done: number; total: number; ratio: number } {
	const topics = week.days.flatMap((d) => d.topics ?? []);
	if (topics.length === 0) return { done: 0, total: 0, ratio: 0 };
	const done = topics.filter((t) => topicState(t) === 'done').length;
	return { done, total: topics.length, ratio: done / topics.length };
}

export function makeDay(): Day {
	return { id: uid(), title: '', topics: [], assignments: [] };
}

export function makeWeek() {
	return { id: uid(), title: '', days: [makeDay(), makeDay()] };
}

export function langExt(language: string): string {
	const map: Record<string, string> = {
		markdown: 'md',
		python: 'py',
		java: 'java',
		javascript: 'js',
		typescript: 'ts',
		c: 'c',
		cpp: 'cpp',
		csharp: 'cs',
		go: 'go',
		rust: 'rs',
		ruby: 'rb',
		kotlin: 'kt',
		swift: 'swift',
		haskell: 'hs',
		racket: 'rkt',
		sql: 'sql',
		shell: 'sh',
		html: 'html',
		text: 'txt'
	};
	return map[language] ?? 'txt';
}

export function toISODate(d: Date): string {
	const y = d.getFullYear();
	const m = String(d.getMonth() + 1).padStart(2, '0');
	const day = String(d.getDate()).padStart(2, '0');
	return `${y}-${m}-${day}`;
}

const WEEKDAY_ABBR = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTH_ABBR = [
	'Jan',
	'Feb',
	'Mar',
	'Apr',
	'May',
	'Jun',
	'Jul',
	'Aug',
	'Sep',
	'Oct',
	'Nov',
	'Dec'
];

export function formatShortDate(d: Date): string {
	return `${WEEKDAY_ABBR[d.getDay()]}, ${MONTH_ABBR[d.getMonth()]} ${d.getDate()}`;
}

export function findHoliday(iso: string, holidays: Holiday[]): Holiday | undefined {
	return holidays.find((h) => iso >= h.startDate && iso <= (h.endDate ?? h.startDate));
}

function isHolidayDate(iso: string, holidays: Holiday[]): boolean {
	return !!findHoliday(iso, holidays);
}

export function getScheduleDates(course: Course): (Date | null)[][] {
	const dayCounts = course.weeks.map((w) => w.days.length);
	const result: (Date | null)[][] = dayCounts.map((n) => Array<Date | null>(n).fill(null));

	if (!course.startDate || !course.meetingDays || course.meetingDays.length === 0) {
		return result;
	}

	const totalDays = dayCounts.reduce((a, b) => a + b, 0);
	if (totalDays === 0) return result;

	const meetingSet = new Set(course.meetingDays);
	const holidays = course.holidays ?? [];

	const cursor = new Date(`${course.startDate}T00:00:00`);
	let filled = 0;
	let weekIdx = 0;
	let dayIdx = 0;
	let safety = 0;
	const maxIterations = totalDays * 30 + 3650;

	while (filled < totalDays && safety < maxIterations) {
		while (weekIdx < dayCounts.length && dayIdx >= dayCounts[weekIdx]) {
			weekIdx++;
			dayIdx = 0;
		}
		if (weekIdx >= dayCounts.length) break;

		const iso = toISODate(cursor);
		if (meetingSet.has(cursor.getDay()) && !isHolidayDate(iso, holidays)) {
			result[weekIdx][dayIdx] = new Date(cursor);
			dayIdx++;
			filled++;
		}
		cursor.setDate(cursor.getDate() + 1);
		safety++;
	}

	return result;
}
