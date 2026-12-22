import { existsSync, readFileSync, unlinkSync } from 'fs';
import { join, extname } from 'path';
import { COURSES_DIR } from '$lib/db.server.js';
import { error, json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';

const MIME: Record<string, string> = {
	'.pdf': 'application/pdf',
	'.jpg': 'image/jpeg',
	'.jpeg': 'image/jpeg',
	'.png': 'image/png',
	'.gif': 'image/gif',
	'.webp': 'image/webp',
	'.svg': 'image/svg+xml',
	'.avif': 'image/avif',
  ".css": "text/plain",
  ".js": "text/plain"
};

function resourcePath(courseId: string, filename: string) {
	return join(COURSES_DIR, courseId, 'resources', filename);
}

export const GET: RequestHandler = ({ params }) => {
	const { courseId, filename } = params;
	if (filename.includes('..') || filename.includes('/')) throw error(400);

	const path = resourcePath(courseId, filename);
	if (!existsSync(path)) throw error(404);

	const contentType = MIME[extname(filename).toLowerCase()] ?? 'application/octet-stream';
	const displayName = filename.replace(/^\d+-/, '');

	return new Response(readFileSync(path), {
		headers: {
			'Content-Type': contentType,
			'Content-Disposition': `inline; filename="${displayName}"`
		}
	});
};

export const DELETE: RequestHandler = ({ params }) => {
	const { courseId, filename } = params;
	if (filename.includes('..') || filename.includes('/')) throw error(400);

	const path = resourcePath(courseId, filename);
	if (!existsSync(path)) throw error(404);

	unlinkSync(path);
	return json({ ok: true });
};
