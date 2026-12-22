import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import Database from 'better-sqlite3';
import type { Db } from './types';
import type { Course } from '$lib/types';
import { ensureSchema } from './schema';
import { writeCourse } from './course';
import {
	getConceptEdges,
	setConceptEdges,
	getConceptNodePositions,
	setConceptNodePositions,
	getPrerequisites,
	setPrerequisites
} from './sidekeys';

let db: Db;
let warn: ReturnType<typeof vi.spyOn>;
const count = (t: string) =>
	(db.prepare(`SELECT COUNT(*) AS n FROM ${t}`).get() as { n: number }).n;

function course(bankIds: string[]): Course {
	return {
		name: 'C',
		code: 'CS1',
		weeksCount: 1,
		weeks: [],
		topicBank: bankIds.map((id) => ({ id, title: `T ${id}` }))
	} as unknown as Course;
}

beforeEach(() => {
	db = new Database(':memory:');
	ensureSchema(db);
	writeCourse(db, course(['a', 'b', 'c']));
	warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => warn.mockRestore());

describe('side keys', () => {
	it('returns empty values when nothing is stored', () => {
		expect(getConceptEdges(db)).toEqual([]);
		expect(getConceptNodePositions(db)).toEqual({});
		expect(getPrerequisites(db)).toEqual([]);
	});

	it('edges round-trip in order', () => {
		const edges = [
			{ from: 'c', to: 'a' },
			{ from: 'a', to: 'b' },
			{ from: 'b', to: 'c' }
		];
		setConceptEdges(db, edges);
		expect(getConceptEdges(db)).toEqual(edges);
		setConceptEdges(db, [{ from: 'a', to: 'c' }]);
		expect(getConceptEdges(db)).toEqual([{ from: 'a', to: 'c' }]);
	});

	it('edge to a missing bank topic is dropped, not thrown', () => {
		setConceptEdges(db, [
			{ from: 'a', to: 'b' },
			{ from: 'a', to: 'ghost' },
			{ from: 'ghost', to: 'b' }
		]);
		expect(getConceptEdges(db)).toEqual([{ from: 'a', to: 'b' }]);
		expect(warn).toHaveBeenCalled();
	});

	it('duplicate edges are deduped', () => {
		setConceptEdges(db, [
			{ from: 'a', to: 'b' },
			{ from: 'a', to: 'b' }
		]);
		expect(getConceptEdges(db)).toEqual([{ from: 'a', to: 'b' }]);
	});

	it('positions round-trip', () => {
		const p = { a: { x: 1.5, y: -2 }, b: { x: 0, y: 300 } };
		setConceptNodePositions(db, p);
		expect(getConceptNodePositions(db)).toEqual(p);
		setConceptNodePositions(db, { c: { x: 5, y: 6 } });
		expect(getConceptNodePositions(db)).toEqual({ c: { x: 5, y: 6 } });
	});

	it('position for a missing bank topic is dropped, not thrown', () => {
		setConceptNodePositions(db, { a: { x: 1, y: 2 }, ghost: { x: 3, y: 4 } });
		expect(getConceptNodePositions(db)).toEqual({ a: { x: 1, y: 2 } });
		expect(warn).toHaveBeenCalled();
	});

	it('deleting a bank topic via writeCourse removes its edges and positions', () => {
		setConceptEdges(db, [
			{ from: 'a', to: 'b' },
			{ from: 'b', to: 'c' }
		]);
		setConceptNodePositions(db, { a: { x: 1, y: 1 }, b: { x: 2, y: 2 }, c: { x: 3, y: 3 } });
		writeCourse(db, course(['a', 'c']));
		expect(getConceptEdges(db)).toEqual([]);
		expect(getConceptNodePositions(db)).toEqual({ a: { x: 1, y: 1 }, c: { x: 3, y: 3 } });
		expect(count('concept_edges')).toBe(0);
	});

	it('prerequisites round-trip in order', () => {
		setPrerequisites(db, ['z', 'm', 'a']);
		expect(getPrerequisites(db)).toEqual(['z', 'm', 'a']);
		setPrerequisites(db, ['q']);
		expect(getPrerequisites(db)).toEqual(['q']);
		setPrerequisites(db, []);
		expect(getPrerequisites(db)).toEqual([]);
	});

	it('prerequisites are deduped keeping first occurrence order', () => {
		setPrerequisites(db, ['b', 'a', 'b', 'c', 'a']);
		expect(getPrerequisites(db)).toEqual(['b', 'a', 'c']);
	});
});
