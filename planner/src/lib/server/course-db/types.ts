/** Minimal SQLite surface satisfied by both better-sqlite3 and bun:sqlite. */
export interface Stmt {
	run(...params: unknown[]): { changes: number };
	get(...params: unknown[]): unknown;
	all(...params: unknown[]): unknown[];
}

export interface Db {
	exec(sql: string): void;
	prepare(sql: string): Stmt;
	transaction<T>(fn: () => T): () => T;
}
