import { json, text } from '@sveltejs/kit';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'fs';
import { join } from 'path';
import { COURSES_DIR } from '$lib/db.server.js';
import { defaultSlidesTemplate } from '$lib/server/slidesTemplate.js';
import type { RequestHandler } from './$types';

const DEFAULT_TEMPLATE = defaultSlidesTemplate('black');

function slidesPath(courseId: string, weekIdx: string, dayIdx: string) {
	return join(COURSES_DIR, courseId, 'slides', `week-${weekIdx}-day-${dayIdx}.html`);
}

export const GET: RequestHandler = ({ params }) => {
	const path = slidesPath(params.courseId, params.weekIdx, params.dayIdx);
	if (!existsSync(path)) return text(DEFAULT_TEMPLATE);
	return text(readFileSync(path, 'utf-8'));
};

export const PUT: RequestHandler = async ({ params, request }) => {
	const content = await request.text();
	const path = slidesPath(params.courseId, params.weekIdx, params.dayIdx);
	const dir = join(COURSES_DIR, params.courseId, 'slides');
	if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
	writeFileSync(path, content, 'utf-8');
	return json({ ok: true });
};
