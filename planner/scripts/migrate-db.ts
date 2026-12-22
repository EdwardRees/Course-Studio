/**
 * Migrate course databases from the v1 JSON blob to the v2 relational schema.
 * Run: `bun run migrate:db [--dir <path>] [--dry-run]` (default dir: data/courses).
 * --dry-run migrates a temporary copy of each .db file and deletes it; the source is never opened.
 * Exits 1 if any course failed.
 */
import { Database } from 'bun:sqlite';
import { copyFileSync, existsSync, mkdtempSync, readdirSync, rmSync, statSync } from 'fs';
import { tmpdir } from 'os';
import { basename, join, resolve } from 'path';
import type { Db } from '../src/lib/server/course-db/types';
import { migrateFile } from '../src/lib/server/course-db/migrate';

function usage(msg: string): never {
	console.error(`${msg}\nUsage: bun run migrate:db [--dir <path>] [--dry-run]`);
	process.exit(2);
}

let dir = 'data/courses';
let dryRun = false;
const args = process.argv.slice(2);
for (let i = 0; i < args.length; i++) {
	if (args[i] === '--dry-run') dryRun = true;
	else if (args[i] === '--dir') {
		const v = args[++i];
		if (!v || v.startsWith('--')) usage('--dir needs a path');
		dir = v;
	} else usage(`Unknown argument: ${args[i]}`);
}
dir = resolve(dir);
if (!existsSync(dir) || !statSync(dir).isDirectory()) usage(`Directory not found: ${dir}`);

const files = readdirSync(dir)
	.filter((f) => f.endsWith('.db'))
	.sort();
console.log(`${dryRun ? '[dry run] ' : ''}${files.length} course database(s) in ${dir}`);

let failed = 0;
for (const file of files) {
	const id = basename(file, '.db');
	const handles: Database[] = [];
	const open = (p: string) => {
		const h = new Database(p);
		handles.push(h);
		return h as unknown as Db;
	};
	const tmp = dryRun ? mkdtempSync(join(tmpdir(), 'planner-migrate-')) : null;
	try {
		let target = join(dir, file);
		if (tmp) {
			copyFileSync(target, join(tmp, file));
			target = join(tmp, file);
		}
		const res = migrateFile(target, open);
		console.log(`${id}:`);
		if (!res.migrated) console.log('  already v2, nothing to do');
		else {
			const counts = Object.entries(res.counts)
				.map(([t, n]) => `${t}=${n}`)
				.join(' ');
			console.log(`  rows: ${counts}`);
			console.log(`  dropped: ${res.dropped.length ? res.dropped.join(', ') : 'none'}`);
		}
		console.log('  ok');
	} catch (e) {
		failed++;
		console.log(`${id}:\n  FAILED: ${e instanceof Error ? e.message : e}`);
	} finally {
		for (const h of handles) {
			try {
				h.close();
			} catch {
				// already closed
			}
		}
		if (tmp) rmSync(tmp, { recursive: true, force: true });
	}
}
console.log(failed ? `\n${failed} of ${files.length} failed` : `\nall ${files.length} ok`);
process.exit(failed ? 1 : 0);
