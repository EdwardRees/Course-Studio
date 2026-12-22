import { describe, it, expect, beforeEach } from 'vitest';
import Database from 'better-sqlite3';
import type { Db } from './types';
import { syncRows, deleteMissing } from './sync';

const COLS = ['parent_id', 'name', 'done', 'note'];
const ALL = { where: '1=1', params: [] as unknown[] };

let db: Db;
const changes = () => (db.prepare('select total_changes() as c').get() as { c: number }).c;

beforeEach(() => {
	db = new Database(':memory:');
	db.exec(
		'create table toy (id text primary key, parent_id text, name text, done integer, note text)'
	);
});

const row = (id: string, over: Record<string, unknown> = {}) => ({
	id,
	parent_id: 'p1',
	name: id,
	done: false,
	note: null,
	...over
});

describe('syncRows', () => {
	it('identical rows -> zero changes', () => {
		syncRows(db, 'toy', COLS, ALL, [row('a'), row('b', { done: true })]);
		const before = changes();
		const r = syncRows(db, 'toy', COLS, ALL, [row('a'), row('b', { done: true })]);
		expect(changes()).toBe(before);
		expect(r).toEqual({ inserted: 0, updated: 0, deleted: 0 });
	});

	it('one changed column -> one update', () => {
		syncRows(db, 'toy', COLS, ALL, [row('a'), row('b')]);
		const before = changes();
		const r = syncRows(db, 'toy', COLS, ALL, [row('a'), row('b', { name: 'new' })]);
		expect(changes() - before).toBe(1);
		expect(r.updated).toBe(1);
		expect((db.prepare('select name from toy where id=?').get('b') as { name: string }).name).toBe(
			'new'
		);
	});

	it('new id -> insert', () => {
		syncRows(db, 'toy', COLS, ALL, [row('a')]);
		const r = syncRows(db, 'toy', COLS, ALL, [row('a'), row('c')]);
		expect(r).toEqual({ inserted: 1, updated: 0, deleted: 0 });
		expect(db.prepare('select id from toy').all()).toHaveLength(2);
	});

	it('does not delete rows absent from incoming', () => {
		syncRows(db, 'toy', COLS, ALL, [row('a'), row('b')]);
		syncRows(db, 'toy', COLS, ALL, [row('a')]);
		expect(db.prepare('select id from toy').all()).toHaveLength(2);
	});

	it('row moved to a different parent updates parent column (scope-less lookup)', () => {
		syncRows(db, 'toy', COLS, ALL, [row('a')]);
		const scope = { where: 'parent_id = ?', params: ['p2'] };
		const r = syncRows(db, 'toy', COLS, scope, [row('a', { parent_id: 'p2' })]);
		expect(r).toEqual({ inserted: 0, updated: 1, deleted: 0 });
		const rows = db.prepare('select * from toy').all() as { parent_id: string }[];
		expect(rows).toHaveLength(1);
		expect(rows[0].parent_id).toBe('p2');
	});
});

describe('deleteMissing', () => {
	it('removes only rows in scope not in keepIds', () => {
		syncRows(db, 'toy', COLS, ALL, [
			row('a'),
			row('b'),
			row('c', { parent_id: 'p2' }),
			row('d', { parent_id: 'p2' })
		]);
		const n = deleteMissing(db, 'toy', { where: 'parent_id = ?', params: ['p1'] }, ['a']);
		expect(n).toBe(1);
		const ids = (db.prepare('select id from toy order by id').all() as { id: string }[]).map(
			(r) => r.id
		);
		expect(ids).toEqual(['a', 'c', 'd']);
	});

	it('handles 5000 keepIds', () => {
		const rows = Array.from({ length: 5001 }, (_, i) => row('id' + i));
		syncRows(db, 'toy', COLS, ALL, rows);
		const keep = rows.slice(0, 5000).map((r) => r.id);
		expect(deleteMissing(db, 'toy', ALL, keep)).toBe(1);
		expect(db.prepare('select id from toy').all()).toHaveLength(5000);
	});

	it('empty keepIds deletes all in scope', () => {
		syncRows(db, 'toy', COLS, ALL, [row('a'), row('b')]);
		expect(deleteMissing(db, 'toy', ALL, [])).toBe(2);
	});
});
