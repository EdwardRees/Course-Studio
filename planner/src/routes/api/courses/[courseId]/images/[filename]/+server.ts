import { existsSync, readFileSync } from 'fs';
import { join, extname } from 'path';
import { COURSES_DIR } from '$lib/db.server.js';
import { error } from '@sveltejs/kit';
import type { RequestHandler } from './$types';

const MIME: Record<string, string> = {
	'.jpg': 'image/jpeg',
	'.jpeg': 'image/jpeg',
	'.png': 'image/png',
	'.gif': 'image/gif',
	'.webp': 'image/webp',
	'.svg': 'image/svg+xml',
	'.avif': 'image/avif'
};

export const GET: RequestHandler = ({ params }) => {
	const { courseId, filename } = params;
	if (filename.includes('..') || filename.includes('/')) throw error(400);

	const path = join(COURSES_DIR, courseId, 'images', filename);
	if (!existsSync(path)) throw error(404);

	const contentType = MIME[extname(filename).toLowerCase()] ?? 'application/octet-stream';
	return new Response(readFileSync(path), { headers: { 'Content-Type': contentType } });
};
