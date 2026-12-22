import { json, error } from '@sveltejs/kit';
import { getCourse, saveCourse, deleteCourse, courseCodeDir } from '$lib/db.server.js';
import { writeFileSync, mkdirSync, existsSync, readdirSync, unlinkSync, rmdirSync } from 'fs';
import { join } from 'path';
import type { Course, Assignment } from '$lib/types.js';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = ({ params }) => {
	const course = getCourse(params.courseId);
	if (!course) throw error(404, 'Course not found');
	return json(course);
};

export const PUT: RequestHandler = async ({ params, request }) => {
	const course = (await request.json()) as Course;
	saveCourse(params.courseId, course);
	syncCodeFiles(params.courseId, course);
	return json({ ok: true });
};

export const DELETE: RequestHandler = ({ params }) => {
	deleteCourse(params.courseId);
	return json({ ok: true });
};

function syncCodeFiles(courseId: string, course: Course) {
	const codeDir = courseCodeDir(courseId);
	if (!existsSync(codeDir)) mkdirSync(codeDir, { recursive: true });

	for (const entry of readdirSync(codeDir, { withFileTypes: true })) {
		const entryPath = join(codeDir, entry.name);
		if (entry.isDirectory()) {
			for (const f of readdirSync(entryPath)) unlinkSync(join(entryPath, f));
			rmdirSync(entryPath);
		} else {
			unlinkSync(entryPath);
		}
	}

	for (const week of course.weeks) {
		for (const day of week.days) {
			for (const assignment of day.assignments) {
				const nonEmpty = assignment.files.filter((f: { content: string }) => f.content.trim());
				if (nonEmpty.length > 0) writeAssignmentFiles(codeDir, assignment);
			}
		}
	}
}

function writeAssignmentFiles(codeDir: string, assignment: Assignment) {
	const slug = assignment.title
		? assignment.title
				.toLowerCase()
				.replace(/[^a-z0-9]+/g, '_')
				.replace(/^_|_$/g, '')
		: 'assignment';
	const dir = join(codeDir, `${assignment.id}_${slug}`);
	mkdirSync(dir, { recursive: true });
	for (const file of assignment.files) {
		if (file.content.trim()) writeFileSync(join(dir, file.name), file.content, 'utf-8');
	}
}
