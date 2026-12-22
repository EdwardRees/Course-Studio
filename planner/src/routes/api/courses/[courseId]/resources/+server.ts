import { json } from '@sveltejs/kit';
import { existsSync, mkdirSync, readdirSync, statSync, writeFileSync } from 'fs';
import { join, extname } from 'path';
import { COURSES_DIR } from '$lib/db.server.js';
import type { RequestHandler } from './$types';

const ALLOWED_EXTS = new Set([
	'.pdf',
	'.jpg', '.jpeg', '.png', '.gif', '.webp', '.svg', '.avif', ".css", ".js"
]);

function resourcesDir(courseId: string) {
	return join(COURSES_DIR, courseId, 'resources');
}

function displayName(filename: string): string {
	// Strip leading "{timestamp}-" prefix
	return filename.replace(/^\d+-/, '');
}

export const GET: RequestHandler = ({ params }) => {
	const dir = resourcesDir(params.courseId);
	if (!existsSync(dir)) return json([]);
	const files = readdirSync(dir)
		.filter((f) => ALLOWED_EXTS.has(extname(f).toLowerCase()))
		.map((filename) => ({
			filename,
			displayName: displayName(filename),
			size: statSync(join(dir, filename)).size,
			type: extname(filename).toLowerCase() === '.pdf' ? 'pdf' : 'image'
		}));
	return json(files);
};

export const POST: RequestHandler = async ({ params, request }) => {
	const formData = await request.formData();
	const file = formData.get('file') as File | null;
	if (!file) return json({ error: 'No file provided' }, { status: 400 });

	const ext = extname(file.name).toLowerCase();
	if (!ALLOWED_EXTS.has(ext)) return json({ error: 'File type not allowed' }, { status: 400 });

	const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
	const filename = `${Date.now()}-${safeName}`;

	const dir = resourcesDir(params.courseId);
	if (!existsSync(dir)) mkdirSync(dir, { recursive: true });

	writeFileSync(join(dir, filename), Buffer.from(await file.arrayBuffer()));

	return json({ filename, displayName: displayName(filename) });
};
