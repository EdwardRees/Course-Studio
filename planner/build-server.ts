/**
 * Build script for the Tauri sidecar server binary.
 *
 * The Vite SSR build externalizes better-sqlite3, so built chunks contain
 * `import Database from 'better-sqlite3'`.  Bun then bundles that package,
 * including the `bindings` helper — which fails inside /$bunfs/ because it
 * searches for package.json by walking the directory tree.
 *
 * Fix: temporarily patch the built chunks to use `bun:sqlite` (compatible API),
 * compile, then restore the originals so dev / `vite build` keep working.
 */

import { readdirSync, readFileSync, writeFileSync, rmSync, existsSync } from 'fs';
import { join } from 'path';

const chunksDir = './build/server/chunks';
const outBin = './src-tauri/binaries/server-aarch64-apple-darwin';

// ── 1. Patch chunks ──────────────────────────────────────────────────────────
type Patch = { path: string; original: string };
const patches: Patch[] = [];

for (const file of readdirSync(chunksDir)) {
	if (!file.endsWith('.js')) continue;
	const filePath = join(chunksDir, file);
	const original = readFileSync(filePath, 'utf-8');
	if (!original.includes('better-sqlite3')) continue;

	patches.push({ path: filePath, original });

	let fixed = original.replace(
		/import\s+Database\s+from\s+['"]better-sqlite3['"]/g,
		"import { Database } from 'bun:sqlite'"
	);
	fixed = fixed.replace(/import\s+['"]better-sqlite3['"][^;]*;?/g, '');

	writeFileSync(filePath, fixed);
}

console.log(`Patched ${patches.length} chunks (better-sqlite3 → bun:sqlite)`);

// ── 2. Clear bun build cache so it recompiles ─────────────────────────────
for (const f of readdirSync('.')) {
	if (f.endsWith('.bun-build')) {
		rmSync(f);
		console.log(`Removed cache: ${f}`);
	}
}

// ── 3. Compile ───────────────────────────────────────────────────────────────
let exitCode = 0;
try {
	const proc = Bun.spawn(
		[
			'bun',
			'build',
			'--compile',
			'--target=bun-darwin-arm64',
			'./server.ts',
			`--outfile=${outBin}`
		],
		{ stdout: 'inherit', stderr: 'inherit' }
	);
	exitCode = await proc.exited;
} finally {
	// ── 4. Restore originals ─────────────────────────────────────────────────
	for (const { path, original } of patches) {
		writeFileSync(path, original);
	}
	console.log(`Restored ${patches.length} chunks`);
}

if (exitCode !== 0) process.exit(exitCode);
