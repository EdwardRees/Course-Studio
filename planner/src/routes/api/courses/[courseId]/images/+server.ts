import { json } from '@sveltejs/kit';
import { existsSync, mkdirSync, writeFileSync } from 'fs';
import { join, extname } from 'path';
import { COURSES_DIR } from '$lib/db.server.js';
import type { RequestHandler } from './$types';

const ALLOWED_EXTS = new Set(['.jpg', '.jpeg', '.png', '.gif', '.webp', '.svg', '.avif']);

function imagesDir(courseId: string) {
	return join(COURSES_DIR, courseId, 'images');
}

export const POST: RequestHandler = async ({ params, request }) => {
	const formData = await request.formData();
	const file = formData.get('file') as File | null;
	if (!file) return json({ error: 'No file provided' }, { status: 400 });

	const ext = extname(file.name).toLowerCase();
	if (!ALLOWED_EXTS.has(ext)) return json({ error: 'File type not allowed' }, { status: 400 });

	const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
	const filename = `${Date.now()}-${safeName}`;

	const dir = imagesDir(params.courseId);
	if (!existsSync(dir)) mkdirSync(dir, { recursive: true });

	writeFileSync(join(dir, filename), Buffer.from(await file.arrayBuffer()));

	return json({ filename });
};
