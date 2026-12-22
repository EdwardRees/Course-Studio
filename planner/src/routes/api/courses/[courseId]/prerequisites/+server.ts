import { json, error } from '@sveltejs/kit';
import { getPrerequisites, setPrerequisites, listCourses } from '$lib/db.server.js';
import type { RequestHandler } from './$types';

function acyclic(allPrereqs: Record<string, string[]>): boolean {
	const ids = Object.keys(allPrereqs);
	const inDegree: Record<string, number> = {};
	const dependents: Record<string, string[]> = {};
	for (const id of ids) {
		inDegree[id] = 0;
		dependents[id] = [];
	}
	for (const [id, prereqs] of Object.entries(allPrereqs)) {
		for (const p of prereqs) {
			if (!(p in inDegree)) continue;
			inDegree[id]++;
			dependents[p].push(id);
		}
	}
	const queue = ids.filter((id) => inDegree[id] === 0);
	let count = 0;
	while (queue.length) {
		const cur = queue.shift()!;
		count++;
		for (const dep of dependents[cur]) {
			inDegree[dep]--;
			if (inDegree[dep] === 0) queue.push(dep);
		}
	}
	return count === ids.length;
}

export const GET: RequestHandler = ({ params }) => {
	return json(getPrerequisites(params.courseId));
};

export const PUT: RequestHandler = async ({ params, request }) => {
	const body = (await request.json()) as { prerequisites: string[] };
	const courseId = params.courseId;
	const courses = listCourses();
	const allPrereqs: Record<string, string[]> = {};
	for (const c of courses) allPrereqs[c.id] = c.prerequisites ?? [];
	allPrereqs[courseId] = body.prerequisites;

	if (!acyclic(allPrereqs)) {
		error(422, 'Prerequisites would create a cycle');
	}

	setPrerequisites(courseId, body.prerequisites);
	return json({ ok: true });
};
