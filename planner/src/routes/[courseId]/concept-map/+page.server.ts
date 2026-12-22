import { getCourse, getConceptEdges, getConceptNodePositions } from '$lib/db.server.js';
import { error } from '@sveltejs/kit';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = ({ params }) => {
	const { courseId } = params;
	if (!/^[a-z0-9][a-z0-9_-]*$/.test(courseId)) throw error(404, 'Course not found');
	const course = getCourse(courseId);
	if (!course) throw error(404, 'Course not found');
	return {
		course,
		courseId,
		conceptEdges: getConceptEdges(courseId),
		conceptNodePositions: getConceptNodePositions(courseId)
	};
};
