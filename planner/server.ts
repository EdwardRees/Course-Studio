/**
 * Standalone server entry for Tauri packaging.
 * Compile with: bun build --compile server.ts --outfile <binary>
 *
 * Required env vars when running the compiled binary:
 *   PORT              - TCP port to listen on (default: 3747)
 *   PLANNER_DATA_DIR  - directory for SQLite databases and user data
 *   PLANNER_CLIENT_DIR - directory containing the compiled SvelteKit client assets
 */
import { createServer } from 'node:http';
import { createReadStream, existsSync, statSync } from 'node:fs';
import { join, extname } from 'node:path';
import { handler } from './build/handler.js';

const PORT = parseInt(process.env.PORT ?? '3747');
const CLIENT_DIR = process.env.PLANNER_CLIENT_DIR;

if (!CLIENT_DIR) {
	console.error('[planner] PLANNER_CLIENT_DIR is required');
	process.exit(1);
}

const MIME: Record<string, string> = {
	'.html': 'text/html; charset=utf-8',
	'.js': 'application/javascript',
	'.mjs': 'application/javascript',
	'.css': 'text/css',
	'.json': 'application/json',
	'.png': 'image/png',
	'.jpg': 'image/jpeg',
	'.jpeg': 'image/jpeg',
	'.gif': 'image/gif',
	'.svg': 'image/svg+xml',
	'.ico': 'image/x-icon',
	'.webp': 'image/webp',
	'.woff': 'font/woff',
	'.woff2': 'font/woff2',
	'.ttf': 'font/ttf',
	'.otf': 'font/otf'
};

function tryStatic(
	url: string,
	res: import('node:http').ServerResponse
): boolean {
	try {
		const filePath = join(CLIENT_DIR!, url.split('?')[0]);
		if (existsSync(filePath) && statSync(filePath).isFile()) {
			const mime = MIME[extname(filePath)] ?? 'application/octet-stream';
			res.setHeader('Content-Type', mime);
			if (url.includes('/_app/immutable/')) {
				res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
			}
			createReadStream(filePath).pipe(res);
			return true;
		}
	} catch {
		// fall through
	}
	return false;
}

const server = createServer((req, res) => {
	if (!tryStatic(req.url ?? '/', res)) {
		handler(req, res);
	}
});

server.listen(PORT, '127.0.0.1', () => {
	process.stdout.write(`ready on port ${PORT}\n`);
});
