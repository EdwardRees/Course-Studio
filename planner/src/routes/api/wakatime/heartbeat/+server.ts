import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { COURSES_DIR, getCourse } from '$lib/db.server.js';
import { buildHeartbeatArgs, sendHeartbeat } from '$lib/server/wakatime.js';
import type { RequestHandler } from './$types';

const ID_RE = /^[a-z0-9][a-z0-9_-]*$/;
const idx = (v: unknown): number | undefined =>
	typeof v === 'number' && Number.isInteger(v) && v >= 0 ? v : undefined;

// Always 204: tracking must never surface errors to the UI.
export const POST: RequestHandler = async ({ request }) => {
	const done = new Response(null, { status: 204 });
	try {
		// Require JSON so cross-site text/plain simple POSTs can't trigger spawns.
		if (!request.headers.get('content-type')?.includes('application/json')) return done;
		const body = (await request.json()) as Record<string, unknown> | null;
		if (!body || typeof body !== 'object' || Array.isArray(body)) return done;
		const courseId = body.courseId;
		if (typeof courseId !== 'string' || !ID_RE.test(courseId)) return done;
		// getCourse would create an empty db file for an unknown id
		if (!existsSync(join(COURSES_DIR, `${courseId}.db`))) return done;
		const course = getCourse(courseId);
		if (!course) return done;

		let weekIdx = idx(body.weekIdx);
		let dayIdx = idx(body.dayIdx);
		if (weekIdx === undefined) dayIdx = undefined;
		let dayTitle: string | undefined;
		if (weekIdx !== undefined) {
			const week = course.weeks[weekIdx];
			if (!week) weekIdx = dayIdx = undefined;
			else if (dayIdx !== undefined) {
				const day = week.days[dayIdx];
				if (!day) dayIdx = undefined;
				else dayTitle = day.title;
			}
		}
		sendHeartbeat(
			buildHeartbeatArgs({
				courseName: course.name,
				weekIdx,
				dayIdx,
				dayTitle,
				write: body.write === true
			})
		);
	} catch {
		// ignore
	}
	return done;
};
