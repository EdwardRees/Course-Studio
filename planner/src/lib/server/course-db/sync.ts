import type { Db } from './types';

type Scope = { where: string; params: unknown[] };
type Row = Record<string, unknown>;

/** Normalize a value to something SQLite stores and compares consistently. */
function norm(v: unknown): number | string | null {
	if (v === undefined || v === null) return null;
	if (typeof v === 'boolean') return v ? 1 : 0;
	if (typeof v === 'number' || typeof v === 'string') return v;
	return String(v);
}

/**
 * Upsert incoming rows by `id`, touching only rows that are missing or differ.
 * The existing row is looked up across the whole table (a row may have moved to a
 * new parent); `scope` is accepted for signature symmetry and used only by deleteMissing.
 * Table/column names are interpolated: pass code constants only. Never deletes.
 * `columns` are the non-id columns.
 */
export function syncRows(
	db: Db,
	table: string,
	columns: string[],
	_scope: Scope,
	incoming: Row[]
): { inserted: number; updated: number; deleted: number } {
	const cols = columns.filter((c) => c !== 'id');
	const select = db.prepare(`SELECT ${cols.join(', ')} FROM ${table} WHERE id = ?`);
	const insert = db.prepare(
		`INSERT INTO ${table} (id, ${cols.join(', ')}) VALUES (?${', ?'.repeat(cols.length)})`
	);
	const update = db.prepare(
		`UPDATE ${table} SET ${cols.map((c) => `${c} = ?`).join(', ')} WHERE id = ?`
	);
	let inserted = 0;
	let updated = 0;
	for (const r of incoming) {
		const id = norm(r.id);
		const vals = cols.map((c) => norm(r[c]));
		const existing = select.get(id) as Row | undefined;
		if (!existing) {
			insert.run(id, ...vals);
			inserted++;
		} else if (cols.some((c, i) => norm(existing[c]) !== vals[i])) {
			update.run(...vals, id);
			updated++;
		}
	}
	return { inserted, updated, deleted: 0 };
}

/** Delete rows within `scope` whose id is not in `keepIds`. Returns the number deleted. */
export function deleteMissing(db: Db, table: string, scope: Scope, keepIds: string[]): number {
	const keep = new Set(keepIds);
	const existing = db
		.prepare(`SELECT id FROM ${table} WHERE ${scope.where}`)
		.all(...scope.params) as { id: string }[];
	const del = db.prepare(`DELETE FROM ${table} WHERE id = ?`);
	let n = 0;
	for (const { id } of existing) {
		if (!keep.has(id)) n += del.run(id).changes;
	}
	return n;
}
