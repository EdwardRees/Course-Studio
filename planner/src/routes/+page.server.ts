import { listCourses } from '$lib/db.server.js';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = () => {
	return { courses: listCourses() };
};
