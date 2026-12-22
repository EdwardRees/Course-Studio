import { json, error } from '@sveltejs/kit';
import { getConceptNodePositions, setConceptNodePositions } from '$lib/db.server.js';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = ({ params }) => {
	if (!/^[a-z0-9][a-z0-9_-]*$/.test(params.courseId)) throw error(404);
	return json(getConceptNodePositions(params.courseId));
};

export const PUT: RequestHandler = async ({ params, request }) => {
	if (!/^[a-z0-9][a-z0-9_-]*$/.test(params.courseId)) throw error(404);
	const positions = (await request.json()) as Record<string, { x: number; y: number }>;
	setConceptNodePositions(params.courseId, positions);
	return json({ ok: true });
};
