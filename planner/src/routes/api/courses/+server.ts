import { json } from '@sveltejs/kit';
import { listCourses, saveCourse, generateCourseId } from '$lib/db.server.js';
import { makeWeek } from '$lib/utils.js';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = () => {
	return json(listCourses());
};

export const POST: RequestHandler = async ({ request }) => {
	const body = (await request.json()) as { name?: string; code?: string };
	const id = generateCourseId();
	saveCourse(id, {
		name: body.name ?? '',
		code: body.code ?? '',
		weeksCount: 15,
		weeks: Array.from({ length: 15 }, makeWeek),
		topicBank: []
	});
	return json({ id });
};
