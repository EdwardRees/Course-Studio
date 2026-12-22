import { getCourse } from '$lib/db.server.js';
import { makeWeek } from '$lib/utils.js';
import { error } from '@sveltejs/kit';
import type { PageServerLoad } from './$types';
import type { Course } from '$lib/types.js';

function defaultCourse(): Course {
	return {
		name: '',
		code: '',
		weeksCount: 15,
		weeks: Array.from({ length: 15 }, makeWeek),
		topicBank: []
	};
}

export const load: PageServerLoad = ({ params }) => {
	const { courseId } = params;
	if (!/^[a-z0-9][a-z0-9_-]*$/.test(courseId)) throw error(404, 'Course not found');
	const course = getCourse(courseId) ?? defaultCourse();
	return { course, courseId };
};
