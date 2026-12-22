import { json, error } from '@sveltejs/kit';
import { getConceptEdges, setConceptEdges } from '$lib/db.server.js';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = ({ params }) => {
	if (!/^[a-z0-9][a-z0-9_-]*$/.test(params.courseId)) throw error(404);
	return json(getConceptEdges(params.courseId));
};

export const PUT: RequestHandler = async ({ params, request }) => {
	if (!/^[a-z0-9][a-z0-9_-]*$/.test(params.courseId)) throw error(404);
	const edges = (await request.json()) as Array<{ from: string; to: string }>;
	setConceptEdges(params.courseId, edges);
	return json({ ok: true });
};
