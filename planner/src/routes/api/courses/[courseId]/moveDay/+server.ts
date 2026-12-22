import { json } from '@sveltejs/kit';
import { getCourse, saveCourse, COURSES_DIR } from '$lib/db.server.js';
import { existsSync, renameSync, mkdirSync } from 'fs';
import { join } from 'path';
import type { RequestHandler } from './$types';

function slide(courseId: string, w: number, d: number) {
	return join(COURSES_DIR, courseId, 'slides', `week-${w}-day-${d}.html`);
}

function mv(src: string, dst: string) {
	if (existsSync(src)) renameSync(src, dst);
}

export const POST: RequestHandler = async ({ params, request }) => {
	const { fromWeekIdx, fromDayIdx, toWeekIdx, toPosition } = (await request.json()) as {
		fromWeekIdx: number;
		fromDayIdx: number;
		toWeekIdx: number;
		toPosition: number;
	};

	const course = getCourse(params.courseId);
	if (!course) return json({ error: 'Not found' }, { status: 404 });

	const srcWeek = course.weeks[fromWeekIdx];
	const dstWeek = course.weeks[toWeekIdx];
	if (!srcWeek || !dstWeek) return json({ error: 'Invalid week' }, { status: 400 });
	if (fromDayIdx < 0 || fromDayIdx >= srcWeek.days.length)
		return json({ error: 'Invalid day' }, { status: 400 });
	if (fromWeekIdx === toWeekIdx && fromDayIdx === toPosition)
		return json(course); // no-op

	const slidesDir = join(COURSES_DIR, params.courseId, 'slides');
	if (!existsSync(slidesDir)) mkdirSync(slidesDir, { recursive: true });
	const temp = join(slidesDir, '_move.html');

	// Save moving day's slide to temp
	mv(slide(params.courseId, fromWeekIdx, fromDayIdx), temp);

	if (fromWeekIdx === toWeekIdx) {
		if (toPosition < fromDayIdx) {
			// Shift [toPosition..fromDayIdx-1] up by 1 (high to low to avoid collisions)
			for (let d = fromDayIdx - 1; d >= toPosition; d--)
				mv(slide(params.courseId, fromWeekIdx, d), slide(params.courseId, fromWeekIdx, d + 1));
		} else {
			// Shift [fromDayIdx+1..toPosition] down by 1 (low to high)
			for (let d = fromDayIdx + 1; d <= toPosition; d++)
				mv(slide(params.courseId, fromWeekIdx, d), slide(params.courseId, fromWeekIdx, d - 1));
		}
	} else {
		const srcCount = srcWeek.days.length;
		const dstCount = dstWeek.days.length;
		// Close gap in source week (shift down, low to high)
		for (let d = fromDayIdx + 1; d < srcCount; d++)
			mv(slide(params.courseId, fromWeekIdx, d), slide(params.courseId, fromWeekIdx, d - 1));
		// Make room in destination week (shift up, high to low)
		for (let d = dstCount - 1; d >= toPosition; d--)
			mv(slide(params.courseId, toWeekIdx, d), slide(params.courseId, toWeekIdx, d + 1));
	}

	// Place moved slide at destination
	mv(temp, slide(params.courseId, toWeekIdx, toPosition));

	// Update JSON
	const [day] = srcWeek.days.splice(fromDayIdx, 1);
	dstWeek.days.splice(toPosition, 0, day);
	saveCourse(params.courseId, course);

	return json(course);
};
