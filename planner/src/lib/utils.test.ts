import { describe, it, expect } from 'vitest';
import { getScheduleDates, formatShortDate, toISODate } from './utils.js';
import type { Course, Holiday, Week } from './types.js';

function makeWeek(id: string, dayCount: number): Week {
	return {
		id,
		title: '',
		days: Array.from({ length: dayCount }, (_, i) => ({
			id: `${id}-d${i}`,
			title: '',
			topics: [],
			assignments: []
		}))
	};
}

function makeCourse(overrides: Partial<Course> & { weeks?: Week[] } = {}): Course {
	const weeks = overrides.weeks ?? [makeWeek('w1', 3)];
	return {
		name: 'Test',
		code: 'TST 100',
		weeksCount: weeks.length,
		topicBank: [],
		...overrides,
		weeks
	};
}

describe('getScheduleDates', () => {
	it('returns all nulls when startDate is unset', () => {
		const course = makeCourse();
		expect(getScheduleDates(course)).toEqual([[null, null, null]]);
	});

	it('returns all nulls when meetingDays is unset or empty', () => {
		const course = makeCourse({ startDate: '2026-02-09', meetingDays: [] });
		expect(getScheduleDates(course)).toEqual([[null, null, null]]);
	});

	it('computes sequential Mon/Wed/Fri dates with no holidays', () => {
		// 2026-02-09 is a Monday
		const course = makeCourse({ startDate: '2026-02-09', meetingDays: [1, 3, 5] });
		const [[d1, d2, d3]] = getScheduleDates(course);
		expect(toISODate(d1!)).toBe('2026-02-09'); // Mon
		expect(toISODate(d2!)).toBe('2026-02-11'); // Wed
		expect(toISODate(d3!)).toBe('2026-02-13'); // Fri
	});

	it('skips a holiday that overlaps a meeting day, shifting subsequent dates forward', () => {
		const holidays: Holiday[] = [{ id: 'h1', startDate: '2026-02-11', label: 'No class' }];
		const course = makeCourse({ startDate: '2026-02-09', meetingDays: [1, 3, 5], holidays });
		const [[d1, d2, d3]] = getScheduleDates(course);
		expect(toISODate(d1!)).toBe('2026-02-09'); // Mon
		expect(toISODate(d2!)).toBe('2026-02-13'); // Fri (Wed 11th skipped)
		expect(toISODate(d3!)).toBe('2026-02-16'); // next Mon
	});

	it('ignores a holiday that does not overlap any meeting day', () => {
		const holidays: Holiday[] = [{ id: 'h1', startDate: '2026-02-10', label: 'Tuesday off' }];
		const course = makeCourse({ startDate: '2026-02-09', meetingDays: [1, 3, 5], holidays });
		const [[d1, d2, d3]] = getScheduleDates(course);
		expect(toISODate(d1!)).toBe('2026-02-09');
		expect(toISODate(d2!)).toBe('2026-02-11');
		expect(toISODate(d3!)).toBe('2026-02-13');
	});

	it('handles a multi-day holiday range', () => {
		const holidays: Holiday[] = [
			{ id: 'h1', startDate: '2026-02-11', endDate: '2026-02-13', label: 'Break' }
		];
		const course = makeCourse({ startDate: '2026-02-09', meetingDays: [1, 3, 5], holidays });
		const [[d1, d2, d3]] = getScheduleDates(course);
		expect(toISODate(d1!)).toBe('2026-02-09'); // Mon
		expect(toISODate(d2!)).toBe('2026-02-16'); // next Mon (Wed 11 + Fri 13 both in range)
		expect(toISODate(d3!)).toBe('2026-02-18'); // next Wed
	});

	it('maps dates across multiple weeks in flattened order', () => {
		const course = makeCourse({
			startDate: '2026-02-09',
			meetingDays: [1, 3, 5],
			weeks: [makeWeek('w1', 2), makeWeek('w2', 1)]
		});
		const dates = getScheduleDates(course);
		expect(toISODate(dates[0][0]!)).toBe('2026-02-09'); // Mon
		expect(toISODate(dates[0][1]!)).toBe('2026-02-11'); // Wed
		expect(toISODate(dates[1][0]!)).toBe('2026-02-13'); // Fri
	});
});

describe('toISODate', () => {
	it('formats a local date as yyyy-mm-dd', () => {
		expect(toISODate(new Date(2026, 1, 9))).toBe('2026-02-09');
	});
});

describe('formatShortDate', () => {
	it('formats a date as "Weekday, Mon D"', () => {
		expect(formatShortDate(new Date(2026, 1, 11))).toBe('Wed, Feb 11');
	});
});
